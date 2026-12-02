# Stage 8 — Quality, security and reliability

**Status: implemented; core checks run and passing. Penetration test and accessibility audit not done.**

## Implemented
- Server input validation (Zod) on every body, query and route parameter.
- Authentication and authorization on every route; tenant isolation enforced in code and by database composite keys.
- Password hashing (scrypt), session token hashing, HttpOnly cookies, rate limits on sign-in and API.
- helmet: Content-Security-Policy, nosniff, frame denial, no `X-Powered-By`.
- Safe errors: no stack traces or database messages in responses; server logs record type and route only.
- Database constraints and indexes (see `docs/DATABASE.md`).
- Health endpoint: `GET /api/health`.
- Backup and restore scripts, with restore tested (see below).

## Tests run and actual results
- Server: `pnpm test` — **67 of 67 passed**.
- Server type check and lint — **passed**.
- Browser journeys — **6 of 6 passed**.
- Production-mode server smoke: serves the built app with the expected security headers; health returns ok.
- Bundle secret scan: no database URL, password hash or secret string found in `web/dist`.
- Backup and restore: a backup of `tracestock_dev` (40 KB) was restored into a new database; products, movements and users counts matched (5, 13, 1). The scratch database was then dropped.

## Bugs found and fixed during the stage
- Integration tests failed under `pnpm test` with a "client password must be a string" error. The exact cause was not fully isolated; the failure disappeared after loading the test environment inside `vitest.config.ts` (from `.env.test` only) and limiting Vitest to one worker.
- Rate limits blocked the test suite; now disabled only when `NODE_ENV=test`.
- Helmet's HTTPS-upgrade directive would break plain-HTTP local production checks; now applied only in production.
- CSV null cells were unquoted; fixed.

## Not done
Penetration test, independent security review, accessibility audit, load test, backup scheduling. Dependency audit was run: `pnpm audit --prod` reported no known vulnerabilities.

## Next stage
Stage 9 — deployment preparation.
