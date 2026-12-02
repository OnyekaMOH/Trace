import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app, resetDatabase } from "../helpers.js";

// The rule for every new password: at least 10 characters, with at least one letter and one number.
beforeEach(async () => {
  await resetDatabase();
});

async function registerWith(password: string) {
  return request(app)
    .post("/api/auth/register")
    .send({ name: "Rule Tester", email: `rule.${Math.random().toString(36).slice(2)}@example.com`, password, organizationName: "Rule Org" });
}

describe("password rule", () => {
  it("refuses a password shorter than 10 characters", async () => {
    expect((await registerWith("abcdefg1")).status).toBe(400);
  });

  it("refuses a password with no number", async () => {
    expect((await registerWith("onlyletters")).status).toBe(400);
  });

  it("refuses a password with no letter", async () => {
    expect((await registerWith("1234567890")).status).toBe(400);
  });

  it("accepts 10 characters with a letter and a number", async () => {
    expect((await registerWith("abcdefghi1")).status).toBe(202);
  });
});
