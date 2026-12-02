import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app, createLocation, createProduct, level, registerOwner, resetDatabase, type TestSession } from "../helpers.js";
import { prisma } from "../../src/db.js";

type Org = TestSession & { orgId: string };

let owner: Org;
let productId: string;
let mainId: string;
let shopId: string;

const ops = (org: Org) => `/api/orgs/${org.orgId}/operations`;

beforeEach(async () => {
  await resetDatabase();
  owner = await registerOwner("ledger.owner@example.com", "Ledger Test Org");
  productId = await createProduct(owner, "LED-1", { reorderThreshold: 5 });
  mainId = await createLocation(owner, "MAIN");
  shopId = await createLocation(owner, "SHOP");
});

// Ensures the ledger total always equals the sum of movements, for every product and location.
async function assertLedgerMatchesBalances(): Promise<void> {
  const balances = await prisma.stockLevel.findMany({ where: { organizationId: owner.orgId } });
  for (const b of balances) {
    const agg = await prisma.stockMovement.aggregate({
      where: { organizationId: owner.orgId, productId: b.productId, locationId: b.locationId },
      _sum: { quantityDelta: true },
    });
    expect(agg._sum.quantityDelta ?? 0).toBe(b.quantity);
  }
}

describe("balances from the ledger", () => {
  it("opening stock, receipts and issues add up correctly", async () => {
    await request(app).post(`${ops(owner)}/opening-balance`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 10 });
    await request(app).post(`${ops(owner)}/receive`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 4, reference: "PO-1" });
    const issue = await request(app).post(`${ops(owner)}/issue`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 3 });
    expect(issue.status).toBe(201);
    expect(issue.body.movement.balanceAfter).toBe(11);
    expect(await level(owner, productId, mainId)).toBe(11);
    await assertLedgerMatchesBalances();
  });

  it("refuses to issue more stock than is available and leaves the balance unchanged", async () => {
    await request(app).post(`${ops(owner)}/opening-balance`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 2 });
    const res = await request(app).post(`${ops(owner)}/issue`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 3 });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INSUFFICIENT_STOCK");
    expect(res.body.error.details).toEqual({ available: 2, requested: 3 });
    expect(await level(owner, productId, mainId)).toBe(2);
    await assertLedgerMatchesBalances();
  });

  it("refuses to issue from a location where the product was never stocked", async () => {
    const res = await request(app).post(`${ops(owner)}/issue`).set("Cookie", owner.cookie).send({ productId, locationId: shopId, quantity: 1 });
    expect(res.status).toBe(409);
    expect(await prisma.stockMovement.count({ where: { organizationId: owner.orgId } })).toBe(0);
  });

  it("concurrent issues cannot oversell: exactly the available quantity succeeds", async () => {
    await request(app).post(`${ops(owner)}/opening-balance`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 5 });
    const attempts = await Promise.all(
      Array.from({ length: 12 }, () =>
        request(app).post(`${ops(owner)}/issue`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 1 }),
      ),
    );
    const succeeded = attempts.filter((r) => r.status === 201).length;
    const rejected = attempts.filter((r) => r.status === 409).length;
    expect(succeeded).toBe(5);
    expect(rejected).toBe(7);
    expect(await level(owner, productId, mainId)).toBe(0);
    expect(await prisma.stockLevel.count({ where: { organizationId: owner.orgId, quantity: { lt: 0 } } })).toBe(0);
    await assertLedgerMatchesBalances();
  });

  it("concurrent receipts and issues keep the balance consistent with the ledger", async () => {
    await request(app).post(`${ops(owner)}/opening-balance`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 10 });
    const jobs = [
      ...Array.from({ length: 6 }, () => request(app).post(`${ops(owner)}/receive`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 2 })),
      ...Array.from({ length: 6 }, () => request(app).post(`${ops(owner)}/issue`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 3 })),
    ];
    const results = await Promise.all(jobs);
    expect(results.every((r) => r.status === 201 || r.status === 409)).toBe(true);
    const finalQty = await level(owner, productId, mainId);
    expect(finalQty).toBeGreaterThanOrEqual(0);
    await assertLedgerMatchesBalances();
  });

  it("two simultaneous opening balances: only one is recorded", async () => {
    const results = await Promise.all([
      request(app).post(`${ops(owner)}/opening-balance`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 7 }),
      request(app).post(`${ops(owner)}/opening-balance`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 7 }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await level(owner, productId, mainId)).toBe(7);
  });
});

describe("validation of stock operations", () => {
  it("rejects zero and fractional quantities", async () => {
    for (const quantity of [0, -1, 1.5]) {
      const res = await request(app).post(`${ops(owner)}/receive`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity });
      expect(res.status).toBe(400);
    }
  });

  it("an adjustment requires a reason and a non-zero change", async () => {
    await request(app).post(`${ops(owner)}/opening-balance`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 4 });
    const noReason = await request(app).post(`${ops(owner)}/adjust`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantityDelta: -1, reason: "" });
    const zero = await request(app).post(`${ops(owner)}/adjust`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantityDelta: 0, reason: "Nothing changed" });
    expect(noReason.status).toBe(400);
    expect(zero.status).toBe(400);
    expect(await level(owner, productId, mainId)).toBe(4);
  });

  it("an adjustment cannot make stock negative", async () => {
    await request(app).post(`${ops(owner)}/opening-balance`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 1 });
    const res = await request(app).post(`${ops(owner)}/adjust`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantityDelta: -2, reason: "Count went lower" });
    expect(res.status).toBe(409);
  });

  it("rejects a quantity that is missing or a non-number", async () => {
    const res = await request(app).post(`${ops(owner)}/receive`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: "ten" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects products and locations that do not exist", async () => {
    const res = await request(app)
      .post(`${ops(owner)}/receive`)
      .set("Cookie", owner.cookie)
      .send({ productId: "00000000-0000-4000-8000-000000000000", locationId: mainId, quantity: 1 });
    expect(res.status).toBe(404);
  });
});

describe("transfers", () => {
  it("moves stock between locations without changing the total", async () => {
    await request(app).post(`${ops(owner)}/opening-balance`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 9 });
    const res = await request(app)
      .post(`${ops(owner)}/transfer`)
      .set("Cookie", owner.cookie)
      .send({ productId, fromLocationId: mainId, toLocationId: shopId, quantity: 4, reference: "TRF-1" });
    expect(res.status).toBe(201);
    expect(res.body.movements.map((m: { type: string }) => m.type)).toEqual(["TRANSFER_OUT", "TRANSFER_IN"]);
    expect(await level(owner, productId, mainId)).toBe(5);
    expect(await level(owner, productId, shopId)).toBe(4);
    expect(await level(owner, productId, mainId) + (await level(owner, productId, shopId))).toBe(9);
    await assertLedgerMatchesBalances();
  });

  it("cannot transfer more than is at the source, and cannot transfer to the same place", async () => {
    await request(app).post(`${ops(owner)}/opening-balance`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 2 });
    const tooMuch = await request(app)
      .post(`${ops(owner)}/transfer`)
      .set("Cookie", owner.cookie)
      .send({ productId, fromLocationId: mainId, toLocationId: shopId, quantity: 3 });
    const same = await request(app)
      .post(`${ops(owner)}/transfer`)
      .set("Cookie", owner.cookie)
      .send({ productId, fromLocationId: mainId, toLocationId: mainId, quantity: 1 });
    expect(tooMuch.status).toBe(409);
    expect(same.status).toBe(400);
    expect(await level(owner, productId, mainId)).toBe(2);
    expect(await level(owner, productId, shopId)).toBe(0);
  });
});

describe("corrections keep history intact", () => {
  it("corrects a movement with a new compensating movement that points at the original", async () => {
    await request(app).post(`${ops(owner)}/opening-balance`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 10 });
    const issue = await request(app).post(`${ops(owner)}/issue`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 4 });
    const originalId = issue.body.movement.id as string;

    const fix = await request(app)
      .post(`/api/orgs/${owner.orgId}/movements/${originalId}/correct`)
      .set("Cookie", owner.cookie)
      .send({ reason: "Issued to the wrong order" });
    expect(fix.status).toBe(201);
    expect(fix.body.movement.type).toBe("CORRECTION");
    expect(fix.body.movement.quantityDelta).toBe(4);
    expect(fix.body.movement.reversesMovementId).toBe(originalId);
    expect(await level(owner, productId, mainId)).toBe(10);

    // The original row is unchanged.
    const original = await prisma.stockMovement.findUniqueOrThrow({ where: { id: originalId } });
    expect(original.quantityDelta).toBe(-4);
    await assertLedgerMatchesBalances();
  });

  it("a movement can be corrected only once, and a correction cannot be corrected", async () => {
    await request(app).post(`${ops(owner)}/opening-balance`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 10 });
    const issue = await request(app).post(`${ops(owner)}/issue`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 4 });
    const first = await request(app).post(`/api/orgs/${owner.orgId}/movements/${issue.body.movement.id}/correct`).set("Cookie", owner.cookie).send({ reason: "First fix" });
    const second = await request(app).post(`/api/orgs/${owner.orgId}/movements/${issue.body.movement.id}/correct`).set("Cookie", owner.cookie).send({ reason: "Second fix" });
    expect(first.status).toBe(201);
    expect(second.status).toBe(409);
    const correctionOfCorrection = await request(app).post(`/api/orgs/${owner.orgId}/movements/${first.body.movement.id}/correct`).set("Cookie", owner.cookie).send({ reason: "Nope" });
    expect(correctionOfCorrection.status).toBe(409);
    expect(await level(owner, productId, mainId)).toBe(10);
  });

  it("the database refuses to update or delete ledger rows", async () => {
    await request(app).post(`${ops(owner)}/opening-balance`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 3 });
    const row = await prisma.stockMovement.findFirstOrThrow({ where: { organizationId: owner.orgId } });
    await expect(prisma.stockMovement.update({ where: { id: row.id }, data: { quantityDelta: 999 } })).rejects.toThrow(/append-only/i);
    await expect(prisma.stockMovement.delete({ where: { id: row.id } })).rejects.toThrow(/append-only/i);
    const still = await prisma.stockMovement.findUniqueOrThrow({ where: { id: row.id } });
    expect(still.quantityDelta).toBe(3);
  });

  it("the database refuses to delete audit events", async () => {
    await request(app).patch(`/api/orgs/${owner.orgId}`).set("Cookie", owner.cookie).send({ name: "Renamed org" });
    const event = await prisma.auditEvent.findFirstOrThrow({ where: { organizationId: owner.orgId } });
    await expect(prisma.auditEvent.delete({ where: { id: event.id } })).rejects.toThrow(/append-only/i);
  });
});

describe("movement history", () => {
  it("records who did it and when, and filters by product and type", async () => {
    await request(app).post(`${ops(owner)}/opening-balance`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 6, reason: "Go-live count" });
    await request(app).post(`${ops(owner)}/issue`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 1, reference: "ORD-9" });
    const all = await request(app).get(`/api/orgs/${owner.orgId}/movements`).set("Cookie", owner.cookie);
    expect(all.body.pagination.total).toBe(2);
    expect(all.body.movements[0].recordedByName).toBe("Test Owner");
    expect(all.body.movements[0].createdAt).toBeTruthy();

    const issues = await request(app).get(`/api/orgs/${owner.orgId}/movements`).query({ type: "ISSUE" }).set("Cookie", owner.cookie);
    expect(issues.body.movements).toHaveLength(1);
    expect(issues.body.movements[0].reference).toBe("ORD-9");

    const byRef = await request(app).get(`/api/orgs/${owner.orgId}/movements`).query({ q: "ORD-9" }).set("Cookie", owner.cookie);
    expect(byRef.body.movements).toHaveLength(1);
  });

  it("low-stock report lists products under their reorder threshold using stored data", async () => {
    await request(app).post(`${ops(owner)}/opening-balance`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 3 });
    const report = await request(app).get(`/api/orgs/${owner.orgId}/reports/low-stock`).set("Cookie", owner.cookie);
    expect(report.status).toBe(200);
    expect(report.body.rows.map((r: { sku: string }) => r.sku)).toEqual(["LED-1"]);

    await request(app).post(`${ops(owner)}/receive`).set("Cookie", owner.cookie).send({ productId, locationId: mainId, quantity: 10 });
    const after = await request(app).get(`/api/orgs/${owner.orgId}/reports/low-stock`).set("Cookie", owner.cookie);
    expect(after.body.rows).toHaveLength(0);
  });
});
