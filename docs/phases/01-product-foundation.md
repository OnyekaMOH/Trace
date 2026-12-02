# Stage 1 — Product foundation

**Status: implemented and documented.** Tests: not applicable to documents; the code-level checks are in stages 2–8.

## Implemented
- Product scope, audience, out-of-scope list and assumptions (`docs/PRODUCT_OVERVIEW.md`).
- Stack decision with alternatives considered (`docs/TECH_STACK_DECISION.md`).
- Role model and permission matrix (`server/src/auth/rbac.ts`).
- Workspace layout: `server/` (API), `web/` (interface), `e2e/` (browser tests), `scripts/` (backup/restore), `docs/`.
- Strict TypeScript for both packages; ESLint with typescript-eslint and React hooks rules. A Prettier configuration file was added; a Prettier run has not been performed.
- Environment templates: `server/.env.example`, `server/.env.test.example` (placeholders only).

## Files created or changed
`package.json`, `pnpm-workspace.yaml`, `.gitignore`, `docs/*.md`, `server/tsconfig*.json`, `server/eslint.config.js`, `server/.prettierrc.json`, `web/tsconfig.json`, `web/eslint.config.js`, `playwright.config.ts`.

## Dependencies added and why
Server runtime: express 5, helmet, express-rate-limit, zod, Prisma client 7.10.1 with PostgreSQL adapter, pg. Dev: TypeScript 6.0.3, tsx, Prisma CLI 7.10.1 (pinned to match client), Vitest 5, Supertest, ESLint and typescript-eslint. Web: React 19, React Router 7, TanStack Query 5, Vite 8, Tailwind CSS 4. Browser tests: Playwright 1.65.

## Configuration and environment variables (names only)
`DATABASE_URL`, `TEST_DATABASE_URL`, `NODE_ENV`, `PORT`, `SESSION_TTL_HOURS`, `WEB_DIST_DIR`, `TRUST_PROXY`, `DEMO_PASSWORD`, `ALLOW_DEMO_SEED`.

## Commands used
`pnpm install`, `pnpm add …`, `pnpm view …`, `initdb`, `pg_ctl`, `psql` (checks only).

## Issues found and fixed
- The package manager blocked build scripts for Prisma and esbuild; allowed explicitly in `pnpm-workspace.yaml`.
- `prisma` resolved to an 8.0 release candidate; pinned to stable 7.10.1.
- `typescript@latest` resolved to 7.0, which typescript-eslint does not support; pinned to 6.0.3.

## Known issues
None blocking.

## Manual verification
Open `docs/README.md` and follow the index.

## Next stage
Stage 2 — authentication and organizations.
