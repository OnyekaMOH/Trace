import { Router } from "express";
import { z } from "zod";
import { orgIdOf, requirePermission } from "../auth/middleware.js";
import { prisma, type Tx } from "../db.js";
import { runIdempotent } from "../http/idempotency.js";
import { errors } from "../http/errors.js";
import {
  adjustStock,
  correctMovement,
  issueStock,
  receiveStock,
  recordOpeningBalance,
  transferStock,
} from "../services/ledger.js";
import { movementWhere, movementFilterSchema, movementView, movementInclude } from "../services/movements.js";

const idSchema = z.uuid("Invalid identifier.");
const quantity = z
  .number({ error: "Enter a quantity." })
  .int("Quantity must be a whole number.")
  .min(1, "Quantity must be at least 1.")
  .max(1_000_000_000);
const optionalShortText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));
const reasonText = z.string().trim().min(3, "Enter a reason (at least 3 characters).").max(500);

const receiveBody = z.object({
  productId: idSchema,
  locationId: idSchema,
  quantity,
  reference: optionalShortText(100),
  reason: optionalShortText(500),
});

const issueBody = receiveBody;

const adjustBody = z.object({
  productId: idSchema,
  locationId: idSchema,
  quantityDelta: z
    .number({ error: "Enter a positive or negative quantity." })
    .int("Quantity must be a whole number.")
    .refine((n) => n !== 0, "Adjustment cannot be zero.")
    .refine((n) => Math.abs(n) <= 1_000_000_000, "Adjustment is too large."),
  reason: reasonText,
  reference: optionalShortText(100),
});

const openingBody = z.object({
  productId: idSchema,
  locationId: idSchema,
  quantity,
  reason: optionalShortText(500),
});

const transferBody = z.object({
  productId: idSchema,
  fromLocationId: idSchema,
  toLocationId: idSchema,
  quantity,
  reason: optionalShortText(500),
  reference: optionalShortText(100),
});

const correctBody = z.object({ reason: reasonText });

const levelQuery = z.object({
  productId: idSchema.optional(),
  locationId: idSchema.optional(),
});

export const stockRouter = Router();

stockRouter.get("/levels", requirePermission("stock:read"), async (req, res) => {
  const q = levelQuery.parse(req.query);
  const levels = await prisma.stockLevel.findMany({
    where: {
      organizationId: orgIdOf(req),
      ...(q.productId ? { productId: q.productId } : {}),
      ...(q.locationId ? { locationId: q.locationId } : {}),
    },
    include: {
      product: { select: { id: true, sku: true, name: true, unitOfMeasure: true, status: true, reorderThreshold: true } },
      location: { select: { id: true, name: true, code: true, active: true } },
    },
    orderBy: [{ product: { name: "asc" } }, { location: { name: "asc" } }],
  });
  res.json({
    levels: levels.map((l) => ({
      productId: l.product.id,
      productSku: l.product.sku,
      productName: l.product.name,
      unitOfMeasure: l.product.unitOfMeasure,
      productStatus: l.product.status,
      reorderThreshold: l.product.reorderThreshold,
      locationId: l.location.id,
      locationName: l.location.name,
      locationCode: l.location.code,
      locationActive: l.location.active,
      quantity: l.quantity,
      updatedAt: l.updatedAt,
    })),
  });
});

// Each stock operation can be retried safely when the browser sends an Idempotency-Key header (see http/idempotency.ts).
stockRouter.post("/operations/receive", requirePermission("stock:receive_issue"), async (req, res) => {
  const input = receiveBody.parse(req.body);
  const orgId = orgIdOf(req);
  const out = await runIdempotent(req, orgId, req.user!.id, async (tx) => {
    const movement = await receiveStock({ organizationId: orgId, actorId: req.user!.id, tx }, { ...input });
    return { status: 201, body: { movement: movementView(await loadMovement(movement.id, orgId, tx)) } };
  });
  res.status(out.status).json(out.body);
});

stockRouter.post("/operations/issue", requirePermission("stock:receive_issue"), async (req, res) => {
  const input = issueBody.parse(req.body);
  const orgId = orgIdOf(req);
  const out = await runIdempotent(req, orgId, req.user!.id, async (tx) => {
    const movement = await issueStock({ organizationId: orgId, actorId: req.user!.id, tx }, { ...input });
    return { status: 201, body: { movement: movementView(await loadMovement(movement.id, orgId, tx)) } };
  });
  res.status(out.status).json(out.body);
});

stockRouter.post("/operations/adjust", requirePermission("stock:adjust"), async (req, res) => {
  const input = adjustBody.parse(req.body);
  const orgId = orgIdOf(req);
  const out = await runIdempotent(req, orgId, req.user!.id, async (tx) => {
    const movement = await adjustStock({ organizationId: orgId, actorId: req.user!.id, tx }, { ...input, reason: input.reason });
    return { status: 201, body: { movement: movementView(await loadMovement(movement.id, orgId, tx)) } };
  });
  res.status(out.status).json(out.body);
});

stockRouter.post("/operations/opening-balance", requirePermission("stock:adjust"), async (req, res) => {
  const input = openingBody.parse(req.body);
  const orgId = orgIdOf(req);
  const out = await runIdempotent(req, orgId, req.user!.id, async (tx) => {
    const movement = await recordOpeningBalance({ organizationId: orgId, actorId: req.user!.id, tx }, { ...input });
    return { status: 201, body: { movement: movementView(await loadMovement(movement.id, orgId, tx)) } };
  });
  res.status(out.status).json(out.body);
});

stockRouter.post("/operations/transfer", requirePermission("stock:adjust"), async (req, res) => {
  const input = transferBody.parse(req.body);
  const orgId = orgIdOf(req);
  const out = await runIdempotent(req, orgId, req.user!.id, async (tx) => {
    const result = await transferStock({ organizationId: orgId, actorId: req.user!.id, tx }, { ...input });
    return {
      status: 201,
      body: {
        transferId: result.transferId,
        movements: [await loadMovement(result.out.id, orgId, tx), await loadMovement(result.in.id, orgId, tx)].map(movementView),
      },
    };
  });
  res.status(out.status).json(out.body);
});

stockRouter.post("/movements/:movementId/correct", requirePermission("stock:adjust"), async (req, res) => {
  const movementId = idSchema.parse(req.params.movementId);
  const input = correctBody.parse(req.body);
  const orgId = orgIdOf(req);
  const out = await runIdempotent(req, orgId, req.user!.id, async (tx) => {
    const correction = await correctMovement({ organizationId: orgId, actorId: req.user!.id, tx }, { movementId, reason: input.reason });
    return { status: 201, body: { movement: movementView(await loadMovement(correction.id, orgId, tx)) } };
  });
  res.status(out.status).json(out.body);
});

stockRouter.get("/movements", requirePermission("stock:read"), async (req, res) => {
  const q = movementFilterSchema
    .extend({
      page: z.coerce.number().int().min(1).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(25),
    })
    .parse(req.query);
  const where = movementWhere(orgIdOf(req), q);
  const [total, rows] = await Promise.all([
    prisma.stockMovement.count({ where }),
    prisma.stockMovement.findMany({
      where,
      include: movementInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
  ]);
  res.json({
    movements: rows.map(movementView),
    pagination: { page: q.page, pageSize: q.pageSize, total, totalPages: Math.max(1, Math.ceil(total / q.pageSize)) },
  });
});

async function loadMovement(id: string, organizationId: string, client: Tx | typeof prisma = prisma) {
  const row = await client.stockMovement.findFirst({
    where: { id, organizationId },
    include: movementInclude,
  });
  if (!row) throw errors.notFound("Movement");
  return row;
}
