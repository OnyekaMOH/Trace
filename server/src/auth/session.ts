import { createHash, randomBytes } from "node:crypto";
import type { CookieOptions, Request, Response } from "express";
import { getConfig } from "../config.js";
import { prisma } from "../db.js";

export const SESSION_COOKIE = "ts_session";

// Opaque random token in an HttpOnly cookie. Only a SHA-256 hash is stored in the database,
// so a leaked database backup cannot be used to hijack sessions.
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function cookieOptions(expires: Date): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: getConfig().NODE_ENV === "production",
    path: "/",
    expires,
  };
}

// Keeps a short, readable description of the client, for the "Your devices" list.
export function clientDetails(req: Request): { ipAddress: string | null; userAgent: string | null } {
  const agent = req.headers["user-agent"];
  return {
    ipAddress: req.ip ?? null,
    userAgent: typeof agent === "string" ? agent.slice(0, 300) : null,
  };
}

export async function startSession(req: Request, res: Response, userId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + getConfig().SESSION_TTL_HOURS * 60 * 60 * 1000);
  await prisma.session.create({
    data: { userId, tokenHash: hashToken(token), expiresAt, ...clientDetails(req) },
  });
  res.cookie(SESSION_COOKIE, token, cookieOptions(expiresAt));
}

export async function endSession(req: Request, res: Response): Promise<void> {
  const token = readToken(req);
  if (token) {
    await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  res.clearCookie(SESSION_COOKIE, { path: "/", httpOnly: true, sameSite: "lax", secure: getConfig().NODE_ENV === "production" });
}

export function readToken(req: Request): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) {
      const value = rest.join("=");
      return value.length > 0 && value.length < 200 ? decodeURIComponent(value) : undefined;
    }
  }
  return undefined;
}
