import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { addMember, app, PASSWORD, registerOwner, resetDatabase, type TestSession } from "../helpers.js";

type Org = TestSession & { orgId: string };

let owner: Org;
let staff: Org;
let admin: Org;

async function membershipIdOf(actor: Org, email: string): Promise<string> {
  const res = await request(app).get(`/api/orgs/${actor.orgId}/members`).set("Cookie", actor.cookie);
  const member = (res.body.members as Array<{ email: string; membershipId: string }>).find((m) => m.email === email);
  return member!.membershipId;
}

beforeEach(async () => {
  await resetDatabase();
  owner = await registerOwner("deact.owner@example.com", "Deactivation Org");
  staff = await addMember(owner, "STAFF", "deact.staff@example.com");
  admin = await addMember(owner, "ADMIN", "deact.admin@example.com");
});

describe("deactivating an account", () => {
  it("an owner deactivates a person: they cannot sign in and their open sessions end", async () => {
    const membershipId = await membershipIdOf(owner, "deact.staff@example.com");
    const res = await request(app).post(`/api/orgs/${owner.orgId}/members/${membershipId}/deactivate`).set("Cookie", owner.cookie);
    expect(res.status).toBe(204);

    // The open session stops working straight away.
    expect((await request(app).get("/api/auth/me").set("Cookie", staff.cookie)).status).toBe(401);

    // Signing in with the correct password is refused, with a clear message.
    const login = await request(app).post("/api/auth/login").send({ email: "deact.staff@example.com", password: PASSWORD });
    expect(login.status).toBe(403);
    expect(login.body.error.code).toBe("ACCOUNT_DEACTIVATED");

    const members = await request(app).get(`/api/orgs/${owner.orgId}/members`).set("Cookie", owner.cookie);
    const row = (members.body.members as Array<{ email: string; deactivated: boolean; canReactivate: boolean }>).find((m) => m.email === "deact.staff@example.com");
    expect(row!.deactivated).toBe(true);
    expect(row!.canReactivate).toBe(true);
  });

  it("an owner can reactivate the account, and the person can sign in again", async () => {
    const membershipId = await membershipIdOf(owner, "deact.staff@example.com");
    await request(app).post(`/api/orgs/${owner.orgId}/members/${membershipId}/deactivate`).set("Cookie", owner.cookie);
    const res = await request(app).post(`/api/orgs/${owner.orgId}/members/${membershipId}/reactivate`).set("Cookie", owner.cookie);
    expect(res.status).toBe(204);
    const login = await request(app).post("/api/auth/login").send({ email: "deact.staff@example.com", password: PASSWORD });
    expect(login.status).toBe(200);
  });

  it("admins cannot deactivate anyone", async () => {
    const membershipId = await membershipIdOf(owner, "deact.staff@example.com");
    const res = await request(app).post(`/api/orgs/${admin.orgId}/members/${membershipId}/deactivate`).set("Cookie", admin.cookie);
    expect(res.status).toBe(403);
  });

  it("an owner cannot deactivate an owner or themselves", async () => {
    const ownerMembership = await membershipIdOf(owner, "deact.owner@example.com");
    const self = await request(app).post(`/api/orgs/${owner.orgId}/members/${ownerMembership}/deactivate`).set("Cookie", owner.cookie);
    expect(self.status).toBe(409);
  });

  it("a person who belongs to another organization cannot be deactivated from here", async () => {
    const other = await registerOwner("deact.other@example.com", "Second Organization");
    await addMember(other, "STAFF", "deact.shared@example.com");
    const shared = await addMember(owner, "STAFF", "deact.shared@example.com");
    expect(shared.orgId).toBe(owner.orgId);
    const membershipId = await membershipIdOf(owner, "deact.shared@example.com");
    const res = await request(app).post(`/api/orgs/${owner.orgId}/members/${membershipId}/deactivate`).set("Cookie", owner.cookie);
    expect(res.status).toBe(409);
    expect((await request(app).get("/api/auth/me").set("Cookie", shared.cookie)).status).toBe(200);
  });

  it("the team list says who may be deactivated, and only owners see those actions", async () => {
    const asOwner = await request(app).get(`/api/orgs/${owner.orgId}/members`).set("Cookie", owner.cookie);
    const staffRow = (asOwner.body.members as Array<{ email: string; canDeactivate: boolean }>).find((m) => m.email === "deact.staff@example.com");
    expect(staffRow!.canDeactivate).toBe(true);
    const asAdmin = await request(app).get(`/api/orgs/${admin.orgId}/members`).set("Cookie", admin.cookie);
    const adminRow = (asAdmin.body.members as Array<{ email: string; canDeactivate: boolean }>).find((m) => m.email === "deact.staff@example.com");
    expect(adminRow!.canDeactivate).toBe(false);
  });
});
