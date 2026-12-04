import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { hashPassword, verifyPassword } from "../auth/password.js";
import { checkAccountPassword, newAccountPasswordFields, setAccountPassword } from "../auth/password-account.js";
import { FirebaseUnavailable, firebaseConfigured, sendPasswordResetLink, setFirebasePassword } from "../lib/firebase.js";
import { randomBytes } from "node:crypto";
import { requireAuth } from "../auth/middleware.js";
import { clientDetails, endSession, hashToken, readToken, SESSION_COOKIE, startSession } from "../auth/session.js";
import { prisma } from "../db.js";
import { AppError, errors } from "../http/errors.js";
import { ROLE_LABELS } from "../auth/rbac.js";
import { getConfig } from "../config.js";

// Rule for every new password: at least 10 characters, with at least one letter and one number.
export const passwordSchema = z
  .string()
  .min(10, "Password must be at least 10 characters.")
  .max(200, "Password must be at most 200 characters.")
  .regex(/[A-Za-z]/, "Password must include at least one letter.")
  .regex(/[0-9]/, "Password must include at least one number.");

const emailSchema = z.email("Enter a valid email address.").max(254).transform((v) => v.trim().toLowerCase());

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your name.").max(100),
  email: emailSchema,
  password: passwordSchema,
  organizationName: z.string().trim().min(2, "Enter an organization name.").max(120),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password.").max(200),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: passwordSchema,
});

// Brute-force protection for sign-in and password changes. Disabled only under NODE_ENV=test,
// because the integration suite creates many accounts from one address.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  skip: () => getConfig().NODE_ENV === "test",
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many attempts. Wait a few minutes and try again." } },
});

// Separate, stricter limit for the reset endpoints, so they cannot be used to flood an inbox.
const resetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skip: () => getConfig().NODE_ENV === "test",
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many reset requests. Wait a few minutes and try again." } },
});

const forgotPasswordBody = z.object({ email: emailSchema });

// Shown once a reset link has been sent. Unknown emails get an explicit error instead, so the form can say so.
export const FORGOT_PASSWORD_MESSAGE =
  "A password reset link has been sent to this email address. The link expires after a short time.";

function resetUnavailable(): AppError {
  return new AppError(503, "RESET_UNAVAILABLE", "Password reset is not available right now. Ask an organization owner for help.");
}

export function publicUser(user: { id: string; email: string; name: string; mustChangePassword: boolean }) {
  return { id: user.id, email: user.email, name: user.name, mustChangePassword: user.mustChangePassword };
}

export const authRouter = Router();

// No session is started here; the person signs in afterwards.
export const REGISTER_MESSAGE =
  "Your account and organization have been created. Sign in with your email and password to continue.";

// An email that already has an account is told so, and nothing is changed.
export const EMAIL_TAKEN_MESSAGE =
  "An account already exists for this email. Sign in instead, or reset your password if you have forgotten it.";

authRouter.post("/register", authLimiter, async (req, res) => {
  const input = registerSchema.parse(req.body);
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) {
    throw new AppError(409, "EMAIL_TAKEN", EMAIL_TAKEN_MESSAGE);
  }
  const passwordFields = await newAccountPasswordFields(input.email, input.password);
  try {
    await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: { email: input.email, name: input.name, ...passwordFields },
      });
      const org = await tx.organization.create({ data: { name: input.organizationName } });
      await tx.membership.create({
        data: { organizationId: org.id, userId: created.id, role: "OWNER" },
      });
    });
  } catch (err) {
    // Two registrations for the same email at once: the second one is told the account exists.
    if ((err as { code?: string }).code === "P2002") {
      throw new AppError(409, "EMAIL_TAKEN", EMAIL_TAKEN_MESSAGE);
    }
    throw err;
  }
  res.status(202).json({ message: REGISTER_MESSAGE });
});

authRouter.post("/login", authLimiter, async (req, res) => {
  const input = loginSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  // Always run a password check so response timing does not reveal whether the email exists.
  let valid = false;
  try {
    if (user) {
      valid = await checkAccountPassword(user, input.password);
    } else {
      await verifyPassword(input.password, await dummyHash());
    }
  } catch (err) {
    if (err instanceof FirebaseUnavailable) {
      throw new AppError(503, "SIGN_IN_UNAVAILABLE", "Sign-in is not available right now. Please try again shortly.");
    }
    throw err;
  }
  const deactivated = Boolean(user?.deactivatedAt);
  // Every attempt is recorded, including failures for addresses that do not exist.
  await prisma.loginEvent.create({
    data: { email: input.email, userId: user?.id ?? null, succeeded: Boolean(user && valid && !deactivated), ...clientDetails(req) },
  });
  if (!user || !valid) {
    throw invalidCredentials("Email or password is incorrect.");
  }
  // Checked only after the password is verified, so this message does not reveal which emails have accounts.
  if (deactivated) {
    throw new AppError(403, "ACCOUNT_DEACTIVATED", "This account has been deactivated. Ask an organization owner to reactivate it.");
  }
  await startSession(req, res, user.id);
  res.json({ user: publicUser(user) });
});

authRouter.post("/logout", async (req, res) => {
  await endSession(req, res);
  res.status(204).end();
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const memberships = await prisma.membership.findMany({
    where: { userId: req.user!.id },
    include: { organization: { select: { id: true, name: true } } },
    orderBy: { createdAt: "asc" },
  });
  res.json({
    user: req.user,
    organizations: memberships.map((m) => ({
      id: m.organization.id,
      name: m.organization.name,
      role: m.role,
      roleLabel: ROLE_LABELS[m.role],
    })),
  });
});

authRouter.post("/change-password", requireAuth, authLimiter, async (req, res) => {
  const input = changePasswordSchema.parse(req.body);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  if (!(await checkAccountPassword(user, input.currentPassword))) {
    throw invalidCredentials("The current password is incorrect.");
  }
  await setAccountPassword(user, input.newPassword);
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { mustChangePassword: false } }),
    // Sign out every other session for this user.
    prisma.session.deleteMany({ where: { userId: user.id } }),
  ]);
  // Re-issue a session for this device so the user stays signed in.
  await startSession(req, res, user.id);
  res.status(204).end();
});

// ---- Devices (sessions) -----------------------------------------------------

// Lists the signed-in devices for the current user. Only the device details and times are returned,
// never the stored token or its hash.
authRouter.get("/sessions", requireAuth, async (req, res) => {
  const currentHash = hashToken(readToken(req) ?? "");
  const sessions = await prisma.session.findMany({
    where: { userId: req.user!.id, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true, expiresAt: true, userAgent: true, ipAddress: true, tokenHash: true },
  });
  res.json({
    sessions: sessions.map((s) => ({
      id: s.id,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
      userAgent: s.userAgent,
      ipAddress: s.ipAddress,
      current: s.tokenHash === currentHash,
    })),
  });
});

// Signs out one device. Only the current user's own sessions can be removed.
authRouter.delete("/sessions/:sessionId", requireAuth, async (req, res) => {
  const sessionId = z.uuid().parse(req.params.sessionId);
  const session = await prisma.session.findFirst({ where: { id: sessionId, userId: req.user!.id } });
  if (!session) throw errors.notFound("Device");
  await prisma.session.delete({ where: { id: session.id } });
  if (session.tokenHash === hashToken(readToken(req) ?? "")) {
    res.clearCookie(SESSION_COOKIE, { path: "/", httpOnly: true, sameSite: "lax", secure: getConfig().NODE_ENV === "production" });
  }
  res.status(204).end();
});

// Signs out every other device and keeps this one.
authRouter.post("/sessions/revoke-others", requireAuth, async (req, res) => {
  const currentHash = hashToken(readToken(req) ?? "");
  await prisma.session.deleteMany({ where: { userId: req.user!.id, tokenHash: { not: currentHash } } });
  res.status(204).end();
});

authRouter.post("/forgot-password", resetLimiter, async (req, res) => {
  const input = forgotPasswordBody.parse(req.body);
  if (!firebaseConfigured()) throw resetUnavailable();
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user) {
    throw new AppError(404, "NO_ACCOUNT", "No account exists for this email. Check the address, or create an account.");
  }
  if (user.deactivatedAt) {
    throw new AppError(403, "ACCOUNT_DEACTIVATED", "This account has been deactivated. Ask an organization owner to reactivate it.");
  }
  try {
    if (!user.firebaseUid) {
      // The account moves to Firebase now, with a random password nobody knows. The reset link sets the real one.
      // The old database password stops working from this point, which is the intended effect of a reset request.
      const uid = await setFirebasePassword(user.email, randomBytes(24).toString("base64url"));
      await prisma.user.update({ where: { id: user.id }, data: { firebaseUid: uid, passwordHash: null } });
    }
    const appUrl = getConfig().APP_URL;
    await sendPasswordResetLink(user.email, appUrl ? `${appUrl.replace(/\/$/, "")}/login` : undefined);
  } catch {
    // Logged without the address.
    console.error("Password reset email could not be sent.");
    throw new AppError(503, "RESET_EMAIL_FAILED", "The reset email could not be sent. Try again in a few minutes.");
  }
  res.status(202).json({ message: FORGOT_PASSWORD_MESSAGE });
});

function invalidCredentials(message: string): AppError {
  return new AppError(401, "INVALID_CREDENTIALS", message);
}

// A real hash computed once, used when the email is unknown so timing does not reveal accounts.
let dummyHashPromise: Promise<string> | undefined;
function dummyHash(): Promise<string> {
  dummyHashPromise ??= hashPassword("timing-equaliser-not-a-real-password");
  return dummyHashPromise;
}
