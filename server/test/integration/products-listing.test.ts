import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { app, createLocation, createProduct, registerOwner, resetDatabase, type TestSession } from "../helpers.js";

type Org = TestSession & { orgId: string };

// Regression tests for the product list: it is paged in the database, and the low-stock filter
// is applied to computed balances.

let owner: Org;
const list = (query: Record<string, string | number>) =>
  request(app).get(`/api/orgs/${owner.orgId}/products`).query(query).set("Cookie", owner.cookie);

beforeAll(async () => {
  await resetDatabase();
});

beforeEach(async () => {
  await resetDatabase();
  owner = await registerOwner("listing.owner@example.com", "Listing Test Org");
});

describe("product list paging", () => {
  it("returns one page at a time with correct totals and page counts", async () => {
    for (let i = 1; i <= 25; i++) {
      await createProduct(owner, `PAGE-${String(i).padStart(2, "0")}`, { name: `Item ${String(i).padStart(2, "0")}` });
    }
    const first = await list({ pageSize: 10, page: 1 });
    expect(first.status).toBe(200);
    expect(first.body.products).toHaveLength(10);
    expect(first.body.pagination).toEqual({ page: 1, pageSize: 10, total: 25, totalPages: 3 });
    expect(first.body.products[0].name).toBe("Item 01");

    const last = await list({ pageSize: 10, page: 3 });
    expect(last.body.products).toHaveLength(5);
    expect(last.body.products[0].name).toBe("Item 21");

    const beyond = await list({ pageSize: 10, page: 4 });
    expect(beyond.body.products).toHaveLength(0);
    expect(beyond.body.pagination.total).toBe(25);
  });

  it("pages without overlap or gaps", async () => {
    for (let i = 1; i <= 12; i++) await createProduct(owner, `GAP-${i}`, { name: `Gap ${String(i).padStart(2, "0")}` });
    const seen = new Set<string>();
    for (let page = 1; page <= 3; page++) {
      const res = await list({ pageSize: 5, page });
      for (const p of res.body.products as Array<{ id: string }>) {
        expect(seen.has(p.id)).toBe(false);
        seen.add(p.id);
      }
    }
    expect(seen.size).toBe(12);
  });

  it("returns computed on-hand quantities for the rows on the page", async () => {
    const locationId = await createLocation(owner, "LST");
    const productId = await createProduct(owner, "ONHAND-1", { name: "Counted item" });
    await request(app)
      .post(`/api/orgs/${owner.orgId}/operations/opening-balance`)
      .set("Cookie", owner.cookie)
      .send({ productId, locationId, quantity: 7 });
    const res = await list({ pageSize: 25, page: 1 });
    const row = res.body.products.find((p: { id: string }) => p.id === productId);
    expect(row.onHand).toBe(7);
  });

  it("searches by name and rejects a page size above the limit", async () => {
    await createProduct(owner, "SRCH-A", { name: "Stapler standard" });
    await createProduct(owner, "SRCH-B", { name: "Copier paper" });
    const res = await list({ q: "stapler", status: "ALL" });
    expect(res.body.products.map((p: { name: string }) => p.name)).toEqual(["Stapler standard"]);

    const tooBig = await list({ pageSize: 500 });
    expect(tooBig.status).toBe(400);
  });
});

describe("low-stock filter", () => {
  it("returns only products below their threshold, with correct totals", async () => {
    const locationId = await createLocation(owner, "LOW");
    const low = await createProduct(owner, "LOW-1", { name: "Low item", reorderThreshold: 10 });
    const fine = await createProduct(owner, "LOW-2", { name: "Fine item", reorderThreshold: 10 });
    await createProduct(owner, "LOW-3", { name: "Untracked item", reorderThreshold: 0 });
    await request(app).post(`/api/orgs/${owner.orgId}/operations/opening-balance`).set("Cookie", owner.cookie).send({ productId: low, locationId, quantity: 4 });
    await request(app).post(`/api/orgs/${owner.orgId}/operations/opening-balance`).set("Cookie", owner.cookie).send({ productId: fine, locationId, quantity: 50 });

    const res = await list({ lowStock: "true", pageSize: 25, page: 1 });
    expect(res.status).toBe(200);
    expect(res.body.products.map((p: { name: string }) => p.name)).toEqual(["Low item"]);
    expect(res.body.pagination.total).toBe(1);
  });
});
