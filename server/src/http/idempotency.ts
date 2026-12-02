import { createHash } from "node:crypto";
import type { Request } from "express";
import type { Prisma } from "../generated/prisma/client.js";
import { prisma, type Tx } from "../db.js";
import { errors } from "./errors.js";

// Makes a save safe to retry. When the browser sends an Idempotency-Key header:
// - the first submission runs and its result is stored with the key;
// - a repeat with the same key and the same request returns the stored result and records nothing new;
// - the same key with a different request is refused, so a key cannot be reused by accident.
// Without the header, the request runs once as before.

const KEY_PATTERN = /^[A-Za-z0-9-]{8,64}$/;
const TX_OPTIONS = { maxWait: 5_000, timeout: 15_000 };

export interface Outcome {
  status: number;
  body: unknown;
}

function requestFingerprint(req: Request): string {
  return createHash("sha256").update(`${req.method} ${req.path} ${JSON.stringify(req.body ?? null)}`).digest("hex");
}

function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: string }).code === "P2002";
}

function replay(existing: { status: number | null; responseBody: unknown; requestHash: string }, requestHash: string): Outcome {
  if (existing.requestHash !== requestHash) {
    throw errors.conflict("This Idempotency-Key was already used for a different request. Start a new submission.");
  }
  if (existing.status === null) {
    throw errors.conflict("This request is still being processed. Wait a moment and check the stock levels before trying again.");
  }
  return { status: existing.status, body: existing.responseBody };
}

export async function runIdempotent(req: Request, orgId: string, userId: string, work: (tx: Tx) => Promise<Outcome>): Promise<Outcome> {
  const key = req.header("Idempotency-Key");
  if (key === undefined) {
    return prisma.$transaction(work, TX_OPTIONS);
  }
  if (!KEY_PATTERN.test(key)) {
    throw errors.badRequest("Idempotency-Key must be 8 to 64 letters, digits or dashes.");
  }

  const requestHash = requestFingerprint(req);
  const where = { organizationId_userId_key: { organizationId: orgId, userId, key } };
  const existing = await prisma.idempotencyKey.findUnique({ where });
  if (existing) return replay(existing, requestHash);

  try {
    // The key row, the movement and the stored result are written together, so a failed attempt leaves no key behind.
    return await prisma.$transaction(async (tx) => {
      await tx.idempotencyKey.create({ data: { organizationId: orgId, userId, key, requestHash } });
      const outcome = await work(tx);
      await tx.idempotencyKey.update({
        where,
        data: { status: outcome.status, responseBody: outcome.body as Prisma.InputJsonValue, completedAt: new Date() },
      });
      return outcome;
    }, TX_OPTIONS);
  } catch (err) {
    // Two identical submissions arrived at the same moment: the second one sees the first one's key.
    if (isUniqueViolation(err)) {
      const winner = await prisma.idempotencyKey.findUnique({ where });
      if (winner) return replay(winner, requestHash);
    }
    throw err;
  }
}

// Keys only matter for retries that happen within minutes, so older ones can be removed.
export async function pruneIdempotencyKeys(olderThan: Date): Promise<number> {
  const result = await prisma.idempotencyKey.deleteMany({ where: { createdAt: { lt: olderThan } } });
  return result.count;
}
