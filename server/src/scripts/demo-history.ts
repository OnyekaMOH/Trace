// Copies stock history from one organization into a new organization owned by a chosen account.
// The copy is rebuilt through the same ledger functions the app uses, so balances are checked as it is replayed.
// Only products, locations, categories and movements are copied. No passwords, emails or staff accounts are copied:
// every copied movement is recorded by the owner account that runs the import.
// The original dates are not kept: the ledger records the time of the copy.
import type { Tx } from "../db.js";
import { prisma } from "../db.js";
import { adjustStock, issueStock, receiveStock, recordOpeningBalance, transferStock } from "../services/ledger.js";

export interface HistoryExport {
  sourceName: string;
  categories: string[];
  locations: Array<{ name: string; code: string; active: boolean }>;
  products: Array<{
    sku: string;
    name: string;
    unitOfMeasure: string;
    barcode: string | null;
    description: string | null;
    reorderThreshold: number;
    status: "ACTIVE" | "ARCHIVED";
    category: string | null;
  }>;
  movements: Array<{
    type: "OPENING_BALANCE" | "RECEIPT" | "ISSUE" | "ADJUSTMENT" | "TRANSFER_OUT" | "TRANSFER_IN" | "CORRECTION";
    createdAt: string;
    sku: string;
    locationCode: string;
    quantityDelta: number;
    reason: string | null;
    reference: string | null;
    transferId: string | null;
  }>;
}

// Replay order for movements that happen at the same moment: openings first, transfer legs last.
const ORDER: Record<string, number> = {
  OPENING_BALANCE: 0,
  RECEIPT: 1,
  ISSUE: 2,
  ADJUSTMENT: 3,
  CORRECTION: 4,
  TRANSFER_OUT: 5,
  TRANSFER_IN: 6,
};

// Reads the history of one organization from the database this process is connected to.
export async function exportHistory(orgName: string): Promise<HistoryExport> {
  const org = await prisma.organization.findFirstOrThrow({ where: { name: orgName } });
  const [categories, locations, products, movements] = await Promise.all([
    prisma.category.findMany({ where: { organizationId: org.id }, orderBy: { name: "asc" } }),
    prisma.location.findMany({ where: { organizationId: org.id }, orderBy: { code: "asc" } }),
    prisma.product.findMany({ where: { organizationId: org.id }, include: { category: true }, orderBy: { sku: "asc" } }),
    prisma.stockMovement.findMany({
      where: { organizationId: org.id },
      include: { product: true, location: true },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
  ]);
  return {
    sourceName: org.name,
    categories: categories.map((c) => c.name),
    locations: locations.map((l) => ({ name: l.name, code: l.code, active: l.active })),
    products: products.map((p) => ({
      sku: p.sku,
      name: p.name,
      unitOfMeasure: p.unitOfMeasure,
      barcode: p.barcode,
      description: p.description,
      reorderThreshold: p.reorderThreshold,
      status: p.status,
      category: p.category?.name ?? null,
    })),
    // Movements made by the automated browser tests are left out, so the copy shows only the demo's own history.
    movements: movements.filter((m) => !m.reference?.startsWith("E2E-REF-")).map((m) => ({
      type: m.type,
      createdAt: m.createdAt.toISOString(),
      sku: m.product.sku,
      locationCode: m.location.code,
      quantityDelta: m.quantityDelta,
      reason: m.reason,
      reference: m.reference,
      transferId: m.transferId,
    })),
  };
}

// Creates the copy in one transaction for the owner whose account id is given. Refuses if the name is taken.
export async function importHistory(data: HistoryExport, ownerId: string, newName: string): Promise<{ movements: number }> {
  return prisma.$transaction(
    async (tx: Tx) => {
      const taken = await tx.organization.findFirst({ where: { name: newName } });
      if (taken) throw new Error(`An organization named "${newName}" already exists. Choose another name.`);

      const org = await tx.organization.create({ data: { name: newName } });
      await tx.membership.create({ data: { organizationId: org.id, userId: ownerId, role: "OWNER" } });
      const ctx = { organizationId: org.id, actorId: ownerId, tx };

      const categoryIds = new Map<string, string>();
      for (const name of data.categories) {
        categoryIds.set(name, (await tx.category.create({ data: { organizationId: org.id, name } })).id);
      }
      const locationIds = new Map<string, string>();
      for (const l of data.locations) {
        const row = await tx.location.create({ data: { organizationId: org.id, name: l.name, code: l.code, active: l.active } });
        locationIds.set(l.code, row.id);
      }
      const productIds = new Map<string, string>();
      for (const p of data.products) {
        const row = await tx.product.create({
          data: {
            organizationId: org.id,
            sku: p.sku,
            name: p.name,
            unitOfMeasure: p.unitOfMeasure,
            barcode: p.barcode,
            description: p.description,
            reorderThreshold: p.reorderThreshold,
            status: p.status,
            categoryId: p.category ? categoryIds.get(p.category) : null,
          },
        });
        productIds.set(p.sku, row.id);
      }

      const location = (code: string): string => {
        const id = locationIds.get(code);
        if (!id) throw new Error(`Unknown location ${code} in the export.`);
        return id;
      };
      const product = (sku: string): string => {
        const id = productIds.get(sku);
        if (!id) throw new Error(`Unknown product ${sku} in the export.`);
        return id;
      };

      // Transfer legs are copied once, from the OUT leg, which names the destination through its IN leg.
      const inLegByTransfer = new Map<string, HistoryExport["movements"][number]>();
      for (const m of data.movements) {
        if (m.type === "TRANSFER_IN" && m.transferId) inLegByTransfer.set(m.transferId, m);
      }

      const ordered = [...data.movements]
        .filter((m) => m.type !== "TRANSFER_IN")
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || (ORDER[a.type] ?? 9) - (ORDER[b.type] ?? 9));

      let count = 0;
      for (const m of ordered) {
        const productId = product(m.sku);
        const locationId = location(m.locationCode);
        if (m.type === "OPENING_BALANCE") {
          await recordOpeningBalance(ctx, { productId, locationId, quantity: m.quantityDelta, reason: m.reason ?? "Opening balance" });
        } else if (m.type === "RECEIPT") {
          await receiveStock(ctx, { productId, locationId, quantity: m.quantityDelta, reference: m.reference, reason: m.reason });
        } else if (m.type === "ISSUE") {
          await issueStock(ctx, { productId, locationId, quantity: -m.quantityDelta, reference: m.reference, reason: m.reason });
        } else if (m.type === "ADJUSTMENT") {
          await adjustStock(ctx, { productId, locationId, quantityDelta: m.quantityDelta, reference: m.reference, reason: m.reason ?? "Copied adjustment" });
        } else if (m.type === "CORRECTION") {
          await adjustStock(ctx, { productId, locationId, quantityDelta: m.quantityDelta, reference: m.reference, reason: `Correction: ${m.reason ?? "copied"}` });
        } else {
          const inLeg = m.transferId ? inLegByTransfer.get(m.transferId) : undefined;
          if (!inLeg) throw new Error(`Transfer ${m.transferId ?? "(no id)"} has no matching receiving leg in the export.`);
          await transferStock(ctx, {
            productId,
            fromLocationId: locationId,
            toLocationId: location(inLeg.locationCode),
            quantity: -m.quantityDelta,
            reference: m.reference,
            reason: m.reason,
          });
        }
        count += 1;
      }
      return { movements: count };
    },
    { maxWait: 10_000, timeout: 300_000 },
  );
}
