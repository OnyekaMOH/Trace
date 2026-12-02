import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { hashPassword, verifyPassword } from "../auth/password.js";
import { requireAuth } from "../auth/middleware.js";
import { clientDetails, endSession, hashToken, readToken, SESSION_COOKIE, startSession } from "../auth/session.js";
import { prisma } from "../db.js";
import { AppError, errors } from "../http/errors.js";
import { ROLE_LABELS } from "../auth/rbac.js";
import { getConfig } from "../config.js";
import { consumeResetCode, FirebaseError, passwordResetEnabled, sendPasswordResetEmail } from "../auth/firebase.js";

export const passwordSchema = z
  .string()
  .min(10, "Password must be at least 10 characters.")
  .max(200, "Password must be at most 200 characters.");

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
const resetPasswordBody = z.object({
  code: z.string().min(1, "Enter the reset code from the link.").max(2000),
  newPassword: passwordSchema,
});

// The same answer whether or not the email has an account, so this cannot be used to find accounts.
export const FORGOT_PASSWORD_MESSAGE =
  "If an account exists for this email, a password reset link has been sent. The link expires after a short time.";

function resetUnavailable(): AppError {
  return new AppError(503, "RESET_UNAVAILABLE", "Password reset is not available right now. Ask an organization owner for help.");
}

function invalidReset(): AppError {
  return new AppError(400, "INVALID_RESET", "This reset link is invalid or has expired. Request a new one.");
}

export function publicUser(user: { id: string; email: string; name: string; mustChangePassword: boolean }) {
  return { id: user.id, email: user.email, name: user.name, mustChangePassword: user.mustChangePassword };
}

export const authRouter = Router();

// The same answer is given whether or not the email already has an account, so this endpoint cannot be used
// to find out which emails are registered. No session is started here; the person signs in afterwards.
export const REGISTER_MESSAGE =
  "Thanks. If this email is new to TraceStock, your account and organization have been created. Sign in with your email and password to continue.";

authRouter.post("/register", authLimiter, async (req, res) => {
  const input = registerSchema.parse(req.body);
  const passwordHash = await hashPassword(input.password);
  try {
    await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: { email: input.email, name: input.name, passwordHash },
      });
      const org = await tx.organization.create({ data: { name: input.organizationName } });
      await tx.membership.create({
        data: { organizationId: org.id, userId: created.id, role: "OWNER" },
      });
    });
  } catch (err) {
    // An email that already has an account is not reported. Any other failure is still an error.
    if ((err as { code?: string }).code !== "P2002") throw err;
  }
  res.status(202).json({ message: REGISTER_MESSAGE });
});

authRouter.post("/login", authLimiter, async (req, res) => {
  const input = loginSchema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  // Always run a password check so response timing does not reveal whether the email exists.
  const valid = user
    ? await verifyPassword(input.password, user.passwordHash)
    : await verifyPassword(input.password, await dummyHash()).then(() => false);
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
  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
    throw invalidCredentials("The current password is incorrect.");
  }
  const passwordHash = await hashPassword(input.newPassword);
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash, mustChangePassword: false } }),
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
  if (!passwordResetEnabled()) throw resetUnavailable();
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (user && !user.deactivatedAt) {
    try {
      await sendPasswordResetEmail(input.email);
    } catch {
      // Logged without the address. The answer stays the same, so a failure cannot be used to find accounts.
      console.error("Password reset email could not be sent.");
    }
  }
  res.status(202).json({ message: FORGOT_PASSWORD_MESSAGE });
});

// Sets a new password from a one-time code. The code is checked and used up by Firebase; our database
// password is then replaced, and every existing session is signed out.
authRouter.post("/reset-password", resetLimiter, async (req, res) => {
  const input = resetPasswordBody.parse(req.body);
  if (!passwordResetEnabled()) throw resetUnavailable();
  let email: string;
  try {
    email = (await consumeResetCode(input.code, input.newPassword)).toLowerCase();
  } catch (err) {
    if (err instanceof FirebaseError && err.code === "WEAK_PASSWORD") {
      throw new AppError(400, "VALIDATION_ERROR", "Choose a stronger password.", {
        fields: [{ path: "newPassword", message: "Choose a stronger password." }],
      });
    }
    if (err instanceof FirebaseError) throw invalidReset();
    throw new AppError(503, "RESET_UNAVAILABLE", "The password reset service could not be reached. Try again shortly.");
  }
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.deactivatedAt) throw invalidReset();
  const passwordHash = await hashPassword(input.newPassword);
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash, mustChangePassword: false } }),
    prisma.session.deleteMany({ where: { userId: user.id } }),
  ]);
  res.status(204).end();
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
