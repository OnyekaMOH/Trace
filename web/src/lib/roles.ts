import type { Role } from "./types";

export const ROLE_LABELS_CLIENT: Record<Role, string> = {
  OWNER: "Owner",
  ADMIN: "Administrator",
  INVENTORY_MANAGER: "Inventory manager",
  STAFF: "Staff member",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  OWNER: "Everything, including managing other owners and organization settings.",
  ADMIN: "Everything except changing or removing owners.",
  INVENTORY_MANAGER: "Products, locations, all stock operations including adjustments, transfers and corrections, reports, and downloading the movement history.",
  STAFF: "View products, stock, movement history and reports, and record receipts and issues. Cannot download the movement history, adjust, transfer or correct stock.",
};
