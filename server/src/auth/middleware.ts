import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../db.js";
import { errors } from "../http/errors.js";
import { hasPermission, type Permission, type Role } from "./rbac.js";
import { hashToken, readToken } from "./session.js";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  mustChangePassword: boolean;
}

export interface Membership {
  organizationId: string;
  role: Role;
  membershipId: string;
}

// Express requires this global namespace to attach req.user; it is the documented way to type it.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
      membership?: Membership;
    }
  }
}

// Verifies the session cookie and attaches the signed-in user to the request.
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = readToken(req);
    if (!token) throw errors.unauthorized();

    const session = await prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    });
    if (!session || session.expiresAt.getTime() <= Date.now() || session.user.deactivatedAt) {
      if (session) await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
      throw errors.unauthorized();
    }

    req.user = {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
      mustChangePassword: session.user.mustChangePassword,
    };
    next();
  } catch (err) {
    next(err);
  }
}

const uuid = z.uuid();

// Resolves the :orgId route parameter and confirms the signed-in user is a member of it.
// Non-members receive 404 (not 403) so the existence of other organizations is not revealed.
export async function requireMembership(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) throw errors.unauthorized();
    const orgId = uuid.safeParse(req.params.orgId);
    if (!orgId.success) throw errors.notFound("Organization");

    const membership = await prisma.membership.findUnique({
      where: { organizationId_userId: { organizationId: orgId.data, userId: req.user.id } },
      select: { id: true, role: true, organizationId: true },
    });
    if (!membership) throw errors.notFound("Organization");

    req.membership = {
      organizationId: membership.organizationId,
      role: membership.role,
      membershipId: membership.id,
    };
    next();
  } catch (err) {
    next(err);
  }
}

// Checks a permission for the current organization membership. Must run after requireMembership.
export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.membership) {
      next(errors.notFound("Organization"));
      return;
    }
    if (!hasPermission(req.membership.role, permission)) {
      next(errors.forbidden());
      return;
    }
    next();
  };
}

// Convenience: the verified organization id for handlers. Never read it from the body.
export function orgIdOf(req: Request): string {
  if (!req.membership) throw errors.notFound("Organization");
  return req.membership.organizationId;
}
