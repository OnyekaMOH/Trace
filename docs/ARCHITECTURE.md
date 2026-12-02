# Architecture

TraceStock is a single web application made of two packages in one pnpm workspace, plus one PostgreSQL database.

```
Browser (React SPA)            Express API (Node.js)                PostgreSQL
web/  -- fetch /api --------->  server/src/app.ts  ---- Prisma ---->  tracestock_* database
      (HttpOnly session cookie)   routes/  -> services/ledger.ts       append-only ledger,
                                  auth/    (transactions, row locks)  stock balances, audit
                                  http/    (validation, errors)
```

## Components

| Component | Location | Responsibility |
| --- | --- | --- |
| Web app | `web/src` | Pages for sign-in, organizations, products, stock, movements, reports, team, audit, settings. Calls the API only. |
| API server | `server/src` | Authentication, organization membership and role checks, validation, business rules, audit writes. |
| Stock ledger | `server/src/services/ledger.ts` | The only code that changes stock balances. Runs each change in one transaction with a row lock. |
| Database access | `server/src/db.ts`, `server/prisma/` | Prisma client (with the `pg` adapter) and migrations. |
| Integrity rules | `server/prisma/migrations/*/migration.sql` | Composite foreign keys (same-organization links), CHECK constraints, append-only triggers. |
| Tests | `server/test`, `e2e` | Unit, API + database integration, and browser end-to-end tests. |
| Scripts | `scripts/` | Database backup and restore. |

## Request flow (example: issue stock)

1. The browser sends `POST /api/orgs/:orgId/operations/issue` with the session cookie.
2. `requireAuth` finds the session by the hash of its token and loads the user.
3. `requireMembership` checks that the user belongs to `:orgId`. Non-members receive `404`.
4. `requirePermission("stock:receive_issue")` checks the role matrix.
5. The route validates the body with Zod. The organization id comes from the verified membership, never from the body.
6. `issueStock` opens a database transaction, confirms the product and location belong to the organization, locks the balance row, checks the balance will not go negative, updates the balance, and writes an append-only movement that records the balance after the change.
7. The response contains the saved movement. The web app invalidates cached organization data so every screen refreshes.

## Deployment shape

- Development: Vite dev server on `:5173` proxies `/api` to the API on `:4000`. Same origin, so no CORS is needed.
- Production: `pnpm build` produces `web/dist`. The API serves that folder and the `/api` routes from one origin, behind HTTPS (see `DEPLOYMENT.md`).

## What is deliberately not here

No Redis, message queue, WebSocket server, microservices, or AI services. A single process and a single database are enough for the expected scale, and fewer moving parts means fewer things to operate.
