import { useOutletContext } from "react-router-dom";
import type { Role } from "./types";
import { can, type Permission } from "./permissions";

export interface OrgContext {
  orgId: string;
  role: Role;
}

// Pages inside /o/:orgId read the organization id from here (set by AppShell).
export function useOrg(): OrgContext & { allowed: (p: Permission) => boolean } {
  const ctx = useOutletContext<OrgContext>();
  return { ...ctx, allowed: (p: Permission) => can(ctx.role, p) };
}

// Query-key helper: every organization-scoped query starts with ["org", orgId] so that
// a single invalidate call refreshes all of an organization's data after a change.
export const orgKey = (orgId: string, ...rest: unknown[]) => ["org", orgId, ...rest] as const;
