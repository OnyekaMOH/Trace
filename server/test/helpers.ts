import request from "supertest";
import { expect } from "vitest";
import type { Express } from "express";
import { prisma } from "../src/db.js";
import { createApp } from "../src/app.js";

// Guard: integration tests must never run against a non-test database.
export function assertTestDatabase(): void {
  const url = process.env.DATABASE_URL ?? "";
  const dbName = url.split("?")[0]?.split("/").pop() ?? "";
  if (!dbName.endsWith("_test")) {
    throw new Error(`Refusing to run tests: database "${dbName}" does not end in "_test".`);
  }
}

export const app: Express = createApp();

export async function resetDatabase(): Promise<void> {
  assertTestDatabase();
  await prisma.$executeRawUnsafe(`
    TRUNCATE "AuditEvent", "LoginEvent", "StockMovement", "StockLevel", "Session", "Membership",
             "Product", "Category", "Location", "Organization", "User"
    RESTART IDENTITY CASCADE`);
}

export interface TestSession {
  cookie: string;
  userId: string;
  email: string;
}

function sessionCookie(setCookie: string[] | string | undefined): string {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const found = list.find((c) => c.startsWith("ts_session="));
  if (!found) throw new Error("No session cookie returned");
  return found.split(";")[0]!;
}

export const PASSWORD = "correct-horse-battery-staple-1";

// Registers a new user who owns a new organization.
export async function registerOwner(email: string, organizationName: string): Promise<TestSession & { orgId: string }> {
  // Registration no longer starts a session (it gives the same answer for any email), so sign in afterwards.
  const reg = await request(app)
    .post("/api/auth/register")
    .send({ name: "Test Owner", email, password: PASSWORD, organizationName });
  expect(reg.status, JSON.stringify(reg.body)).toBe(202);
  const login = await request(app).post("/api/auth/login").send({ email, password: PASSWORD });
  expect(login.status).toBe(200);
  const cookie = sessionCookie(login.headers["set-cookie"]);
  const me = await request(app).get("/api/auth/me").set("Cookie", cookie);
  const orgId = me.body.organizations[0].id as string;
  return { cookie, userId: me.body.user.id as string, email, orgId };
}

// Creates a membership with the given role by having the owner add a new person.
export async function addMember(
  owner: TestSession & { orgId: string },
  role: "ADMIN" | "INVENTORY_MANAGER" | "STAFF" | "OWNER",
  email: string,
): Promise<TestSession & { orgId: string }> {
  const add = await request(app)
    .post(`/api/orgs/${owner.orgId}/members`)
    .set("Cookie", owner.cookie)
    .send({ name: "Team Member", email, role, temporaryPassword: PASSWORD });
  expect(add.status, JSON.stringify(add.body)).toBe(201);
  const login = await request(app).post("/api/auth/login").send({ email, password: PASSWORD });
  expect(login.status).toBe(200);
  return {
    cookie: sessionCookie(login.headers["set-cookie"]),
    userId: (await prisma.user.findUniqueOrThrow({ where: { email } })).id,
    email,
    orgId: owner.orgId,
  };
}

export async function createProduct(
  s: TestSession & { orgId: string },
  sku: string,
  extra: Record<string, unknown> = {},
): Promise<string> {
  const res = await request(app)
    .post(`/api/orgs/${s.orgId}/products`)
    .set("Cookie", s.cookie)
    .send({ sku, name: `Product ${sku}`, unitOfMeasure: "each", reorderThreshold: 0, ...extra });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.product.id as string;
}

export async function createLocation(s: TestSession & { orgId: string }, code: string): Promise<string> {
  const res = await request(app)
    .post(`/api/orgs/${s.orgId}/locations`)
    .set("Cookie", s.cookie)
    .send({ name: `Location ${code}`, code });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.location.id as string;
}

export async function level(s: TestSession & { orgId: string }, productId: string, locationId: string): Promise<number> {
  const res = await request(app)
    .get(`/api/orgs/${s.orgId}/levels`)
    .query({ productId, locationId })
    .set("Cookie", s.cookie);
  expect(res.status).toBe(200);
  return (res.body.levels[0]?.quantity as number | undefined) ?? 0;
}
