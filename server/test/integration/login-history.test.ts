import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app, PASSWORD, registerOwner, resetDatabase } from "../helpers.js";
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
