# Technology Stack Decision

## Selected stack

| Layer | Choice | Why |
| --- | --- | --- |
| Language | TypeScript (strict mode) across frontend and backend | One language, type checking catches mistakes in stock arithmetic and API contracts early |
| Frontend | React + Vite | Mature, fast local development, simple static build |
| Styling | Tailwind CSS v4 | Consistent spacing and colours without a large component framework |
| Routing | React Router | Standard for single-page apps with nested organization routes |
| Server state | TanStack Query | Caching, loading and error states, cache clearing on sign-out |
| Backend | Node.js + Express 5 | Simple, well understood, easy to host anywhere |
| Validation | Zod | One validation style for request bodies, query strings and environment variables |
| Database | PostgreSQL | Transactions, row locks and CHECK/foreign-key constraints are what inventory integrity needs |
| ORM | Prisma 7 (with the `pg` driver adapter) | Typed queries and migrations; raw SQL is used where row locks and database constraints are needed |
| Authentication | Server-side sessions in an HttpOnly cookie; only a SHA-256 hash of the token is stored | JavaScript never sees the session token; sessions can be revoked immediately |
| Password hashing | Node's built-in scrypt | No native build step; memory-hard hashing |
| Security headers | helmet; rate limiting with express-rate-limit | Common, well-maintained middleware |
| Tests | Vitest + Supertest (API and database), Vitest for business rules | Runs against a real PostgreSQL database, which is needed to test row locks and concurrency |
| Code quality | ESLint (typescript-eslint), Prettier, `tsc --noEmit` | Standard checks |
| Package manager | pnpm (workspace with `server` and `web`) | Fast, disk efficient |

## Options considered

- **Next.js full-stack:** would also work, but splits concerns less clearly for a team that is learning and makes database-level concurrency control harder to see.
- **Supabase / Firebase as backend:** faster to start, but adds a hosted dependency with its own pricing and data-access model, and makes tenant isolation rules live partly outside the code.
- **JWT access tokens in browser storage:** rejected. Stored tokens can be read by injected scripts and cannot be revoked instantly without extra infrastructure.
- **Redis, queues, WebSockets, microservices:** not needed for this scale. Not added.
- **Docker Compose:** not used. Docker is not installed on the development Mac, and a local PostgreSQL cluster is enough.

## Version notes

- Prisma CLI and client are pinned to the same stable 7.x line. The Prisma 8 release candidate is not used.
- Versions are recorded in each `package.json` and `pnpm-lock.yaml` once installed.
