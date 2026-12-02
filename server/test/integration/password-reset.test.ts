import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app, PASSWORD, registerOwner, resetDatabase } from "../helpers.js";
import { prisma } from "../../src/db.js";
import { setFirebasePassword } from "../../src/lib/firebase.js";

// Password reset uses Firebase's own reset page. These tests simulate that page by setting the Firebase password.

const EMAIL = "reset.owner@example.com";
const NEW_PASSWORD = "brand-new-password-1";

beforeEach(async () => {
  await resetDatabase();
  await registerOwner(EMAIL, "Reset Org");
});

describe("forgot password", () => {
  it("sends a reset link for an existing account and moves it to Firebase", async () => {
    const res = await request(app).post("/api/auth/forgot-password").send({ email: EMAIL });
    expect(res.status).toBe(202);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(user.firebaseUid).not.toBeNull();
    expect(user.passwordHash).toBeNull();
  });

  it("gives the same answer and sends nothing for an unknown email", async () => {
    const known = await request(app).post("/api/auth/forgot-password").send({ email: EMAIL });
    const unknown = await request(app).post("/api/auth/forgot-password").send({ email: "nobody@example.com" });
    expect(unknown.status).toBe(known.status);
    expect(unknown.body).toEqual(known.body);
    expect(await prisma.user.count({ where: { email: "nobody@example.com" } })).toBe(0);
  });

  it("changes nothing for a deactivated account", async () => {
    await prisma.user.update({ where: { email: EMAIL }, data: { deactivatedAt: new Date() } });
    const before = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    const res = await request(app).post("/api/auth/forgot-password").send({ email: EMAIL });
    expect(res.status).toBe(202);
    const after = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(after.firebaseUid).toBe(before.firebaseUid);
  });
});

describe("after a reset", () => {
  it("the new password set on Firebase's page signs in, and the old password stops working", async () => {
    await request(app).post("/api/auth/forgot-password").send({ email: EMAIL });
    await setFirebasePassword(EMAIL, NEW_PASSWORD); // what Firebase's reset page does
    expect((await request(app).post("/api/auth/login").send({ email: EMAIL, password: NEW_PASSWORD })).status).toBe(200);
    expect((await request(app).post("/api/auth/login").send({ email: EMAIL, password: PASSWORD })).status).toBe(401);
  });

  it("a reset request on an account already in Firebase keeps the current password until the link is used", async () => {
    await request(app).post("/api/auth/forgot-password").send({ email: EMAIL });
    expect((await request(app).post("/api/auth/login").send({ email: EMAIL, password: PASSWORD })).status).toBe(200);
  });
});
