import { beforeEach, describe, expect, it } from "vitest";
import { registerOwner, resetDatabase } from "../helpers.js";
import { prisma } from "../../src/db.js";
import { importHistory, type HistoryExport } from "../../src/scripts/demo-history.js";

// A small history that uses every kind of movement: opening, receipt, issue, transfer, adjustment and correction.
const fixture: HistoryExport = {
  sourceName: "Source",
  categories: ["Stationery"],
  locations: [
    { name: "Main", code: "MAIN", active: true },
    { name: "Shop", code: "SHOP", active: true },
  ],
  products: [
    { sku: "PEN-1", name: "Pen", unitOfMeasure: "box", barcode: null, description: null, reorderThreshold: 2, status: "ACTIVE", category: "Stationery" },
  ],
  movements: [
    { type: "OPENING_BALANCE", createdAt: "2026-01-01T09:00:00.000Z", sku: "PEN-1", locationCode: "MAIN", quantityDelta: 10, reason: "Count", reference: null, transferId: null },
    { type: "RECEIPT", createdAt: "2026-01-02T09:00:00.000Z", sku: "PEN-1", locationCode: "MAIN", quantityDelta: 5, reason: "Delivery", reference: "PO-1", transferId: null },
    { type: "ISSUE", createdAt: "2026-01-03T09:00:00.000Z", sku: "PEN-1", locationCode: "MAIN", quantityDelta: -3, reason: "Sale", reference: "SALE-1", transferId: null },
    { type: "TRANSFER_OUT", createdAt: "2026-01-04T09:00:00.000Z", sku: "PEN-1", locationCode: "MAIN", quantityDelta: -4, reason: "Restock", reference: "TRF-1", transferId: "00000000-0000-4000-8000-000000000001" },
    { type: "TRANSFER_IN", createdAt: "2026-01-04T09:00:00.000Z", sku: "PEN-1", locationCode: "SHOP", quantityDelta: 4, reason: "Restock", reference: "TRF-1", transferId: "00000000-0000-4000-8000-000000000001" },
    { type: "ADJUSTMENT", createdAt: "2026-01-05T09:00:00.000Z", sku: "PEN-1", locationCode: "MAIN", quantityDelta: -1, reason: "Damaged", reference: "COUNT-1", transferId: null },
    { type: "CORRECTION", createdAt: "2026-01-06T09:00:00.000Z", sku: "PEN-1", locationCode: "MAIN", quantityDelta: 1, reason: "Miscount", reference: null, transferId: null },
  ],
};

let owner: { userId: string };

beforeEach(async () => {
  await resetDatabase();
  owner = await registerOwner("copy.owner@example.com", "Owner Account Org");
});

describe("copying a stock history", () => {
  it("rebuilds every balance and records each copied movement under the owner", async () => {
    const result = await importHistory(fixture, owner.userId, "Copied Demo");
    expect(result.movements).toBe(6);

    const org = await prisma.organization.findFirstOrThrow({ where: { name: "Copied Demo" } });
    const main = await prisma.location.findFirstOrThrow({ where: { organizationId: org.id, code: "MAIN" } });
    const shop = await prisma.location.findFirstOrThrow({ where: { organizationId: org.id, code: "SHOP" } });
    const levels = await prisma.stockLevel.findMany({ where: { organizationId: org.id } });
    const atMain = levels.find((l) => l.locationId === main.id)!;
    const atShop = levels.find((l) => l.locationId === shop.id)!;
    expect(atMain.quantity).toBe(8); // 10 + 5 - 3 - 4 - 1 + 1
    expect(atShop.quantity).toBe(4);

    const recorded = await prisma.stockMovement.findMany({ where: { organizationId: org.id } });
    expect(recorded.every((m) => m.recordedById === owner.userId)).toBe(true);
    expect(recorded.some((m) => m.reference === "PO-1")).toBe(true);
  });

  it("refuses a name that is already taken", async () => {
    await importHistory(fixture, owner.userId, "Copied Demo");
    await expect(importHistory(fixture, owner.userId, "Copied Demo")).rejects.toThrow(/already exists/);
  });

  it("writes nothing when the history cannot be copied", async () => {
    const broken: HistoryExport = {
      ...fixture,
      movements: fixture.movements.filter((m) => m.type !== "TRANSFER_IN"),
    };
    await expect(importHistory(broken, owner.userId, "Broken Copy")).rejects.toThrow(/no matching receiving leg/);
    expect(await prisma.organization.count({ where: { name: "Broken Copy" } })).toBe(0);
  });
});
