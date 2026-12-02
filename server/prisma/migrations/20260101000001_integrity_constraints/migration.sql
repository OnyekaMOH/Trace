-- TraceStock integrity constraints that Prisma's schema language cannot express.
-- Applied after the generated init migration. Do not remove or reorder.

-- 1. Tenant isolation: a row can only reference rows from the SAME organization.
ALTER TABLE "Product"
  ADD CONSTRAINT "Product_category_same_org_fk"
  FOREIGN KEY ("organizationId", "categoryId") REFERENCES "Category" ("organizationId", "id");

ALTER TABLE "StockLevel"
  ADD CONSTRAINT "StockLevel_product_same_org_fk"
  FOREIGN KEY ("organizationId", "productId") REFERENCES "Product" ("organizationId", "id"),
  ADD CONSTRAINT "StockLevel_location_same_org_fk"
  FOREIGN KEY ("organizationId", "locationId") REFERENCES "Location" ("organizationId", "id");

ALTER TABLE "StockMovement"
  ADD CONSTRAINT "StockMovement_product_same_org_fk"
  FOREIGN KEY ("organizationId", "productId") REFERENCES "Product" ("organizationId", "id"),
  ADD CONSTRAINT "StockMovement_location_same_org_fk"
  FOREIGN KEY ("organizationId", "locationId") REFERENCES "Location" ("organizationId", "id"),
  ADD CONSTRAINT "StockMovement_reverses_same_org_fk"
  FOREIGN KEY ("organizationId", "reversesMovementId") REFERENCES "StockMovement" ("organizationId", "id");

-- 2. Balance and value rules enforced by the database itself.
ALTER TABLE "StockLevel"
  ADD CONSTRAINT "StockLevel_quantity_nonnegative" CHECK ("quantity" >= 0);

ALTER TABLE "StockMovement"
  ADD CONSTRAINT "StockMovement_delta_nonzero" CHECK ("quantityDelta" <> 0),
  ADD CONSTRAINT "StockMovement_balance_nonnegative" CHECK ("balanceAfter" >= 0);

ALTER TABLE "Product"
  ADD CONSTRAINT "Product_reorder_threshold_nonnegative" CHECK ("reorderThreshold" >= 0);

-- 3. Append-only history. Ledger rows and audit events can be inserted but never changed or removed.
CREATE OR REPLACE FUNCTION tracestock_block_history_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'History is append-only: % on % is not allowed. Record a correction instead.', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'P0001';
END;
$$;

CREATE TRIGGER "StockMovement_append_only"
  BEFORE UPDATE OR DELETE ON "StockMovement"
  FOR EACH ROW EXECUTE FUNCTION tracestock_block_history_change();

CREATE TRIGGER "AuditEvent_append_only"
  BEFORE UPDATE OR DELETE ON "AuditEvent"
  FOR EACH ROW EXECUTE FUNCTION tracestock_block_history_change();
