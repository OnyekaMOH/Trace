// Role-based permission matrix. Enforced on the server for every request.
// The web interface hides controls for convenience only; it is never the security boundary.

export const ROLES = ["OWNER", "ADMIN", "INVENTORY_MANAGER", "STAFF"] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  "org:update",
  "member:read",
  "member:manage",
  "audit:read",
  "catalog:read",
  "catalog:write",
  "stock:read",
  "stock:receive_issue", // receive stock, issue stock
  "stock:adjust", // adjustments, opening balances, transfers, corrections
  "report:read",
  "movement:export", // download the full movement history as a CSV file
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const STAFF: Permission[] = ["catalog:read", "stock:read", "stock:receive_issue", "report:read"];
const INVENTORY_MANAGER: Permission[] = [
  ...STAFF,
  "member:read",
  "catalog:write",
  "stock:adjust",
  "movement:export",
];
// Only owners can rename the organization. Administrators manage everything else.
const ADMIN: Permission[] = PERMISSIONS.filter((p) => p !== "org:update");
const OWNER: Permission[] = [...PERMISSIONS];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  OWNER,
  ADMIN,
  INVENTORY_MANAGER,
  STAFF,
};

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export const ROLE_LABELS: Record<Role, string> = {
  OWNER: "Owner",
  ADMIN: "Administrator",
  INVENTORY_MANAGER: "Inventory manager",
  STAFF: "Staff member",
};

// Only owners may grant or remove the OWNER role, or change an owner's membership.
export function canManageRole(actorRole: Role, targetRole: Role): boolean {
  if (actorRole === "OWNER") return true;
  if (actorRole === "ADMIN") return targetRole !== "OWNER";
  return false;
}
