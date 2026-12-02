import { Router } from "express";
import { z } from "zod";
import { orgIdOf, requirePermission } from "../auth/middleware.js";
import { canManageRole, ROLE_LABELS, ROLES, type Role } from "../auth/rbac.js";
import { hashPassword } from "../auth/password.js";
import { recordAudit } from "../audit.js";
import { prisma } from "../db.js";
import { errors, AppError } from "../http/errors.js";
import { onHandByProduct } from "../services/stock-queries.js";
import { movementInclude, movementView } from "../services/movements.js";
import { passwordSchema } from "./auth.js";

const idSchema = z.uuid("Invalid identifier.");
const roleSchema = z.enum(ROLES, { error: "Choose a valid role." });

const orgUpdateBody = z.object({ name: z.string().trim().min(2, "Enter an organization name.").max(120) });

const createMemberBody = z.object({
  name: z.string().trim().min(2, "Enter a name.").max(100),
  email: z.email("Enter a valid email address.").max(254).transform((v) => v.trim().toLowerCase()),
  role: roleSchema,
  // Used only when the email is not yet registered. The person must change it at first sign-in.
  temporaryPassword: passwordSchema.optional(),
});

const updateMemberBody = z.object({ role: roleSchema });

export const orgRouter = Router({ mergeParams: true });

orgRouter.get("/", async (req, res) => {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgIdOf(req) } });
  res.json({ organization: { id: org.id, name: org.name, createdAt: org.createdAt } });
});

orgRouter.patch("/", requirePermission("org:update"), async (req, res) => {
  const input = orgUpdateBody.parse(req.body);
  const orgId = orgIdOf(req);
  const org = await prisma.$transaction(async (tx) => {
    const row = await tx.organization.update({ where: { id: orgId }, data: { name: input.name } });
    await recordAudit(
      { organizationId: orgId, actorId: req.user!.id, action: "organization.updated", targetType: "organization", targetId: orgId, summary: `Organization renamed to "${row.name}".` },
      tx,
    );
    return row;
  });
  res.json({ organization: { id: org.id, name: org.name, createdAt: org.createdAt } });
});

// ---- Members ----------------------------------------------------------------

orgRouter.get("/members", requirePermission("member:read"), async (req, res) => {
  const orgId = orgIdOf(req);
  const members = await prisma.membership.findMany({
    where: { organizationId: orgId },
    include: { user: { select: { id: true, name: true, email: true, mustChangePassword: true, deactivatedAt: true, _count: { select: { memberships: true } } } } },
    orderBy: { createdAt: "asc" },
  });
  const isOwner = req.membership!.role === "OWNER";
  res.json({
    members: members.map((m) => ({
      membershipId: m.id,
      userId: m.user.id,
      name: m.user.name,
      email: m.user.email,
      role: m.role,
      roleLabel: ROLE_LABELS[m.role],
      mustChangePassword: m.user.mustChangePassword,
      isCurrentUser: m.user.id === req.user!.id,
      joinedAt: m.createdAt,
      deactivated: m.user.deactivatedAt !== null,
      // Only owners can deactivate, and only people who belong to this organization alone.
      canDeactivate: isOwner && m.role !== "OWNER" && m.user.id !== req.user!.id && m.user.deactivatedAt === null && m.user._count.memberships === 1,
      canReactivate: isOwner && m.user.deactivatedAt !== null,
    })),
    roles: ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] })),
  });
});

orgRouter.post("/members", requirePermission("member:manage"), async (req, res) => {
  const input = createMemberBody.parse(req.body);
  const orgId = orgIdOf(req);
  const actorRole = req.membership!.role;
  if (!canManageRole(actorRole, input.role)) {
    throw errors.forbidden();
  }

  const existingUser = await prisma.user.findUnique({ where: { email: input.email } });
  if (!existingUser && !input.temporaryPassword) {
    throw new AppError(400, "VALIDATION_ERROR", "Set a temporary password for this new person.", {
      fields: [{ path: "temporaryPassword", message: "Required for a new account." }],
    });
  }

  const passwordHash = !existingUser ? await hashPassword(input.temporaryPassword!) : null;

  const membership = await prisma.$transaction(async (tx) => {
    const user =
      existingUser ??
      (await tx.user.create({
        data: { email: input.email, name: input.name, passwordHash: passwordHash!, mustChangePassword: true },
      }));
    const created = await tx.membership.create({
      data: { organizationId: orgId, userId: user.id, role: input.role },
      include: { user: { select: { id: true, name: true, email: true, mustChangePassword: true } } },
    });
    await recordAudit(
      {
        organizationId: orgId,
        actorId: req.user!.id,
        action: "member.added",
        targetType: "membership",
        targetId: created.id,
        summary: `${created.user.email} added as ${ROLE_LABELS[input.role]}.`,
        metadata: { role: input.role },
      },
      tx,
    );
    return created;
  }).catch((err: unknown) => {
    if ((err as { code?: string }).code === "P2002") {
      throw errors.conflict("This person is already a member of this organization.");
    }
    throw err;
  });

  res.status(201).json({
    member: {
      membershipId: membership.id,
      userId: membership.user.id,
      name: membership.user.name,
      email: membership.user.email,
      role: membership.role,
      roleLabel: ROLE_LABELS[membership.role],
      mustChangePassword: membership.user.mustChangePassword,
      isCurrentUser: false,
    },
    // Shown once. TraceStock does not send email, so the owner must pass this on securely.
    temporaryPasswordIssued: !existingUser,
  });
});

async function findTargetMembership(membershipId: string, orgId: string) {
  const target = await prisma.membership.findFirst({ where: { id: membershipId, organizationId: orgId } });
  if (!target) throw errors.notFound("Member");
  return target;
}

async function countOwners(orgId: string): Promise<number> {
  return prisma.membership.count({ where: { organizationId: orgId, role: "OWNER" } });
}

// Deactivates a person's account: they can no longer sign in, and their open sessions end at once.
// Owners only, and only for people whose sole organization is this one, so an owner here cannot lock
// someone out of a different organization.
orgRouter.post("/members/:membershipId/deactivate", requirePermission("member:manage"), async (req, res) => {
  const membershipId = idSchema.parse(req.params.membershipId);
  const orgId = orgIdOf(req);
  if (req.membership!.role !== "OWNER") throw errors.forbidden();
  const target = await findTargetMembership(membershipId, orgId);
  if (target.userId === req.user!.id) throw errors.conflict("You cannot deactivate your own account.");
  if (target.role === "OWNER") throw errors.conflict("Remove the owner role before deactivating this account.");
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: target.userId },
    select: { id: true, deactivatedAt: true, _count: { select: { memberships: true } } },
  });
  if (user.deactivatedAt) throw errors.conflict("This account is already deactivated.");
  if (user._count.memberships !== 1) {
    throw errors.conflict("This person also belongs to another organization, so their account cannot be deactivated from here.");
  }
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { deactivatedAt: new Date() } });
    await tx.session.deleteMany({ where: { userId: user.id } });
    await recordAudit(
      { organizationId: orgId, actorId: req.user!.id, action: "member.deactivated", targetType: "user", targetId: user.id, summary: "Account deactivated." },
      tx,
    );
  });
  res.status(204).end();
});

// Lets an owner restore a deactivated account. The person can sign in again with their existing password.
orgRouter.post("/members/:membershipId/reactivate", requirePermission("member:manage"), async (req, res) => {
  const membershipId = idSchema.parse(req.params.membershipId);
  const orgId = orgIdOf(req);
  if (req.membership!.role !== "OWNER") throw errors.forbidden();
  const target = await findTargetMembership(membershipId, orgId);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: target.userId }, select: { id: true, deactivatedAt: true } });
  if (!user.deactivatedAt) throw errors.conflict("This account is not deactivated.");
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { deactivatedAt: null } });
    await recordAudit(
      { organizationId: orgId, actorId: req.user!.id, action: "member.reactivated", targetType: "user", targetId: user.id, summary: "Account reactivated." },
      tx,
    );
  });
  res.status(204).end();
});

orgRouter.patch("/members/:membershipId", requirePermission("member:manage"), async (req, res) => {
  const membershipId = idSchema.parse(req.params.membershipId);
  const input = updateMemberBody.parse(req.body);
  const orgId = orgIdOf(req);
  const actorRole = req.membership!.role;
  const target = await findTargetMembership(membershipId, orgId);

  if (target.userId === req.user!.id) {
    throw errors.conflict("You cannot change your own role. Ask another administrator.");
  }
  if (!canManageRole(actorRole, target.role) || !canManageRole(actorRole, input.role as Role)) {
    throw errors.forbidden();
  }
  if (target.role === "OWNER" && input.role !== "OWNER" && (await countOwners(orgId)) <= 1) {
    throw errors.conflict("An organization must keep at least one owner.");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const row = await tx.membership.update({
      where: { id: membershipId },
      data: { role: input.role },
      include: { user: { select: { id: true, name: true, email: true, mustChangePassword: true } } },
    });
    await recordAudit(
      {
        organizationId: orgId,
        actorId: req.user!.id,
        action: "member.role_changed",
        targetType: "membership",
        targetId: membershipId,
        summary: `${row.user.email} changed to ${ROLE_LABELS[row.role]}.`,
        metadata: { from: target.role, to: row.role },
      },
      tx,
    );
    return row;
  });
  res.json({
    member: {
      membershipId: updated.id,
      userId: updated.user.id,
      name: updated.user.name,
      email: updated.user.email,
      role: updated.role,
      roleLabel: ROLE_LABELS[updated.role],
      mustChangePassword: updated.user.mustChangePassword,
      isCurrentUser: false,
    },
  });
});

orgRouter.delete("/members/:membershipId", requirePermission("member:manage"), async (req, res) => {
  const membershipId = idSchema.parse(req.params.membershipId);
  const orgId = orgIdOf(req);
  const actorRole = req.membership!.role;
  const target = await findTargetMembership(membershipId, orgId);

  if (target.userId === req.user!.id) {
    throw errors.conflict("You cannot remove yourself from the organization.");
  }
  if (!canManageRole(actorRole, target.role)) throw errors.forbidden();
  if (target.role === "OWNER" && (await countOwners(orgId)) <= 1) {
    throw errors.conflict("An organization must keep at least one owner.");
  }

  await prisma.$transaction(async (tx) => {
    await tx.membership.delete({ where: { id: membershipId } });
    await recordAudit(
      {
        organizationId: orgId,
        actorId: req.user!.id,
        action: "member.removed",
        targetType: "membership",
        targetId: membershipId,
        summary: `Member with role ${ROLE_LABELS[target.role]} removed. Their past stock movements remain in the history.`,
      },
      tx,
    );
  });
  res.status(204).end();
});

// ---- Audit ------------------------------------------------------------------

orgRouter.get("/audit", requirePermission("audit:read"), async (req, res) => {
  const q = z
    .object({
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(50),
    })
    .parse(req.query);
  const orgId = orgIdOf(req);
  const [total, events] = await Promise.all([
    prisma.auditEvent.count({ where: { organizationId: orgId } }),
    prisma.auditEvent.findMany({
      where: { organizationId: orgId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);
  const actorIds = [...new Set(events.map((e) => e.actorId).filter((v): v is string => !!v))];
  const actors = actorIds.length
    ? await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } })
    : [];
  const names = new Map(actors.map((a) => [a.id, a.name]));
  res.json({
    events: events.map((e) => ({
      id: e.id,
      action: e.action,
      targetType: e.targetType,
      targetId: e.targetId,
      summary: e.summary,
      actorName: e.actorId ? (names.get(e.actorId) ?? "Former member") : "System",
      createdAt: e.createdAt,
    })),
    pagination: { page: q.page, pageSize: q.pageSize, total, totalPages: Math.max(1, Math.ceil(total / q.pageSize)) },
  });
});

// ---- Sign-in history --------------------------------------------------------

// Sign-in attempts by people who are members of this organization. Attempts for addresses that are not
// members (including unknown addresses) are not shown, so this screen cannot reveal other people's accounts.
orgRouter.get("/login-history", requirePermission("audit:read"), async (req, res) => {
  const q = z
    .object({
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(25),
    })
    .parse(req.query);
  const orgId = orgIdOf(req);
  const memberships = await prisma.membership.findMany({ where: { organizationId: orgId }, select: { userId: true } });
  const memberIds = memberships.map((m) => m.userId);
  const where = { userId: { in: memberIds } };
  const [total, events] = await Promise.all([
    prisma.loginEvent.count({ where }),
    prisma.loginEvent.findMany({
      where,
      include: { user: { select: { name: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);
  res.json({
    events: events.map((e) => ({
      id: e.id,
      personName: e.user?.name ?? "Unknown",
      email: e.email,
      succeeded: e.succeeded,
      ipAddress: e.ipAddress,
      userAgent: e.userAgent,
      createdAt: e.createdAt,
    })),
    pagination: { page: q.page, pageSize: q.pageSize, total, totalPages: Math.max(1, Math.ceil(total / q.pageSize)) },
  });
});

// ---- Dashboard --------------------------------------------------------------

orgRouter.get("/dashboard", requirePermission("stock:read"), async (req, res) => {
  const orgId = orgIdOf(req);
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [products, locations, movementsLast7Days, recent] = await Promise.all([
    prisma.product.findMany({ where: { organizationId: orgId, status: "ACTIVE" }, select: { id: true, reorderThreshold: true, sku: true, name: true, unitOfMeasure: true } }),
    prisma.location.count({ where: { organizationId: orgId, active: true } }),
    prisma.stockMovement.count({ where: { organizationId: orgId, createdAt: { gte: sevenDaysAgo } } }),
    prisma.stockMovement.findMany({
      where: { organizationId: orgId },
      include: movementInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 8,
    }),
  ]);
  const onHand = await onHandByProduct(orgId, products.map((p) => p.id));
  const lowStock = products
    .map((p) => ({ ...p, onHand: onHand.get(p.id) ?? 0 }))
    .filter((p) => p.reorderThreshold > 0 && p.onHand < p.reorderThreshold)
    .sort((a, b) => a.onHand - a.reorderThreshold - (b.onHand - b.reorderThreshold))
    .slice(0, 5)
    .map((p) => ({ productId: p.id, sku: p.sku, name: p.name, unitOfMeasure: p.unitOfMeasure, onHand: p.onHand, reorderThreshold: p.reorderThreshold }));
  const totalUnits = [...onHand.values()].reduce((s, v) => s + v, 0);

  res.json({
    metrics: {
      activeProducts: products.length,
      lowStockProducts: products.filter((p) => p.reorderThreshold > 0 && (onHand.get(p.id) ?? 0) < p.reorderThreshold).length,
      activeLocations: locations,
      totalUnitsOnHand: totalUnits,
      movementsLast7Days,
    },
    lowStock,
    recentMovements: recent.map(movementView),
  });
});
