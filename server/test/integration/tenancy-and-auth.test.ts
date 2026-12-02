import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app, addMember, createLocation, createProduct, PASSWORD, registerOwner, resetDatabase, type TestSession } from "../helpers.js";
import { prisma } from "../../src/db.js";

type Org = TestSession & { orgId: string };

let orgA: Org;
let orgB: Org;
let productB: string;
let locationB: string;
let categoryB: string;
let movementB: string;
let membershipB: string;

beforeAll(async () => {
  await resetDatabase();
});

beforeEach(async () => {
  await resetDatabase();
  orgA = await registerOwner("owner.a@example.com", "Organization A");
  orgB = await registerOwner("owner.b@example.com", "Organization B");

  // Organization B has private data that A must never see or touch.
  productB = await createProduct(orgB, "B-SECRET-1");
  locationB = await createLocation(orgB, "B-MAIN");
  const cat = await request(app).post(`/api/orgs/${orgB.orgId}/categories`).set("Cookie", orgB.cookie).send({ name: "B only" });
  categoryB = cat.body.category.id;
  const open = await request(app)
    .post(`/api/orgs/${orgB.orgId}/operations/opening-balance`)
    .set("Cookie", orgB.cookie)
    .send({ productId: productB, locationId: locationB, quantity: 50 });
  movementB = open.body.movement.id;
  membershipB = (await prisma.membership.findFirstOrThrow({ where: { organizationId: orgB.orgId } })).id;
});

describe("authentication", () => {
  it("rejects requests without a session", async () => {
    const res = await request(app).get(`/api/orgs/${orgA.orgId}/products`);
    expect(res.status).toBe(401);
  });

  it("rejects a forged session cookie", async () => {
    const res = await request(app).get(`/api/orgs/${orgA.orgId}/products`).set("Cookie", "ts_session=forged-value-123");
    expect(res.status).toBe(401);
  });

  it("returns the same message for unknown email and wrong password", async () => {
    const unknown = await request(app).post("/api/auth/login").send({ email: "nobody@example.com", password: PASSWORD });
    const wrong = await request(app).post("/api/auth/login").send({ email: orgA.email, password: "wrong-password-here" });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.error.message).toBe(wrong.body.error.message);
  });

  it("stores only a hash of the session token and expires sessions", async () => {
    const token = orgA.cookie.split("=")[1]!;
    const stored = await prisma.session.findFirstOrThrow({ where: { userId: orgA.userId } });
    expect(stored.tokenHash).not.toBe(token);
    expect(stored.tokenHash).toHaveLength(64);

    await prisma.session.update({ where: { id: stored.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await request(app).get("/api/auth/me").set("Cookie", orgA.cookie);
    expect(res.status).toBe(401);
  });

  it("logout invalidates the session", async () => {
    const out = await request(app).post("/api/auth/logout").set("Cookie", orgA.cookie);
    expect(out.status).toBe(204);
    const res = await request(app).get("/api/auth/me").set("Cookie", orgA.cookie);
    expect(res.status).toBe(401);
  });

  it("sets HttpOnly and SameSite cookies", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: orgA.email, password: PASSWORD });
    const cookie = [res.headers["set-cookie"]].flat().find((c) => (c ?? "").startsWith("ts_session=")) ?? "";
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  it("does not return password hashes", async () => {
    const res = await request(app).get("/api/auth/me").set("Cookie", orgA.cookie);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|scrypt\$/);
  });
});

describe("tenant isolation (Organization A must not reach Organization B)", () => {
  it("cannot list or read another organization's products", async () => {
    const list = await request(app).get(`/api/orgs/${orgB.orgId}/products`).set("Cookie", orgA.cookie);
    expect(list.status).toBe(404);

    const detail = await request(app).get(`/api/orgs/${orgA.orgId}/products/${productB}`).set("Cookie", orgA.cookie);
    expect(detail.status).toBe(404);
    expect(JSON.stringify(detail.body)).not.toContain("B-SECRET-1");
  });

  it("cannot update or archive another organization's product", async () => {
    const res = await request(app)
      .patch(`/api/orgs/${orgB.orgId}/products/${productB}`)
      .set("Cookie", orgA.cookie)
      .send({ name: "Hijacked", status: "ARCHIVED" });
    expect(res.status).toBe(404);
    const row = await prisma.product.findUniqueOrThrow({ where: { id: productB } });
    expect(row.name).toBe("Product B-SECRET-1");
    expect(row.status).toBe("ACTIVE");
  });

  it("cannot create a product inside another organization", async () => {
    const res = await request(app)
      .post(`/api/orgs/${orgB.orgId}/products`)
      .set("Cookie", orgA.cookie)
      .send({ sku: "INJECT-1", name: "Injected", unitOfMeasure: "each", reorderThreshold: 0 });
    expect(res.status).toBe(404);
    expect(await prisma.product.count({ where: { sku: "INJECT-1" } })).toBe(0);
  });

  it("cannot move stock using another organization's product or location ids", async () => {
    const locationA = await createLocation(orgA, "A-MAIN");
    const productA = await createProduct(orgA, "A-ITEM-1");
    // Organization A's own path, but with Organization B's ids in the body.
    const res = await request(app)
      .post(`/api/orgs/${orgA.orgId}/operations/receive`)
      .set("Cookie", orgA.cookie)
      .send({ productId: productB, locationId: locationA, quantity: 5 });
    expect(res.status).toBe(404);

    const res2 = await request(app)
      .post(`/api/orgs/${orgA.orgId}/operations/receive`)
      .set("Cookie", orgA.cookie)
      .send({ productId: productA, locationId: locationB, quantity: 5 });
    expect(res2.status).toBe(404);

    expect(await prisma.stockMovement.count({ where: { organizationId: orgB.orgId, recordedById: orgA.userId } })).toBe(0);
  });

  it("cannot correct another organization's movement", async () => {
    const res = await request(app)
      .post(`/api/orgs/${orgA.orgId}/movements/${movementB}/correct`)
      .set("Cookie", orgA.cookie)
      .send({ reason: "Attempt across tenants" });
    expect(res.status).toBe(404);
  });

  it("cannot read another organization's movement history or dashboard", async () => {
    const movements = await request(app).get(`/api/orgs/${orgB.orgId}/movements`).set("Cookie", orgA.cookie);
    const dashboard = await request(app).get(`/api/orgs/${orgB.orgId}/dashboard`).set("Cookie", orgA.cookie);
    const csv = await request(app).get(`/api/orgs/${orgB.orgId}/reports/movements.csv`).set("Cookie", orgA.cookie);
    expect(movements.status).toBe(404);
    expect(dashboard.status).toBe(404);
    expect(csv.status).toBe(404);
  });

  it("cannot manage or see another organization's members or audit log", async () => {
    const members = await request(app).get(`/api/orgs/${orgB.orgId}/members`).set("Cookie", orgA.cookie);
    const audit = await request(app).get(`/api/orgs/${orgB.orgId}/audit`).set("Cookie", orgA.cookie);
    const remove = await request(app).delete(`/api/orgs/${orgB.orgId}/members/${membershipB}`).set("Cookie", orgA.cookie);
    expect(members.status).toBe(404);
    expect(audit.status).toBe(404);
    expect(remove.status).toBe(404);
    expect(await prisma.membership.count({ where: { id: membershipB } })).toBe(1);
  });

  it("cannot use another organization's category when creating a product", async () => {
    const res = await request(app)
      .post(`/api/orgs/${orgA.orgId}/products`)
      .set("Cookie", orgA.cookie)
      .send({ sku: "CAT-X", name: "Cross category", unitOfMeasure: "each", reorderThreshold: 0, categoryId: categoryB });
    expect(res.status).toBe(400);
  });

  it("database rejects a stock row that links an organization to another organization's product", async () => {
    const locationA = await createLocation(orgA, "A-DB");
    await expect(
      prisma.$executeRawUnsafe(
        `INSERT INTO "StockLevel" ("id","organizationId","productId","locationId","quantity","updatedAt")
         VALUES (gen_random_uuid(), $1::uuid, $2::uuid, $3::uuid, 1, now())`,
        orgA.orgId,
        productB,
        locationA,
      ),
    ).rejects.toThrow();
  });

  it("a user who belongs to both organizations sees each organization only through its own path", async () => {
    const shared = await addMember(orgA, "STAFF", "shared.person@example.com");
    const sharedInB = await request(app)
      .post(`/api/orgs/${orgB.orgId}/members`)
      .set("Cookie", orgB.cookie)
      .send({ name: "Shared", email: "shared.person@example.com", role: "STAFF", temporaryPassword: PASSWORD });
    expect(sharedInB.status).toBe(201);
    const login = await request(app).post("/api/auth/login").send({ email: shared.email, password: PASSWORD });
    const cookie = [login.headers["set-cookie"]].flat()[0]!.split(";")[0] ?? "";
    const res = await request(app).get(`/api/orgs/${orgB.orgId}/products`).set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(res.body.products.map((p: { sku: string }) => p.sku)).toEqual(["B-SECRET-1"]);
  });
});
