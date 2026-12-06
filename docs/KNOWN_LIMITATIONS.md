# Known limitations

Honest list, as of the current build. Items marked **Blocker for public launch** should be fixed or consciously accepted before real customers use TraceStock.

## Security and accounts

- **Blocker for public launch — no HTTPS or deployment yet.** Sessions use `Secure` cookies only in production mode, so production must be served over HTTPS.
- **Blocker for public launch — no independent security review or penetration test.** Automated tests cover tenant isolation and role rules, but they are not a substitute for an external review.
- No multi-factor authentication.
- Passwords for accounts that have moved to Firebase are checked by Firebase. Accounts still on the old database password move to Firebase on their first correct sign-in. A reset request on an account still on the database password ends that password immediately. Reset emails use Firebase's own reset page, which cannot be branded. Firebase keeps the email addresses of accounts it holds, so the privacy notice must say so. Reset emails have been received in a Gmail inbox. Other email providers have not been tested, and reset emails may land in spam.
- No login audit trail: failed and successful sign-ins are not recorded.
- Registration and password reset say whether an email has an account, by design, so the person knows what to do next. This reveals which email addresses are registered, so rate limits matter. Adding a team member by email stays neutral and does not reveal this.
- Rate limits are per client address. Behind a shared proxy they may be too strict or too loose unless `TRUST_PROXY` is configured correctly.
- Sessions have a fixed lifetime (default 8 hours). There is no "remember this device" option and no way to see or revoke other sessions individually.
- Dependency audit is manual (`pnpm audit --prod`); no scheduled scanning yet.

## Inventory behaviour

- **Stock count sessions and reconciliation are not implemented.** Physical counts are recorded as adjustments with a reason.
- **No batches, expiry dates, serial numbers, or regulated traceability.** These need a defined workflow first.
- **No inventory valuation or costs.**
- **Idempotency keys are not implemented.** If a network failure happens after the server records a movement but before the browser shows the result, retrying the save will record it again. Check the history before retrying.
- Corrections are allowed once per movement, and transfer legs cannot be corrected one at a time; reverse a transfer by recording the opposite transfer.
- Balances cannot go negative. Stock that was received without a record (for example, a first delivery before opening balances were entered) must be entered as an opening balance or a receipt first.
- Opening balances are allowed once per product and location.
- Units of measure are text labels; quantities of different units are not converted. The stock-levels summary adds numbers as they are, so use the location filter when units differ.
- Archived products cannot be moved until restored, and locations with stock cannot be deactivated.

## Performance and scale

- **Product list filtering is done in the server's memory.** It is fine for hundreds to a few thousand products per organization, but has not been load-tested. Large catalogues need database-side filtering.
- Movement history is paged (25 per page). CSV exports are limited to 50,000 rows.
- Concurrency is protected by row locks in PostgreSQL. Two simultaneous operations on the same product and location run one after the other. This was tested with 12 simultaneous requests on one product; no load test beyond that has been run.
- No caching layer; each page reads current data.

## Dates and time

- Filter dates and CSV dates use UTC. A movement recorded late in the evening local time may appear on the next UTC day.
- Date display uses the browser's time zone.

## User interface

- The layout is responsive by design but has not been checked on real phones or tablets (see the manual checklist, item M19).
- Accessibility: keyboard focus and labels are in place, but no automated accessibility audit (for example axe) has been run. Screen-reader use has not been tested.
- Browser support was tested only with Google Chrome on macOS.
- Errors are shown per form, not in a central log for users.
- No notifications inside the app or by email.

## Operations

- The development database runs on your Mac and is not highly available. If the Mac sleeps or the database stops, TraceStock stops.
- Backups are manual scripts. There is no automatic schedule yet.
- Restore has been tested locally only.
- The application has no built-in metrics dashboard or alerting.
- Only one application instance has been run. There is no load balancer configuration.

## Not built

Email notifications, invitations by email, password reset by email, purchasing, sales, invoices, barcode scanning hardware integration, mobile apps, integrations with accounting or e-commerce systems, multi-currency, multi-language interface (English / British spelling only), platform-wide administrator console, data import from spreadsheets, data export of all data in one file for portability (only movement and stock CSVs exist).
