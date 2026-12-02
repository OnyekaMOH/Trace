import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { addMember, app, createProduct, registerOwner, resetDatabase, type TestSession } from "../helpers.js";

// Locks in the agreed role decisions. If one of these changes, change the decision on purpose and update this test.

type Org = TestSession & { orgId: string };

let owner: Org;
let manager: Org;
let staff: Org;

beforeEach(async () => {
  await resetDatabase();
  owner = await registerOwner("roles.owner@example.com", "Role Decisions Org");
  manager = await addMember(owner, "INVENTORY_MANAGER", "roles.manager@example.com");
  staff = await addMember(owner, "STAFF", "roles.staff@example.com");
});

describe("movement history download", () => {
  it("staff cannot download the movement history as CSV", async () => {
    const res = await request(app).get(`/api/orgs/${staff.orgId}/reports/movements.csv`).set("Cookie", staff.cookie);
    expect(res.status).toBe(403);
  });

  it("inventory managers and owners can download it", async () => {
    const asManager = await request(app).get(`/api/orgs/${manager.orgId}/reports/movements.csv`).set("Cookie", manager.cookie);
    const asOwner = await request(app).get(`/api/orgs/${owner.orgId}/reports/movements.csv`).set("Cookie", owner.cookie);
    expect(asManager.status).toBe(200);
    expect(asOwner.status).toBe(200);
  });

  it("staff can still download the stock levels CSV, which has no names of who recorded what", async () => {
    const res = await request(app).get(`/api/orgs/${staff.orgId}/reports/stock-levels.csv`).set("Cookie", staff.cookie);
    expect(res.status).toBe(200);
  });
});

describe("audit log", () => {
  it("inventory managers cannot see the audit log", async () => {
    const res = await request(app).get(`/api/orgs/${manager.orgId}/audit`).set("Cookie", manager.cookie);
    expect(res.status).toBe(403);
  });
});

describe("team members", () => {
  it("inventory managers cannot add team members, including staff", async () => {
    const res = await request(app)
      .post(`/api/orgs/${manager.orgId}/members`)
      .set("Cookie", manager.cookie)
      .send({ name: "New Person", email: "new.person@example.com", role: "STAFF", temporaryPassword: "temporary-pass-1" });
    expect(res.status).toBe(403);
  });
});

describe("products", () => {
  it("staff cannot create products", async () => {
    const res = await request(app)
      .post(`/api/orgs/${staff.orgId}/products`)
      .set("Cookie", staff.cookie)
      .send({ sku: "STAFF-NO-1", name: "Should not be created", unitOfMeasure: "each", reorderThreshold: 0 });
    expect(res.status).toBe(403);
  });

  it("inventory managers can create products", async () => {
    const id = await createProduct(manager, "MGR-OK-1");
    expect(id).toBeTruthy();
  });
});
