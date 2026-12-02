# Stage 6 — Stock control and reporting

**Status: implemented and tested (automated and browser).**

## Implemented
- Stock levels by product and location, filterable by location, with CSV export.
- Low-stock list (products below threshold, largest shortfall first), also on the dashboard.
- Dashboard metrics from the database: active products, low-stock count, active locations, total units (mixed units added as numbers, noted in the UI), movements in the last 7 days, recent movements.
- Movement report with date range (UTC), product/location/type/person filters, CSV export (spreadsheet-formula safe, BOM for Excel).

## Not implemented
Stock count sessions and reconciliation; valuation (no cost data). Physical counts are recorded as adjustments.

## Files
`server/src/routes/reports.ts`, `server/src/routes/org.ts` (dashboard), `web/src/pages/Dashboard.tsx`, `LowStock.tsx`, `Reports.tsx`.

## Tests run and actual results
- `ledger.test.ts`: low-stock report reflects stored data before and after a receipt — **passed**.
- `rbac-and-csv.test.ts`: CSV quoting, formula neutralisation, header and line endings — **passed**.
- Live API smoke test against the running server: dashboard metrics, low-stock rows and an insufficient-stock refusal returned the expected values.
- Browser: low-stock page — **passed**.

## Known limitations
Date filters use UTC. CSV exports limited to 50,000 movement rows.

## Manual verification
Reports → download both CSVs and open them in a spreadsheet; confirm figures match Stock levels.

## Next stage
Stage 7 — frontend experience.
