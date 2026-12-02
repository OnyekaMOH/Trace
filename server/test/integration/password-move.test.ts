import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app, PASSWORD, resetDatabase } from "../helpers.js";
import { prisma } from "../../src/db.js";
import { hashPassword } from "../../src/auth/password.js";

// Accounts created before Firebase was added keep their database password until their first sign-in.
// That first correct sign-in moves the account to Firebase. Later sign-ins are checked by Firebase.

const EMAIL = "legacy.person@example.com";

beforeEach(async () => {
  await resetDatabase();
  await prisma.user.create({
    data: { email: EMAIL, name: "Legacy Person", passwordHash: await hashPassword(PASSWORD) },
  });
});

describe("moving an account to Firebase", () => {
  it("the first correct sign-in moves the account and clears the database password", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: EMAIL, password: PASSWORD });
    expect(res.status).toBe(200);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(user.firebaseUid).not.toBeNull();
    expect(user.passwordHash).toBeNull();
  });

  it("after moving, the same password still signs in, now checked by Firebase", async () => {
    await request(app).post("/api/auth/login").send({ email: EMAIL, password: PASSWORD });
    expect((await request(app).post("/api/auth/login").send({ email: EMAIL, password: PASSWORD })).status).toBe(200);
  });

  it("a wrong password does not move the account", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: EMAIL, password: "not-the-password-1" });
    expect(res.status).toBe(401);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(user.firebaseUid).toBeNull();
    expect(user.passwordHash).not.toBeNull();
  });

  it("changing the password after moving sets it in Firebase and the old one stops working", async () => {
    const login = await request(app).post("/api/auth/login").send({ email: EMAIL, password: PASSWORD });
    const cookie = (login.headers["set-cookie"] as unknown as string[]).find((c) => c.startsWith("ts_session="))!.split(";")[0]!;
    const change = await request(app)
      .post("/api/auth/change-password")
      .set("Cookie", cookie)
      .send({ currentPassword: PASSWORD, newPassword: "changed-password-2" });
    expect(change.status).toBe(204);
    expect((await request(app).post("/api/auth/login").send({ email: EMAIL, password: PASSWORD })).status).toBe(401);
    expect((await request(app).post("/api/auth/login").send({ email: EMAIL, password: "changed-password-2" })).status).toBe(200);
  });

  it("a reset request on an account still on the database password ends that password", async () => {
    await request(app).post("/api/auth/forgot-password").send({ email: EMAIL });
    expect((await request(app).post("/api/auth/login").send({ email: EMAIL, password: PASSWORD })).status).toBe(401);
  });
});
