import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app, PASSWORD, registerOwner, resetDatabase } from "../helpers.js";
import { prisma } from "../../src/db.js";

// Registration and password reset now say whether an email has an account. Adding a team member stays neutral,
// so an owner cannot use it to discover accounts. These tests check that behaviour.

beforeEach(async () => {
  await resetDatabase();
  await registerOwner("privacy.owner@example.com", "Privacy Org");
});

describe("registration", () => {
  it("tells the person when the email already has an account, and starts no session", async () => {
    const existing = await request(app)
      .post("/api/auth/register")
      .send({ name: "Someone", email: "privacy.owner@example.com", password: PASSWORD, organizationName: "Another Org" });
    const fresh = await request(app)
      .post("/api/auth/register")
      .send({ name: "Someone", email: "brand.new@example.com", password: PASSWORD, organizationName: "Fresh Org" });
    expect(existing.status).toBe(409);
    expect(existing.body.error.code).toBe("EMAIL_TAKEN");
    expect(fresh.status).toBe(202);
    expect(existing.headers["set-cookie"]).toBeUndefined();
    expect(fresh.headers["set-cookie"]).toBeUndefined();
  });

  it("does not create a second organization for an email that already exists", async () => {
    await request(app)
      .post("/api/auth/register")
      .send({ name: "Someone", email: "privacy.owner@example.com", password: PASSWORD, organizationName: "Should Not Exist" });
    expect(await prisma.organization.count({ where: { name: "Should Not Exist" } })).toBe(0);
  });
});

describe("adding a team member", () => {
  it("gives the same response for a new person and for an existing account", async () => {
    const owner = await request(app).post("/api/auth/login").send({ email: "privacy.owner@example.com", password: PASSWORD });
    const cookie = (owner.headers["set-cookie"] as unknown as string[]).find((c) => c.startsWith("ts_session="))!.split(";")[0]!;
    const me = await request(app).get("/api/auth/me").set("Cookie", cookie);
    const orgId = me.body.organizations[0].id as string;

    // An account that already exists in another organization.
    await registerOwner("privacy.elsewhere@example.com", "Elsewhere Org");
    const existing = await request(app)
      .post(`/api/orgs/${orgId}/members`)
      .set("Cookie", cookie)
      .send({ name: "Existing Person", email: "privacy.elsewhere@example.com", role: "STAFF", temporaryPassword: PASSWORD });
    const fresh = await request(app)
      .post(`/api/orgs/${orgId}/members`)
      .set("Cookie", cookie)
      .send({ name: "New Person", email: "new.teammate@example.com", role: "STAFF", temporaryPassword: PASSWORD });

    expect(existing.status).toBe(201);
    expect(fresh.status).toBe(201);
    expect(Object.keys(existing.body)).toEqual(Object.keys(fresh.body));
    expect(Object.keys(existing.body.member).sort()).toEqual(Object.keys(fresh.body.member).sort());
    // The existing account's own name is not disclosed back to the requester.
    expect(existing.body.member.name).toBe("Existing Person");
    expect(JSON.stringify(existing.body)).not.toContain("Test Owner");
  });

  it("still requires a temporary password, so the error cannot reveal whether the email is new", async () => {
    const login = await request(app).post("/api/auth/login").send({ email: "privacy.owner@example.com", password: PASSWORD });
    const cookie = (login.headers["set-cookie"] as unknown as string[]).find((c) => c.startsWith("ts_session="))!.split(";")[0]!;
    const orgId = (await request(app).get("/api/auth/me").set("Cookie", cookie)).body.organizations[0].id as string;
    const res = await request(app)
      .post(`/api/orgs/${orgId}/members`)
      .set("Cookie", cookie)
      .send({ name: "No Password", email: "privacy.elsewhere@example.com", role: "STAFF" });
    expect(res.status).toBe(400);
  });
});
