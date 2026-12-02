# Stage 7 — Frontend experience

**Status: implemented; type-checked, linted, built, and exercised in Chrome for the critical journeys. Responsive and accessibility audits not yet run.**

## Implemented
- Pages for every area in the brief: sign-in, registration, organizations, dashboard, products (list, new, detail, edit), stock levels, operations (receive, issue, adjust, opening balance, transfer), movement history with correction, low stock, reports, locations, categories, team & roles, audit log, settings.
- Loading, empty, success and error states on each page; server field errors shown next to inputs.
- Navigation hides items the role cannot use (convenience only; the server enforces permissions).
- Sign-out clears all cached data.
- Mobile menu button, skip link, visible focus outline, labelled form fields.

## Bugs found and fixed during the stage
- Three React effects were resetting state (operations form, product form, settings). Replaced with keyed forms and derived state; lint now passes with zero warnings.
- Stale operation-form values when switching between operation types: resolved by remounting the form for each type.
- Product save navigated to a wrong relative path; now absolute.
- Cross-page circular import (`App` ↔ `Settings`) removed by moving the session query into `lib/me.ts`.

## Tests run and actual results
- `tsc --noEmit` for web: passed.
- `eslint src --max-warnings=0` for web: passed.
- `vite build`: passed (95 modules; ~370 kB JavaScript, ~110 kB gzipped).
- Playwright in Google Chrome: **6 of 6 passed** (`e2e/critical-journeys.spec.ts`).

## Not yet verified
Phone and tablet layouts (manual checklist M19); automated accessibility audit; screen readers; browsers other than Chrome.

## Files
`web/src/**`, `web/index.html`, `web/vite.config.ts`, `web/eslint.config.js`.

## Next stage
Stage 8 — quality, security and reliability.
