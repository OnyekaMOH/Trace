import { z } from "zod";
import type { Prisma, StockMovement } from "../generated/prisma/client.js";

export const MOVEMENT_TYPES = [
  "OPENING_BALANCE",
  "RECEIPT",
  "ISSUE",
  "ADJUSTMENT",
  "TRANSFER_OUT",
  "TRANSFER_IN",
  "CORRECTION",
] as const;

const isoDate = z.iso.date("Use the format YYYY-MM-DD.");

// Shared filter definition for the movement history screen and its CSV export.
export const movementFilterSchema = z.object({
  productId: z.uuid().optional(),
  locationId: z.uuid().optional(),
  type: z.enum(MOVEMENT_TYPES).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  q: z.string().trim().max(100).optional(),
  recordedById: z.uuid().optional(),
});

export type MovementFilters = z.infer<typeof movementFilterSchema>;

export function movementWhere(organizationId: string, f: MovementFilters): Prisma.StockMovementWhereInput {
  const createdAt: Prisma.DateTimeFilter = {};
  if (f.from) createdAt.gte = new Date(`${f.from}T00:00:00.000Z`);
  if (f.to) createdAt.lt = new Date(new Date(`${f.to}T00:00:00.000Z`).getTime() + 24 * 60 * 60 * 1000);

  return {
    organizationId,
    ...(f.productId ? { productId: f.productId } : {}),
    ...(f.locationId ? { locationId: f.locationId } : {}),
    ...(f.type ? { type: f.type } : {}),
    ...(f.recordedById ? { recordedById: f.recordedById } : {}),
    ...(f.from || f.to ? { createdAt } : {}),
    ...(f.q
      ? {
          OR: [
            { reference: { contains: f.q, mode: "insensitive" as const } },
            { reason: { contains: f.q, mode: "insensitive" as const } },
            { product: { sku: { contains: f.q.toUpperCase() } } },
          ],
        }
      : {}),
  };
}

export const movementInclude = {
  product: { select: { id: true, sku: true, name: true, unitOfMeasure: true } },
  location: { select: { id: true, name: true, code: true } },
  recordedBy: { select: { id: true, name: true } },
} satisfies Prisma.StockMovementInclude;

type MovementWithRelations = StockMovement & {
  product: { id: string; sku: string; name: string; unitOfMeasure: string };
  location: { id: string; name: string; code: string };
  recordedBy: { id: string; name: string };
};

export function movementView(m: MovementWithRelations) {
  return {
    id: m.id,
    type: m.type,
    quantityDelta: m.quantityDelta,
    balanceAfter: m.balanceAfter,
    reason: m.reason,
    reference: m.reference,
    transferId: m.transferId,
    reversesMovementId: m.reversesMovementId,
    createdAt: m.createdAt,
    productId: m.product.id,
    productSku: m.product.sku,
    productName: m.product.name,
    unitOfMeasure: m.product.unitOfMeasure,
    locationId: m.location.id,
    locationName: m.location.name,
    locationCode: m.location.code,
    recordedById: m.recordedBy.id,
    recordedByName: m.recordedBy.name,
  };
}
