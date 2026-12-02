// Removes stored retry keys older than 7 days. Safe to run any time; schedule it daily on the server.
// Run:  pnpm db:prune-keys
import { prisma } from "../db.js";
import { pruneIdempotencyKeys } from "../http/idempotency.js";

const RETENTION_DAYS = 7;

async function main(): Promise<void> {
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
  const removed = await pruneIdempotencyKeys(cutoff);
  console.log(`Removed ${removed} retry key(s) older than ${RETENTION_DAYS} days.`);
}

main()
  .catch((err: unknown) => {
    console.error("Pruning failed:", err instanceof Error ? err.message : "unknown error");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
