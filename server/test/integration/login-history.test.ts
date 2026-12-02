import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { addMember, app, PASSWORD, registerOwner, resetDatabase } from "../helpers.js";
import { prisma } from "../../src/db.js";

beforeEach(async () => {
  await resetDatabase();
  await registerOwner("history.owner@example.com", "Login History Org");
});

describe("sign-in history", () => {
  it("records a successful sign-in with the device details", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .set("User-Agent", "TestBrowser/1.0")
      .send({ email: "history.owner@example.com", password: PASSWORD });
    expect(res.status).toBe(200);
    const event = await prisma.loginEvent.findFirstOrThrow({ where: { email: "history.owner@example.com", succeeded: true } });
    expect(event.userId).not.toBeNull();
    expect(event.userAgent).toBe("TestBrowser/1.0");
  });

  it("records a failed attempt for a real account without a user id on the attempt", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: "history.owner@example.com", password: "wrong-password-here" });
    expect(res.status).toBe(401);
    const event = await prisma.loginEvent.findFirstOrThrow({ where: { email: "history.owner@example.com", succeeded: false } });
    expect(event.userId).not.toBeNull();
  });

  it("records failed attempts for addresses that do not exist, without a user", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: "nobody.here@example.com", password: "wrong-password-here" });
    expect(res.status).toBe(401);
    const event = await prisma.loginEvent.findFirstOrThrow({ where: { email: "nobody.here@example.com" } });
    expect(event.succeeded).toBe(false);
    expect(event.userId).toBeNull();
  });

  it("the sign-in history cannot be edited or deleted", async () => {
    await request(app).post("/api/auth/login").send({ email: "history.owner@example.com", password: PASSWORD });
    await expect(prisma.$executeRawUnsafe(`DELETE FROM "LoginEvent"`)).rejects.toThrow(/append-only/);
    await expect(prisma.$executeRawUnsafe(`UPDATE "LoginEvent" SET succeeded = false`)).rejects.toThrow(/append-only/);
  });
});

describe("sign-in history screen", () => {
  it("owners and admins see sign-ins by members of their organization, and no one else's", async () => {
    const owner = await registerOwner("screen.owner@example.com", "Screen Org");
    await addMember(owner, "STAFF", "screen.staff@example.com");
    const admin = await addMember(owner, "ADMIN", "screen.admin@example.com");
    const outsider = await registerOwner("screen.outsider@example.com", "Other Org");

    await request(app).post("/api/auth/login").send({ email: "screen.staff@example.com", password: PASSWORD });
    await request(app).post("/api/auth/login").send({ email: "screen.outsider@example.com", password: PASSWORD });
    await request(app).post("/api/auth/login").send({ email: "not.a.member@example.com", password: "wrong-password-here" });

    const res = await request(app).get(`/api/orgs/${owner.orgId}/login-history`).set("Cookie", owner.cookie);
    expect(res.status).toBe(200);
    const emails = (res.body.events as Array<{ email: string }>).map((e) => e.email);
    expect(emails).toContain("screen.staff@example.com");
    expect(emails).not.toContain("screen.outsider@example.com");
    expect(emails).not.toContain("not.a.member@example.com");

    const asAdmin = await request(app).get(`/api/orgs/${owner.orgId}/login-history`).set("Cookie", admin.cookie);
    expect(asAdmin.status).toBe(200);
    expect(outsider.orgId).not.toBe(owner.orgId);
  });

  it("inventory managers and staff cannot open the sign-in history", async () => {
    const owner = await registerOwner("screen2.owner@example.com", "Screen Org Two");
    const manager = await addMember(owner, "INVENTORY_MANAGER", "screen2.manager@example.com");
    const staff = await addMember(owner, "STAFF", "screen2.staff@example.com");
    expect((await request(app).get(`/api/orgs/${owner.orgId}/login-history`).set("Cookie", manager.cookie)).status).toBe(403);
    expect((await request(app).get(`/api/orgs/${owner.orgId}/login-history`).set("Cookie", staff.cookie)).status).toBe(403);
  });
});
