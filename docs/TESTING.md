# Testing

## Automated tests

| Suite | Command | What it covers | Latest result |
| --- | --- | --- | --- |
| Type checks | `pnpm typecheck` | Strict TypeScript for server and web | Passed (server and web, TypeScript 6.0.3) |
| Lint | `pnpm --filter tracestock-server exec eslint src test` and `pnpm --filter tracestock-web lint` | ESLint with typescript-eslint and React hooks rules | Passed, zero warnings |
| Server tests | `pnpm test` | 67 tests in 4 files (see below) | **67 of 67 passed** |
| Browser tests | `E2E_DEMO_PASSWORD=… pnpm exec playwright test` | 6 critical journeys in Google Chrome against the running dev servers | **6 of 6 passed** |
| Production build | `pnpm build` | Compiles the server and builds the web app | Passed |

Server test files:

- `test/unit/rbac-and-csv.test.ts` — permission matrix, owner-only role rules, CSV formula safety, password hashing.
- `test/integration/tenancy-and-auth.test.ts` — sign-in, session expiry and logout, cookie flags, password hash not returned, and cross-organization isolation (organization A cannot reach organization B's products, stock, movements, reports, members, audit or categories; database refuses cross-organization stock rows).
- `test/integration/rbac-and-members.test.ts` — what each role may and may not do on the server; administrator cannot create or change owners; the last owner is protected; removed members lose access immediately; temporary passwords force a change.
- `test/integration/ledger.test.ts` — balance arithmetic, insufficient-stock refusal, concurrent issues (12 simultaneous requests for 5 units produce exactly 5 successes), simultaneous opening balances, adjustments and reasons, transfers, corrections (once only, compensating entries), database refusal to change or delete ledger and audit rows, movement filters, low-stock report.

Browser journeys (`e2e/critical-journeys.spec.ts`): sign-in and dashboard; product search and detail; over-issue refused with a clear message; valid issue recorded and found in history; low-stock list; sign-out blocks the dashboard.

### How the tests reach the database

Integration tests use the separate database `tracestock_test` (configuration in `server/.env.test`). The test setup refuses to run against any database whose name does not end in `_test`, and it empties the test tables before each suite. Development data is never touched by `pnpm test`.

### Commands

```bash
pnpm install                       # once, from the project root
pnpm typecheck
pnpm test                          # server tests (uses server/.env.test)
pnpm build
```

## Manual test checklist

Use the demo data (`pnpm db:seed`) or your own test organization. Do not use real customer data for testing.

Status column: **Ran** = I executed this scenario and it passed. **To run** = yours to run. Nothing is marked "Ran" unless it was executed.

| # | Scenario | Steps | Expected | Status |
| --- | --- | --- | --- | --- |
| M1 | Sign in | Open `http://127.0.0.1:5173/login`, sign in as the demo owner | Dashboard with metrics | Ran (browser test) |
| M2 | Wrong password | Enter a wrong password | Generic "Email or password is incorrect." | To run |
| M3 | Register | Register with a new email and organization | Organization list, then dashboard | To run |
| M4 | Add product | Products → Add product, fill SKU, name, unit, threshold 5 | Product saved; appears in list | To run |
| M5 | Duplicate SKU | Add a product with an existing SKU | Message that the SKU already exists | To run |
| M6 | Receive stock | Record receipt 10 at Ring Road warehouse, reference PO-TEST | Success message with new balance | To run |
| M7 | Issue within stock | Issue 1 of an item with stock | Success; balance drops by 1 | Ran (browser test) |
| M8 | Insufficient stock | Issue 999999 | "Not enough stock…" with available quantity; nothing recorded | Ran (browser test) |
| M9 | Adjustment without reason | Adjust with empty reason | Field error; nothing recorded | To run |
| M10 | Transfer | Move 2 units from Ring Road warehouse to Sapele Road shop | Two movements; total unchanged | To run |
| M11 | Correction | Movement history → Correct a movement, enter reason | New correction row; original unchanged; second correction refused | To run |
| M12 | Low stock | Set threshold above on-hand quantity | Product appears on Low stock and on the dashboard | To run |
| M13 | CSV export | Reports → Download movement CSV | File opens; formulas are not executed | To run |
| M14 | Role: staff | Add a Staff member; sign in as them; try Adjust | Adjust page shows "Your role does not allow this operation"; API returns 403 | To run |
| M15 | Tenant isolation | Register a second organization; sign in there; use a product URL from the first | "Products not found" style message; no data shown | To run |
| M16 | Removed member | Remove a member; they refresh the page | Access ends; dashboard shows sign-in | To run |
| M17 | Session expiry | Set `SESSION_TTL_HOURS=0.01` locally, wait, refresh | Sign-in page | To run |
| M18 | Sign out | Sign out | Sign-in page; back button does not show data | Ran (browser test) |
| M19 | Mobile layout | Open on a phone-width window (≈390 px) | Menu button opens navigation; tables scroll sideways inside their box | To run |
| M20 | Keyboard use | Tab through the sign-in form | Visible focus outline; form submits with Enter | To run |

## Concurrency test by hand (optional)

Open the issue page in two browser windows for the same product and location, with stock equal to 1. Submit both at the same time. Exactly one should succeed; the other should report insufficient stock. The automated concurrency test already covers this.

## Diagnosing failures

- Tests cannot connect: check PostgreSQL is running (`pg_isready -h 127.0.0.1 -p 55432`) and that `server/.env.test` is correct.
- "Refusing to run tests": the test database name must end in `_test`.
- Browser test says "Set E2E_DEMO_PASSWORD": pass the password printed by `pnpm db:seed`, for example `E2E_DEMO_PASSWORD=… pnpm exec playwright test`.
- Failing screenshots and error context are written to `test-results/` in the project root.

## Web unit and component tests

Run with `pnpm --filter tracestock-web test` (or `pnpm test` from the root, which runs both packages).

- Tools: Vitest, React Testing Library and jsdom. They run in a fake browser and never call the server; each test replaces `fetch`.
- Files: `web/src/**/*.test.{ts,tsx}`. Shared setup is in `web/src/test/`.
- Covered: form field labelling and error association, the confirmation dialog, the searchable product picker (server search, keyboard and mouse selection, Escape), back-navigation fallback, page titles, and the dashboard's metric markup.

## Server integration tests for product listing

`server/test/integration/products-listing.test.ts` covers database paging (totals, page counts, no overlap between pages), on-hand values on each page, name search, the page-size limit, and the low-stock filter. These run against the test database like the other integration tests.
