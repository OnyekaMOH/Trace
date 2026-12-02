import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { addMember, app, PASSWORD, registerOwner, resetDatabase, type TestSession } from "../helpers.js";

type Org = TestSession & { orgId: string };

let owner: Org;

// Signs in as a new device and returns its cookie.
async function signInDevice(email: string, userAgent: string): Promise<string> {
  const res = await request(app).post("/api/auth/login").set("User-Agent", userAgent).send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  const cookie = (res.headers["set-cookie"] as unknown as string[]).find((c) => c.startsWith("ts_session="));
  return cookie!.split(";")[0]!;
}

beforeEach(async () => {
  await resetDatabase();
  owner = await registerOwner("devices.owner@example.com", "Devices Org");
  await addMember(owner, "STAFF", "devices.staff@example.com");
});

describe("your devices", () => {
  it("lists each signed-in device, marks the current one, and shows details", async () => {
    const laptop = await signInDevice("devices.owner@example.com", "Laptop-Browser/1.0");
    const phone = await signInDevice("devices.owner@example.com", "Phone-Browser/2.0");

    const res = await request(app).get("/api/auth/sessions").set("Cookie", phone);
    expect(res.status).toBe(200);
    const sessions = res.body.sessions as Array<{ current: boolean; userAgent: string | null }>;
    expect(sessions.length).toBeGreaterThanOrEqual(3);
    expect(sessions.filter((s) => s.current)).toHaveLength(1);
    expect(sessions.find((s) => s.current)!.userAgent).toBe("Phone-Browser/2.0");
    expect(sessions.some((s) => s.userAgent === "Laptop-Browser/1.0")).toBe(true);
    // The stored token must never be returned.
    expect(JSON.stringify(res.body)).not.toContain("tokenHash");
    expect(laptop).toBeTruthy();
  });

  it("signing out all other devices keeps this one and ends the others", async () => {
    const laptop = await signInDevice("devices.owner@example.com", "Laptop-Browser/1.0");
    const phone = await signInDevice("devices.owner@example.com", "Phone-Browser/2.0");

    const res = await request(app).post("/api/auth/sessions/revoke-others").set("Cookie", phone);
    expect(res.status).toBe(204);
    expect((await request(app).get("/api/auth/me").set("Cookie", laptop)).status).toBe(401);
    expect((await request(app).get("/api/auth/me").set("Cookie", phone)).status).toBe(200);
  });

  it("signing out one device ends only that device", async () => {
    const laptop = await signInDevice("devices.owner@example.com", "Laptop-Browser/1.0");
    const phone = await signInDevice("devices.owner@example.com", "Phone-Browser/2.0");
    const list = await request(app).get("/api/auth/sessions").set("Cookie", phone);
    const laptopSession = (list.body.sessions as Array<{ id: string; userAgent: string }>).find((s) => s.userAgent === "Laptop-Browser/1.0")!;

    const res = await request(app).delete(`/api/auth/sessions/${laptopSession.id}`).set("Cookie", phone);
    expect(res.status).toBe(204);
    expect((await request(app).get("/api/auth/me").set("Cookie", laptop)).status).toBe(401);
    expect((await request(app).get("/api/auth/me").set("Cookie", phone)).status).toBe(200);
  });

  it("cannot sign out a device that belongs to someone else", async () => {
    const staffPhone = await signInDevice("devices.staff@example.com", "Staff-Phone/1.0");
    const staffList = await request(app).get("/api/auth/sessions").set("Cookie", staffPhone);
    const staffSession = (staffList.body.sessions as Array<{ id: string }>)[0]!;
    const ownerPhone = await signInDevice("devices.owner@example.com", "Owner-Phone/1.0");

    const res = await request(app).delete(`/api/auth/sessions/${staffSession.id}`).set("Cookie", ownerPhone);
    expect(res.status).toBe(404);
    expect((await request(app).get("/api/auth/me").set("Cookie", staffPhone)).status).toBe(200);
  });
});
