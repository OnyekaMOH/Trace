import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app, PASSWORD, registerOwner, resetDatabase } from "../helpers.js";

// Firebase is replaced by a fake for these tests, so no real emails are sent and no network calls are made.
// The fake records which emails were sent reset links, and accepts only the codes it was given.

const NEW_PASSWORD = "brand-new-password-1";
const EMAIL = "reset.owner@example.com";

let sentTo: string[];
let validCodes: Set<string>;

function fakeFirebase(url: string, init?: RequestInit): Response {
  const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, string>;
  const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
  if (url.includes("accounts:signUp")) return json(200, {});
  if (url.includes("accounts:sendOobCode")) {
    sentTo.push(body.email!);
    return json(200, { email: body.email });
  }
  if (url.includes("accounts:resetPassword")) {
    if (!validCodes.has(body.oobCode!)) return json(400, { error: { message: "INVALID_OOB_CODE" } });
    validCodes.delete(body.oobCode!);
    return json(200, { email: EMAIL });
  }
  return json(404, {});
}

beforeEach(async () => {
  await resetDatabase();
  await registerOwner(EMAIL, "Reset Org");
  sentTo = [];
  validCodes = new Set(["good-code-1"]);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => fakeFirebase(String(input), init));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("forgot password", () => {
  it("sends a reset email for an existing account", async () => {
    const res = await request(app).post("/api/auth/forgot-password").send({ email: EMAIL });
    expect(res.status).toBe(202);
    expect(sentTo).toEqual([EMAIL]);
  });

  it("gives the same answer and sends nothing for an unknown email", async () => {
    const known = await request(app).post("/api/auth/forgot-password").send({ email: EMAIL });
    const unknown = await request(app).post("/api/auth/forgot-password").send({ email: "nobody@example.com" });
    expect(unknown.status).toBe(known.status);
    expect(unknown.body).toEqual(known.body);
    expect(sentTo).toEqual([EMAIL]);
  });

  it("sends nothing for a deactivated account", async () => {
    const { prisma } = await import("../../src/db.js");
    await prisma.user.update({ where: { email: EMAIL }, data: { deactivatedAt: new Date() } });
    const res = await request(app).post("/api/auth/forgot-password").send({ email: EMAIL });
    expect(res.status).toBe(202);
    expect(sentTo).toEqual([]);
  });
});

describe("reset password", () => {
  it("sets the new password, signs out other sessions, and the old password stops working", async () => {
    const oldSession = await request(app).post("/api/auth/login").send({ email: EMAIL, password: PASSWORD });
    const oldCookie = (oldSession.headers["set-cookie"] as unknown as string[]).find((c) => c.startsWith("ts_session="))!.split(";")[0]!;

    const res = await request(app).post("/api/auth/reset-password").send({ code: "good-code-1", newPassword: NEW_PASSWORD });
    expect(res.status).toBe(204);

    expect((await request(app).get("/api/auth/me").set("Cookie", oldCookie)).status).toBe(401);
    expect((await request(app).post("/api/auth/login").send({ email: EMAIL, password: PASSWORD })).status).toBe(401);
    expect((await request(app).post("/api/auth/login").send({ email: EMAIL, password: NEW_PASSWORD })).status).toBe(200);
  });

  it("a reset code can be used only once", async () => {
    await request(app).post("/api/auth/reset-password").send({ code: "good-code-1", newPassword: NEW_PASSWORD });
    const again = await request(app).post("/api/auth/reset-password").send({ code: "good-code-1", newPassword: "another-password-2" });
    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe("INVALID_RESET");
  });

  it("an invalid or expired code is refused and the password is unchanged", async () => {
    const res = await request(app).post("/api/auth/reset-password").send({ code: "made-up-code", newPassword: NEW_PASSWORD });
    expect(res.status).toBe(400);
    expect((await request(app).post("/api/auth/login").send({ email: EMAIL, password: PASSWORD })).status).toBe(200);
  });

  it("a deactivated account cannot be reset", async () => {
    const { prisma } = await import("../../src/db.js");
    await prisma.user.update({ where: { email: EMAIL }, data: { deactivatedAt: new Date() } });
    const res = await request(app).post("/api/auth/reset-password").send({ code: "good-code-1", newPassword: NEW_PASSWORD });
    expect(res.status).toBe(400);
    expect((await request(app).post("/api/auth/login").send({ email: EMAIL, password: PASSWORD })).status).toBe(403);
  });

  it("checks the password length before calling the reset service", async () => {
    const spy = vi.mocked(globalThis.fetch);
    const res = await request(app).post("/api/auth/reset-password").send({ code: "good-code-1", newPassword: "short" });
    expect(res.status).toBe(400);
    expect(spy.mock.calls.some(([url]) => String(url).includes("resetPassword"))).toBe(false);
  });
});
