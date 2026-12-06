import type { Role } from "./types";

// Mirrors server/src/auth/rbac.ts. Used ONLY to hide controls the user cannot use.
// The server enforces every permission again on each request.
export type Permission =
  | "org:update"
  | "member:read"
  | "member:manage"
  | "audit:read"
  | "catalog:read"
  | "catalog:write"
  | "stock:read"
  | "stock:receive_issue"
  | "stock:adjust"
  | "report:read"
  | "movement:export";

const STAFF: Permission[] = ["catalog:read", "stock:read", "stock:receive_issue", "report:read"];
const MANAGER: Permission[] = [...STAFF, "member:read", "catalog:write", "stock:adjust", "movement:export"];
const ALL: Permission[] = [
  "org:update",
  "member:read",
  "member:manage",
  "audit:read",
  "catalog:read",
  "catalog:write",
  "stock:read",
  "stock:receive_issue",
  "stock:adjust",
  "report:read",
  "movement:export",
];

// Only owners can rename the organization. Mirrors server/src/auth/rbac.ts.
const ADMIN: Permission[] = ALL.filter((p) => p !== "org:update");

const MATRIX: Record<Role, Permission[]> = {
  OWNER: ALL,
  ADMIN,
  INVENTORY_MANAGER: MANAGER,
  STAFF,
};

export function can(role: Role | undefined, permission: Permission): boolean {
  return role ? MATRIX[role].includes(permission) : false;
}
