# Stage 4 — Stock movement ledger

**Status: implemented and tested (automated, including concurrency).**

## Implemented
- Opening balance (once per product and location), receipt, issue, adjustment (mandatory reason), transfer (two linked movements), correction (compensating movement, once per original).
- Each change runs in one transaction. The balance row is locked (`SELECT … FOR UPDATE`) before reading. Transfers lock both rows in a fixed order to avoid deadlocks.
- Balances cannot go negative (application check plus database CHECK constraint).
- Movements are append-only: database triggers reject `UPDATE` and `DELETE`.
- Each movement records product, location, type, signed change, balance after, reason, reference, transfer id, correction link, who recorded it and when.

## Files
`server/src/services/ledger.ts`, `server/src/services/movements.ts`, `server/src/routes/stock.ts`, `server/prisma/migrations/20260101000001_integrity_constraints/migration.sql`, `web/src/pages/Operations.tsx`, `Movements.tsx`, `StockLevels.tsx`.

## Tests run and actual results
- `test/integration/ledger.test.ts` (19 tests): **all passed**, including:
  - 12 simultaneous issues against 5 units → exactly 5 succeed, balance ends at 0.
  - Simultaneous opening balances → exactly one recorded.
  - Ledger sums equal stored balances after each scenario.
  - Database refuses to update or delete ledger rows.
- Browser: refused over-issue and valid issue appearing in history: **passed**.

## Bugs found and fixed during the stage
- Operation-level test database configuration was made explicit (see stage 8 for the test-environment fix).
- Two simultaneous corrections of the same movement: the second would hit the database unique constraint and surface as a 500. Now mapped to a 409 conflict. Not separately tested.

## Known limitations
No idempotency keys (a retried request after a network failure can record twice). No stock count sessions. Corrections are once-only and cannot correct transfer legs individually.

## Manual verification
Record opening balance, receipt, issue beyond stock, transfer, adjustment, then correct one movement in Movement history.

## Next stage
Stage 5 — accountability and audit.
