import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app, createLocation, createProduct, level, registerOwner, resetDatabase, type TestSession } from "../helpers.js";
import { prisma } from "../../src/db.js";

type Org = TestSession & { orgId: string };

let owner: Org;
let productId: string;
let locationId: string;

const receive = (body: Record<string, unknown>, key?: string) => {
  const req = request(app).post(`/api/orgs/${owner.orgId}/operations/receive`).set("Cookie", owner.cookie);
  return key ? req.set("Idempotency-Key", key).send(body) : req.send(body);
};

beforeEach(async () => {
  await resetDatabase();
  owner = await registerOwner("idem.owner@example.com", "Idempotency Org");
  productId = await createProduct(owner, "IDEM-1");
  locationId = await createLocation(owner, "IDM");
  await request(app)
    .post(`/api/orgs/${owner.orgId}/operations/opening-balance`)
    .set("Cookie", owner.cookie)
    .send({ productId, locationId, quantity: 10 });
});

describe("retrying a stock operation", () => {
  it("the same submission sent twice is recorded once and returns the same result", async () => {
    const body = { productId, locationId, quantity: 4, reference: "PO-RETRY-1", reason: "Delivery" };
    const first = await receive(body, "retry-key-0001");
    const second = await receive(body, "retry-key-0001");
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.movement.id).toBe(first.body.movement.id);
    expect(await level(owner, productId, locationId)).toBe(14);
    expect(await prisma.stockMovement.count({ where: { organizationId: owner.orgId, reference: "PO-RETRY-1" } })).toBe(1);
  });

  it("the same key with a different request is refused and records nothing", async () => {
    await receive({ productId, locationId, quantity: 4, reason: "First" }, "mixed-key-0001");
    const other = await receive({ productId, locationId, quantity: 9, reason: "Different" }, "mixed-key-0001");
    expect(other.status).toBe(409);
    expect(await level(owner, productId, locationId)).toBe(14);
  });

  it("two identical submissions at the same moment are recorded once", async () => {
    const body = { productId, locationId, quantity: 3, reference: "PO-RACE-1", reason: "Race" };
    const [a, b] = await Promise.all([receive(body, "race-key-0001"), receive(body, "race-key-0001")]);
    expect([a.status, b.status].every((s) => s === 201 || s === 409)).toBe(true);
    expect(await prisma.stockMovement.count({ where: { organizationId: owner.orgId, reference: "PO-RACE-1" } })).toBe(1);
    expect(await level(owner, productId, locationId)).toBe(13);
  });

  it("a request that fails leaves no key behind, so a corrected retry can run", async () => {
    const failed = await request(app)
      .post(`/api/orgs/${owner.orgId}/operations/issue`)
      .set("Cookie", owner.cookie)
      .set("Idempotency-Key", "fail-key-0001")
      .send({ productId, locationId, quantity: 999 });
    expect(failed.status).toBe(409);
    expect(await prisma.idempotencyKey.count({ where: { key: "fail-key-0001" } })).toBe(0);
  });

  it("without a key, a submission runs every time, as before", async () => {
    const body = { productId, locationId, quantity: 1, reason: "No key" };
    await receive(body);
    await receive(body);
    expect(await level(owner, productId, locationId)).toBe(12);
  });

  it("rejects a malformed key", async () => {
    const res = await receive({ productId, locationId, quantity: 1 }, "x");
    expect(res.status).toBe(400);
  });
});

describe("pruning old retry keys", () => {
  it("removes keys older than the cutoff and keeps recent ones", async () => {
    const { pruneIdempotencyKeys } = await import("../../src/http/idempotency.js");
    await receive({ productId, locationId, quantity: 1, reason: "Prune me" }, "prune-key-0001");
    await receive({ productId, locationId, quantity: 1, reason: "Keep me" }, "keep-key-0002");
    await prisma.idempotencyKey.update({
      where: { organizationId_userId_key: { organizationId: owner.orgId, userId: owner.userId, key: "prune-key-0001" } },
      data: { createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
    });
    const removed = await pruneIdempotencyKeys(new Date(Date.now() - 7 * 24 * 60 * 60 * 1000));
    expect(removed).toBe(1);
    expect(await prisma.idempotencyKey.count({ where: { key: "prune-key-0001" } })).toBe(0);
    expect(await prisma.idempotencyKey.count({ where: { key: "keep-key-0002" } })).toBe(1);
  });
});
