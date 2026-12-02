import type { Prisma } from "./generated/prisma/client.js";
import { prisma, type Tx } from "./db.js";

export interface AuditInput {
  organizationId: string;
  actorId: string | null;
  action: string; // e.g. "product.created"
  targetType: string; // e.g. "product"
  targetId?: string | null;
  summary: string; // short human-readable sentence; never contains secrets or passwords
  metadata?: Record<string, string | number | boolean | null>;
}

// Writes an audit event. Pass a transaction client so the audit record commits with the change.
export async function recordAudit(input: AuditInput, client: Tx | typeof prisma = prisma): Promise<void> {
  await client.auditEvent.create({
    data: {
      organizationId: input.organizationId,
      actorId: input.actorId,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId ?? null,
      summary: input.summary,
      metadata: (input.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
    },
  });
}
