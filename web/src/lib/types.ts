export type Role = "OWNER" | "ADMIN" | "INVENTORY_MANAGER" | "STAFF";
export type MovementType =
  | "OPENING_BALANCE"
  | "RECEIPT"
  | "ISSUE"
  | "ADJUSTMENT"
  | "TRANSFER_OUT"
  | "TRANSFER_IN"
  | "CORRECTION";

export interface Me {
  user: { id: string; email: string; name: string; mustChangePassword: boolean };
  organizations: Array<{ id: string; name: string; role: Role; roleLabel: string }>;
}

export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  unitOfMeasure: string;
  barcode: string | null;
  reorderThreshold: number;
  status: "ACTIVE" | "ARCHIVED";
  categoryId: string | null;
  categoryName: string | null;
  onHand: number;
  isLowStock: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Location {
  id: string;
  name: string;
  code: string;
  active: boolean;
}

export interface Category {
  id: string;
  name: string;
  productCount: number;
}

export interface Movement {
  id: string;
  type: MovementType;
  quantityDelta: number;
  balanceAfter: number;
  reason: string | null;
  reference: string | null;
  transferId: string | null;
  reversesMovementId: string | null;
  createdAt: string;
  productId: string;
  productSku: string;
  productName: string;
  unitOfMeasure: string;
  locationId: string;
  locationName: string;
  locationCode: string;
  recordedById: string;
  recordedByName: string;
}

export interface StockLevelRow {
  productId: string;
  productSku: string;
  productName: string;
  unitOfMeasure: string;
  productStatus: "ACTIVE" | "ARCHIVED";
  reorderThreshold: number;
  locationId: string;
  locationName: string;
  locationCode: string;
  locationActive: boolean;
  quantity: number;
  updatedAt: string;
}

export interface Member {
  membershipId: string;
  userId: string;
  name: string;
  email: string;
  role: Role;
  roleLabel: string;
  mustChangePassword: boolean;
  isCurrentUser: boolean;
  joinedAt?: string;
  deactivated?: boolean;
  canDeactivate?: boolean;
  canReactivate?: boolean;
}

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  OPENING_BALANCE: "Opening balance",
  RECEIPT: "Received",
  ISSUE: "Issued",
  ADJUSTMENT: "Adjustment",
  TRANSFER_OUT: "Transfer out",
  TRANSFER_IN: "Transfer in",
  CORRECTION: "Correction",
};
