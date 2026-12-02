# Stage 3 — Inventory catalogue

**Status: implemented and tested (automated and browser).**

## Implemented
- Categories (create, rename, delete when unused).
- Products: SKU (unique per organization, stored upper-case), name, description, unit of measure, barcode (unique per organization), reorder threshold, category, active/archived status.
- Locations: name, code (unique), active/inactive; deactivation blocked while stock remains.
- Product list with search (name, SKU, barcode), status and category filters, low-stock filter, pagination.
- Product detail: summary, stock by location, recent movements.

## Files
`server/src/routes/catalog.ts`, `server/src/services/stock-queries.ts`, `web/src/pages/Products.tsx`, `ProductForm.tsx`, `ProductDetail.tsx`, `Locations.tsx`, `Categories.tsx`.

## Tests run and actual results
- Covered by `tenancy-and-auth.test.ts` (cross-organization product and category access refused) and `rbac-and-members.test.ts` (staff cannot create products or locations): **passed**.
- Browser: product search and detail: **passed**.

## Bugs found and fixed during the stage
- PATCH requests could silently reset absent fields because of Zod defaults and transforms. Fixed by removing defaults from the update shape and normalising only supplied fields.
- Duplicate SKU or barcode is caught by the database unique constraint and returned as a 409 message. This path is not covered by a dedicated automated test yet.

## Known limitations
Product list filtering happens in server memory (fine for typical sizes; not load-tested). No barcode scanning hardware integration.

## Manual verification
Products → Add product (duplicate SKU should be refused); Products → open an item → Edit → set status Archived; confirm it cannot receive stock.

## Next stage
Stage 4 — stock movement ledger.
