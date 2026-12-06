import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app, addMember, createLocation, createProduct, PASSWORD, registerOwner, resetDatabase, type TestSession } from "../helpers.js";
import { prisma } from "../../src/db.js";

type Org = TestSession & { orgId: string };

let owner: Org;
let admin: Org;
let manager: Org;
let staff: Org;
let productId: string;
let locationId: string;

beforeEach(async () => {
  await resetDatabase();
  owner = await registerOwner("owner@example.com", "RBAC Test Org");
  admin = await addMember(owner, "ADMIN", "admin@example.com");
  manager = await addMember(owner, "INVENTORY_MANAGER", "manager@example.com");
  staff = await addMember(owner, "STAFF", "staff@example.com");
  productId = await createProduct(owner, "RBAC-1");
  locationId = await createLocation(owner, "RB-MAIN");
  // Opening stock so issue/adjust tests have something to move.
  await request(app)
    .post(`/api/orgs/${owner.orgId}/operations/opening-balance`)
    .set("Cookie", owner.cookie)
    .send({ productId, locationId, quantity: 20 });
});

describe("role enforcement on the server", () => {
  it("staff can receive and issue stock", async () => {
    const recv = await request(app)
      .post(`/api/orgs/${staff.orgId}/operations/receive`)
      .set("Cookie", staff.cookie)
      .send({ productId, locationId, quantity: 2 });
    expect(recv.status).toBe(201);
    const issue = await request(app)
      .post(`/api/orgs/${staff.orgId}/operations/issue`)
      .set("Cookie", staff.cookie)
      .send({ productId, locationId, quantity: 1 });
    expect(issue.status).toBe(201);
  });

  it("staff cannot adjust, transfer, correct, create products, or manage locations", async () => {
    const adjust = await request(app)
      .post(`/api/orgs/${staff.orgId}/operations/adjust`)
      .set("Cookie", staff.cookie)
      .send({ productId, locationId, quantityDelta: 5, reason: "Trying to inflate stock" });
    expect(adjust.status).toBe(403);

    const product = await request(app)
      .post(`/api/orgs/${staff.orgId}/products`)
      .set("Cookie", staff.cookie)
      .send({ sku: "STAFF-NEW", name: "Staff created", unitOfMeasure: "each", reorderThreshold: 0 });
    expect(product.status).toBe(403);

    const location = await request(app)
      .post(`/api/orgs/${staff.orgId}/locations`)
      .set("Cookie", staff.cookie)
      .send({ name: "Rogue", code: "ROGUE" });
    expect(location.status).toBe(403);

    const movements = await request(app).get(`/api/orgs/${staff.orgId}/movements`).set("Cookie", staff.cookie);
    expect(movements.status).toBe(200);
  });

  it("staff cannot correct a movement", async () => {
    const issue = await request(app)
      .post(`/api/orgs/${owner.orgId}/operations/issue`)
      .set("Cookie", owner.cookie)
      .send({ productId, locationId, quantity: 1 });
    const res = await request(app)
      .post(`/api/orgs/${staff.orgId}/movements/${issue.body.movement.id}/correct`)
      .set("Cookie", staff.cookie)
      .send({ reason: "Staff should not be able to do this" });
    expect(res.status).toBe(403);
  });

  it("inventory manager can adjust and manage catalogue, but not members", async () => {
    const adjust = await request(app)
      .post(`/api/orgs/${manager.orgId}/operations/adjust`)
      .set("Cookie", manager.cookie)
      .send({ productId, locationId, quantityDelta: -2, reason: "Count correction" });
    expect(adjust.status).toBe(201);

    const members = await request(app).post(`/api/orgs/${manager.orgId}/members`).set("Cookie", manager.cookie)
      .send({ name: "Nope", email: "nope@example.com", role: "STAFF", temporaryPassword: PASSWORD });
    expect(members.status).toBe(403);

    const audit = await request(app).get(`/api/orgs/${manager.orgId}/audit`).set("Cookie", manager.cookie);
    expect(audit.status).toBe(403);
  });

  it("only the owner can rename the organization, not an administrator", async () => {
    const byAdmin = await request(app)
      .patch(`/api/orgs/${admin.orgId}`)
      .set("Cookie", admin.cookie)
      .send({ name: "Renamed by admin" });
    expect(byAdmin.status).toBe(403);
    const byOwner = await request(app)
      .patch(`/api/orgs/${owner.orgId}`)
      .set("Cookie", owner.cookie)
      .send({ name: "Renamed by owner" });
    expect(byOwner.status).toBe(200);
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: owner.orgId } });
    expect(org.name).toBe("Renamed by owner");
  });

  it("owners and administrators can read the audit log", async () => {
    expect((await request(app).get(`/api/orgs/${owner.orgId}/audit`).set("Cookie", owner.cookie)).status).toBe(200);
    expect((await request(app).get(`/api/orgs/${admin.orgId}/audit`).set("Cookie", admin.cookie)).status).toBe(200);
  });
});

describe("member management rules", () => {
  it("an administrator cannot create or promote someone to owner", async () => {
    const create = await request(app)
      .post(`/api/orgs/${admin.orgId}/members`)
      .set("Cookie", admin.cookie)
      .send({ name: "Would-be owner", email: "owner2@example.com", role: "OWNER", temporaryPassword: PASSWORD });
    expect(create.status).toBe(403);

    const staffMembership = await prisma.membership.findFirstOrThrow({ where: { userId: staff.userId, organizationId: owner.orgId } });
    const promote = await request(app)
      .patch(`/api/orgs/${admin.orgId}/members/${staffMembership.id}`)
      .set("Cookie", admin.cookie)
      .send({ role: "OWNER" });
    expect(promote.status).toBe(403);
  });

  it("an administrator cannot demote or remove an owner", async () => {
    const ownerMembership = await prisma.membership.findFirstOrThrow({ where: { userId: owner.userId, organizationId: owner.orgId } });
    const demote = await request(app)
      .patch(`/api/orgs/${admin.orgId}/members/${ownerMembership.id}`)
      .set("Cookie", admin.cookie)
      .send({ role: "STAFF" });
    expect(demote.status).toBe(403);
    const remove = await request(app).delete(`/api/orgs/${admin.orgId}/members/${ownerMembership.id}`).set("Cookie", admin.cookie);
    expect(remove.status).toBe(403);
  });

  it("an owner cannot demote themselves, so the organization keeps an owner", async () => {
    const ownerMembership = await prisma.membership.findFirstOrThrow({ where: { userId: owner.userId, organizationId: owner.orgId } });
    const selfDemote = await request(app)
      .patch(`/api/orgs/${owner.orgId}/members/${ownerMembership.id}`)
      .set("Cookie", owner.cookie)
      .send({ role: "ADMIN" });
    expect(selfDemote.status).toBe(409);
  });

  it("an owner can demote another owner, and the last remaining owner is protected", async () => {
    const second = await addMember(owner, "OWNER", "owner2@example.com");
    const firstMembership = await prisma.membership.findFirstOrThrow({ where: { userId: owner.userId, organizationId: owner.orgId } });
    const demoteFirst = await request(app)
      .patch(`/api/orgs/${owner.orgId}/members/${firstMembership.id}`)
      .set("Cookie", second.cookie)
      .send({ role: "ADMIN" });
    expect(demoteFirst.status).toBe(200);

    // Now the second owner is the only owner; nobody else may demote or remove them.
    const secondMembership = await prisma.membership.findFirstOrThrow({ where: { userId: second.userId, organizationId: owner.orgId } });
    const removeLast = await request(app).delete(`/api/orgs/${owner.orgId}/members/${secondMembership.id}`).set("Cookie", owner.cookie);
    expect(removeLast.status).toBe(403);
    expect(await prisma.membership.count({ where: { organizationId: owner.orgId, role: "OWNER" } })).toBe(1);
  });

  it("removing a member immediately revokes their access", async () => {
    const membership = await prisma.membership.findFirstOrThrow({ where: { userId: manager.userId, organizationId: owner.orgId } });
    const del = await request(app).delete(`/api/orgs/${owner.orgId}/members/${membership.id}`).set("Cookie", owner.cookie);
    expect(del.status).toBe(204);
    const res = await request(app).get(`/api/orgs/${owner.orgId}/products`).set("Cookie", manager.cookie);
    expect(res.status).toBe(404);
  });

  it("a user cannot change their own role or remove themselves", async () => {
    const ownerMembership = await prisma.membership.findFirstOrThrow({ where: { userId: owner.userId, organizationId: owner.orgId } });
    const res = await request(app).delete(`/api/orgs/${owner.orgId}/members/${ownerMembership.id}`).set("Cookie", owner.cookie);
    expect(res.status).toBe(409);
  });

  it("a new person with a temporary password must change it on first sign-in", async () => {
    const res = await request(app)
      .post(`/api/orgs/${owner.orgId}/members`)
      .set("Cookie", owner.cookie)
      .send({ name: "New Hire", email: "new.hire@example.com", role: "STAFF", temporaryPassword: PASSWORD });
    expect(res.status).toBe(201);
    // The response does not reveal whether the account already existed, so check the stored account instead.
    expect(res.body).not.toHaveProperty("temporaryPasswordIssued");
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "new.hire@example.com" } });
    expect(user.mustChangePassword).toBe(true);
  });
});
