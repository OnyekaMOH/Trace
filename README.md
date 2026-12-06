# TraceStock

Inventory traceability and accountability for small and medium businesses: what you hold, where it is, what moved, and who recorded it.

**Status:** Live for users at **https://tracestock-44wb.onrender.com**. It runs on free hosting (Render for the app, Neon for the database, Firebase for password reset emails), so it can be slow after a quiet spell. The live site contains no demo accounts or demo stock: create your own organization by registering. See `docs/KNOWN_LIMITATIONS.md` before relying on it for anything important.

## Using the live site

1. Open https://tracestock-44wb.onrender.com and select **Create an account**. You become the owner of the organization you create.
2. Use a Gmail address for password reset emails. Other email providers have not been tested.
3. To forget your password, select **Forgot your password?** on the sign-in page. Reset emails use Firebase's own page to set the new password, and its **Continue** button returns you to sign-in.
4. Check the health of the service at https://tracestock-44wb.onrender.com/api/health.

## Quick start (local)

1. Start the database and configure `server/.env` as described in `docs/DEPLOYMENT.md`.
2. `pnpm install`
3. `pnpm db:migrate`
4. `pnpm db:seed` (demo data; note the password it prints)
5. `pnpm dev`
6. Open http://127.0.0.1:5173

## Commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | API on :4000 and web app on :5173 |
| `pnpm typecheck` | Strict type checks |
| `pnpm test` | Web component tests and server unit and integration tests (server uses the test database only) |
| `pnpm e2e` | Browser journeys (needs the dev servers running and `E2E_DEMO_PASSWORD`) |
| `pnpm build` | Production builds |
| `pnpm db:migrate` | Apply database migrations |
| `pnpm db:seed` | Create fictional demo data |
| `pnpm backup` | Back up the development database to `backups/` |

## Documentation

Start with `docs/README.md`.
