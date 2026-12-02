import { randomUUID } from "node:crypto";
import { prisma, type Tx } from "../db.js";
import type { MovementType } from "../generated/prisma/client.js";
import { AppError, errors } from "../http/errors.js";

// The ledger is the single place where stock balances change.
//
// Rules enforced here (and tested in test/ledger.integration.test.ts):
// 1. Every change happens inside one database transaction.
// 2. The StockLevel row is locked (SELECT ... FOR UPDATE) before reading the balance, so two
//    simultaneous operations on the same product and location run one after the other.
// 3. A change that would make the balance negative is rejected with INSUFFICIENT_STOCK.
// 4. Each change writes an append-only StockMovement that records the balance after the change.
//    Movements are never updated or deleted; a database trigger blocks that too.
// 5. Corrections are new compensating movements that point at the original movement.

const TX_OPTIONS = { maxWait: 5_000, timeout: 15_000 };

export interface LedgerContext {
  organizationId: string;
  actorId: string;
  // Optional: an outer transaction. Pass it when several stock operations must succeed or fail together
  // (for example when seeding an organization). Without it, each operation runs in its own transaction.
  tx?: Tx;
}

// Runs the work inside the caller's transaction when one is given, otherwise in a new transaction.
async function runInTx<T>(ctx: LedgerContext, work: (tx: Tx) => Promise<T>): Promise<T> {
  if (ctx.tx) return work(ctx.tx);
  return prisma.$transaction(work, TX_OPTIONS);
}

export function insufficientStock(available: number, requested: number): AppError {
  return new AppError(409, "INSUFFICIENT_STOCK", "There is not enough stock at this location.", {
    available,
    requested,
  });
}

// Ensures a balance row exists and locks it for the rest of the transaction.
async function lockStockRow(tx: Tx, organizationId: string, productId: string, locationId: string): Promise<void> {
  await tx.stockLevel.createMany({
    data: [{ organizationId, productId, locationId, quantity: 0 }],
    skipDuplicates: true,
  });
  await tx.$queryRaw`SELECT "id" FROM "StockLevel"
    WHERE "productId" = ${productId}::uuid AND "locationId" = ${locationId}::uuid
    FOR UPDATE`;
}

async function loadProductAndLocation(tx: Tx, ctx: LedgerContext, productId: string, locationId: string) {
  const product = await tx.product.findFirst({ where: { id: productId, organizationId: ctx.organizationId } });
  if (!product) throw errors.notFound("Product");
  const location = await tx.location.findFirst({ where: { id: locationId, organizationId: ctx.organizationId } });
  if (!location) throw errors.notFound("Location");
  if (product.status !== "ACTIVE") {
    throw errors.conflict("Archived products cannot be moved. Restore the product first.");
  }
  if (!location.active) {
    throw errors.conflict("This location is inactive. Reactivate it before moving stock there.");
  }
  return { product, location };
}

interface EntryInput {
  productId: string;
  locationId: string;
  type: MovementType;
  quantityDelta: number;
  reason?: string | null;
  reference?: string | null;
  transferId?: string | null;
  reversesMovementId?: string | null;
}

// Applies one ledger entry inside an open transaction. Callers must have validated inputs.
async function applyEntry(tx: Tx, ctx: LedgerContext, input: EntryInput) {
  if (!Number.isInteger(input.quantityDelta) || input.quantityDelta === 0) {
    throw errors.badRequest("Quantity must be a whole number and not zero.");
  }

  await lockStockRow(tx, ctx.organizationId, input.productId, input.locationId);
  const level = await tx.stockLevel.findUniqueOrThrow({
    where: { productId_locationId: { productId: input.productId, locationId: input.locationId } },
  });

  const next = level.quantity + input.quantityDelta;
  if (next < 0) throw insufficientStock(level.quantity, -input.quantityDelta);

  await tx.stockLevel.update({ where: { id: level.id }, data: { quantity: next } });

  return tx.stockMovement.create({
    data: {
      organizationId: ctx.organizationId,
      productId: input.productId,
      locationId: input.locationId,
      type: input.type,
      quantityDelta: input.quantityDelta,
      balanceAfter: next,
      reason: input.reason ?? null,
      reference: input.reference ?? null,
      transferId: input.transferId ?? null,
      reversesMovementId: input.reversesMovementId ?? null,
      recordedById: ctx.actorId,
    },
  });
}

function requirePositive(quantity: number): void {
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw errors.badRequest("Quantity must be a whole number greater than zero.");
  }
}

export async function receiveStock(
  ctx: LedgerContext,
  input: { productId: string; locationId: string; quantity: number; reference?: string | null; reason?: string | null },
) {
  requirePositive(input.quantity);
  return runInTx(ctx, async (tx) => {
    await loadProductAndLocation(tx, ctx, input.productId, input.locationId);
    return applyEntry(tx, ctx, {
      productId: input.productId,
      locationId: input.locationId,
      type: "RECEIPT",
      quantityDelta: input.quantity,
      reference: input.reference,
      reason: input.reason,
    });
  });
}

export async function issueStock(
  ctx: LedgerContext,
  input: { productId: string; locationId: string; quantity: number; reference?: string | null; reason?: string | null },
) {
  requirePositive(input.quantity);
  return runInTx(ctx, async (tx) => {
    await loadProductAndLocation(tx, ctx, input.productId, input.locationId);
    return applyEntry(tx, ctx, {
      productId: input.productId,
      locationId: input.locationId,
      type: "ISSUE",
      quantityDelta: -input.quantity,
      reference: input.reference,
      reason: input.reason,
    });
  });
}

export async function adjustStock(
  ctx: LedgerContext,
  input: { productId: string; locationId: string; quantityDelta: number; reason: string; reference?: string | null },
) {
  return runInTx(ctx, async (tx) => {
    await loadProductAndLocation(tx, ctx, input.productId, input.locationId);
    return applyEntry(tx, ctx, {
      productId: input.productId,
      locationId: input.locationId,
      type: "ADJUSTMENT",
      quantityDelta: input.quantityDelta,
      reason: input.reason,
      reference: input.reference,
    });
  });
}

export async function recordOpeningBalance(
  ctx: LedgerContext,
  input: { productId: string; locationId: string; quantity: number; reason?: string | null },
) {
  requirePositive(input.quantity);
  return runInTx(ctx, async (tx) => {
    await loadProductAndLocation(tx, ctx, input.productId, input.locationId);
    // Lock first so two concurrent opening-balance requests cannot both succeed.
    await lockStockRow(tx, ctx.organizationId, input.productId, input.locationId);
    const existing = await tx.stockMovement.count({
      where: { organizationId: ctx.organizationId, productId: input.productId, locationId: input.locationId },
    });
    if (existing > 0) {
      throw errors.conflict(
        "This product already has movements at this location. Use receive or adjust instead.",
      );
    }
    return applyEntry(tx, ctx, {
      productId: input.productId,
      locationId: input.locationId,
      type: "OPENING_BALANCE",
      quantityDelta: input.quantity,
      reason: input.reason ?? "Opening balance",
    });
  });
}

export async function transferStock(
  ctx: LedgerContext,
  input: {
    productId: string;
    fromLocationId: string;
    toLocationId: string;
    quantity: number;
    reason?: string | null;
    reference?: string | null;
  },
) {
  requirePositive(input.quantity);
  if (input.fromLocationId === input.toLocationId) {
    throw errors.badRequest("Choose two different locations for a transfer.");
  }
  const transferId = randomUUID();
  return runInTx(ctx, async (tx) => {
    await loadProductAndLocation(tx, ctx, input.productId, input.fromLocationId);
    await loadProductAndLocation(tx, ctx, input.productId, input.toLocationId);

    // Lock both rows in a fixed order (by location id) to prevent deadlocks between two transfers.
    const [first, second] = [input.fromLocationId, input.toLocationId].sort();
    await lockStockRow(tx, ctx.organizationId, input.productId, first!);
    await lockStockRow(tx, ctx.organizationId, input.productId, second!);

    const out = await applyEntry(tx, ctx, {
      productId: input.productId,
      locationId: input.fromLocationId,
      type: "TRANSFER_OUT",
      quantityDelta: -input.quantity,
      reason: input.reason,
      reference: input.reference,
      transferId,
    });
    const inMovement = await applyEntry(tx, ctx, {
      productId: input.productId,
      locationId: input.toLocationId,
      type: "TRANSFER_IN",
      quantityDelta: input.quantity,
      reason: input.reason,
      reference: input.reference,
      transferId,
    });
    return { transferId, out, in: inMovement };
  });
}

// Creates a compensating movement. The original row is never edited.
export async function correctMovement(ctx: LedgerContext, input: { movementId: string; reason: string }) {
  return runInTx(ctx, async (tx) => {
    const original = await tx.stockMovement.findFirst({
      where: { id: input.movementId, organizationId: ctx.organizationId },
    });
    if (!original) throw errors.notFound("Movement");
    if (original.reversesMovementId) {
      throw errors.conflict("A correction cannot be corrected. Record a new adjustment instead.");
    }
    if (original.type === "TRANSFER_OUT" || original.type === "TRANSFER_IN") {
      throw errors.conflict(
        "Transfer legs cannot be corrected one at a time. Record a transfer in the opposite direction.",
      );
    }
    const already = await tx.stockMovement.findFirst({
      where: { organizationId: ctx.organizationId, reversesMovementId: original.id },
      select: { id: true },
    });
    if (already) throw errors.conflict("This movement has already been corrected.");

    await loadProductAndLocation(tx, ctx, original.productId, original.locationId);

    return applyEntry(tx, ctx, {
      productId: original.productId,
      locationId: original.locationId,
      type: "CORRECTION",
      quantityDelta: -original.quantityDelta,
      reason: input.reason,
      reversesMovementId: original.id,
    });
  });
}
