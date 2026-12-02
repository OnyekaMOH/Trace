import { describe, expect, it } from "vitest";
import { canManageRole, hasPermission, type Permission, type Role } from "../../src/auth/rbac.js";
import { csvCell, toCsv } from "../../src/routes/reports.js";
import { hashPassword, verifyPassword } from "../../src/auth/password.js";

describe("permission matrix", () => {
  const cases: Array<[Role, Permission, boolean]> = [
    ["OWNER", "member:manage", true],
    ["ADMIN", "member:manage", true],
    ["INVENTORY_MANAGER", "member:manage", false],
    ["STAFF", "member:manage", false],
    ["STAFF", "stock:receive_issue", true],
    ["STAFF", "stock:adjust", false],
    ["INVENTORY_MANAGER", "stock:adjust", true],
    ["INVENTORY_MANAGER", "catalog:write", true],
    ["STAFF", "catalog:write", false],
    ["STAFF", "audit:read", false],
    ["ADMIN", "audit:read", true],
    ["STAFF", "report:read", true],
    ["STAFF", "movement:export", false],
    ["INVENTORY_MANAGER", "movement:export", true],
    ["ADMIN", "movement:export", true],
  ];
  it.each(cases)("%s %s -> %s", (role, permission, expected) => {
    expect(hasPermission(role, permission)).toBe(expected);
  });

  it("only owners may grant or remove the OWNER role", () => {
    expect(canManageRole("OWNER", "OWNER")).toBe(true);
    expect(canManageRole("ADMIN", "OWNER")).toBe(false);
    expect(canManageRole("ADMIN", "STAFF")).toBe(true);
    expect(canManageRole("INVENTORY_MANAGER", "STAFF")).toBe(false);
  });
});

describe("CSV export safety", () => {
  it("quotes fields and doubles embedded quotes", () => {
    expect(csvCell('He said "hi"')).toBe('"He said ""hi"""');
  });

  it("neutralises spreadsheet formula injection", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvCell("+1")).toBe("\"'+1\"");
    expect(csvCell("-2")).toBe("\"'-2\"");
  });

  it("writes a header row and CRLF line endings", () => {
    expect(toCsv(["A", "B"], [[1, null]])).toBe('"A","B"\r\n"1",""\r\n');
  });
});

describe("password hashing", () => {
  it("verifies the correct password and rejects others", async () => {
    const hash = await hashPassword("a-long-test-password");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("a-long-test-password", hash)).toBe(true);
    expect(await verifyPassword("wrong-password-value", hash)).toBe(false);
  });

  it("never stores the plain password", async () => {
    const hash = await hashPassword("a-long-test-password");
    expect(hash).not.toContain("a-long-test-password");
  });

  it("rejects malformed stored hashes without throwing", async () => {
    expect(await verifyPassword("anything", "not-a-hash")).toBe(false);
  });
});
