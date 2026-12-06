# Deployment

TraceStock is live at https://tracestock-44wb.onrender.com on free hosting: Render (application), Neon (PostgreSQL) and Firebase Authentication (password reset emails). This guide covers local setup, the production setup that is now in use, and the checks to repeat after a change. Nothing here creates accounts, buys domains or enables paid services; those steps need your approval.

## Local setup (verified on this Mac)

Requirements: Node.js 22.12 or newer (Node 24 used), pnpm, PostgreSQL 14 or newer (PostgreSQL 18 used).

### 1. Database

This project uses its own PostgreSQL cluster so it never touches other databases on your Mac. Create it once:

```bash
mkdir -p ~/TraceStock-db && openssl rand -hex 24 > ~/TraceStock-db/.dbpass && chmod 600 ~/TraceStock-db/.dbpass
LC_ALL=C LANG=C initdb -D ~/TraceStock-db/pgdata -U tracestock --pwfile=~/TraceStock-db/.dbpass -E UTF8 --locale=C --auth-local=scram-sha-256 --auth-host=scram-sha-256
LC_ALL=C LANG=C pg_ctl -D ~/TraceStock-db/pgdata -o "-p 55432 -k $HOME/TraceStock-db" -l ~/TraceStock-db/server.log -w start
```

Create the two databases (the password is read from the file, not typed into the command):

```bash
export PGPASSWORD=$(cat ~/TraceStock-db/.dbpass)
psql -h 127.0.0.1 -p 55432 -U tracestock -d postgres -c "create database tracestock_dev;"
psql -h 127.0.0.1 -p 55432 -U tracestock -d postgres -c "create database tracestock_test;"
```

Stop the database later with `pg_ctl -D ~/TraceStock-db/pgdata stop`.

### 2. Configuration

Create `server/.env` from `server/.env.example`, and `server/.env.test` from `server/.env.test.example`. Put the password from `~/TraceStock-db/.dbpass` into `DATABASE_URL`. Never paste real secrets into documents or chat.

### 3. Install, migrate, seed

```bash
pnpm install
pnpm db:migrate        # applies both migrations to tracestock_dev
pnpm db:seed           # demo organization; prints a generated password once
```

For the test database: `cd server && DATABASE_URL="<the test URL>" pnpm exec prisma migrate deploy`.

### 4. Run

```bash
pnpm dev               # starts the API (port 4000) and the web app (port 5173)
```

Open **http://127.0.0.1:5173**. Health check: `curl http://127.0.0.1:4000/api/health`.

## Production (live)

### Hosting options to compare before choosing

Pricing and free-tier limits change, so verify the current official pages before deciding. Questions to answer for each option:

- Can it run a Node.js process and connect to PostgreSQL privately?
- Does its managed PostgreSQL include automated backups, and how long are they kept?
- Free-tier limits: database size, bandwidth, sleep after inactivity (cold starts), and whether the free database expires.
- Where is the data stored geographically? (Relevant for your customers.)
- What does it cost when usage grows?

I have not checked live pricing or policies in this build, so no provider is recommended with specific figures yet.

### Build

```bash
pnpm build             # compiles the API to server/dist and builds the web app to web/dist
```

### Environment variables (names only)

| Variable | Where | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | server | PostgreSQL connection string. Secret. |
| `NODE_ENV` | server | Set to `production`. Enables secure cookies and the HTTPS upgrade policy. |
| `PORT` | server | Port the API listens on (the host may set this). |
| `SESSION_TTL_HOURS` | server | Session lifetime, default 8. |
| `WEB_DIST_DIR` | server | Folder with the built web app (default `web/dist`). |
| `TRUST_PROXY` | server | `true` only behind your own reverse proxy. On Render it is `true`. |
| `APP_URL` | server | Public address of the app, for example `https://tracestock-44wb.onrender.com`. Firebase's reset page uses it for its Continue button. The domain must also be listed under Authorized domains in Firebase. |
| `FIREBASE_WEB_API_KEY` | server | Firebase Web API key, used to send reset emails. Secret-like; keep it in the host's dashboard. |
| `FIREBASE_SERVICE_ACCOUNT_BASE64` | server | Firebase service account key as one line of base64. Secret. Password reset is off unless both Firebase settings are set. |
| `DEMO_PASSWORD`, `ALLOW_DEMO_SEED` | seeding only | Demo data in production is refused unless `ALLOW_DEMO_SEED=true`. Avoid in production. |

### Steps for a first production deployment (done for the live site; repeat for a new environment)

1. Provision a PostgreSQL database that is reachable only from the application (private network or allow-list).
2. Set the environment variables above on the host. Do not commit them.
3. Run `pnpm db:migrate` against the production database.
4. Start the server with `pnpm start` (runs `node dist/index.js`) behind HTTPS.
5. Create the first owner account through the registration page, then **do not** run the demo seed.
6. Run the live smoke-test checklist below.
7. Take a first backup (see `OWNER_OPERATIONS_GUIDE.md`) and test a restore into a scratch database.

### Live smoke test checklist

- [ ] `GET /api/health` returns `ok` over HTTPS.
- [ ] Sign-in page loads; no browser console errors about blocked resources.
- [ ] Register, sign out, sign back in.
- [ ] Add a product, receive stock, issue stock, view history.
- [ ] Response headers include Content-Security-Policy and HSTS (if your host adds it).
- [ ] Database is not reachable from the internet.

## Rollback

Keep the previous `server/dist` and `web/dist` folders until the new release passes the smoke test. Database migrations in this project are additive; do not reverse them by hand. If a release goes wrong, restore the previous build and, if data was damaged, restore the most recent backup into a new database and point the application at it after checking it.

---

## Zero-cost hosting (in use)

Goal: run TraceStock for no cost, using free tiers only. Free tiers change and have limits, so check each provider's current terms regularly. The points below are the ones the live site relies on, not verified prices.

| Part | Service | What the free tier means for us (verify before relying on it) |
| --- | --- | --- |
| Application (API and web app) | Render, free web service, defined in `render.yaml` | The service sleeps after a period with no traffic, so the first visit after a quiet spell is slow. It has limited monthly compute hours. |
| Database (PostgreSQL) | Neon, free tier | The database pauses after a period of no use and wakes on the next request. Storage is capped. Render's own free database is not used, because it expires. |
| Password reset emails | Firebase Authentication, free plan (planned) | Firebase sends the reset email and checks one-time links. Our own password system stays in place, so account passwords are not moved to Firebase. A daily email limit applies. |
| Source code and checks | GitHub (repository and Actions) | Free for this project. Check the Actions minutes allowance for private repositories. |

### How it was set up (all three services are created and in use)

1. **Render:** create an account, connect the GitHub repository, and create a Blueprint from `render.yaml`. Add `DATABASE_URL` as a secret in the Render dashboard.
2. **Neon:** create a free project and database, then copy its connection string. Neon requires SSL, so the string should end with `?sslmode=require`. Paste it into Render as `DATABASE_URL`. Do not store it in the repository.
3. **Firebase:** create a project on the free plan, turn on the Email/Password sign-in method, and note the Web API key. Put the Web API key in Render as `FIREBASE_WEB_API_KEY`. Create a service account key (Project settings → Service accounts → Generate new private key), turn the downloaded file into one line of base64 text, and put it in Render as `FIREBASE_SERVICE_ACCOUNT_BASE64`. Keep the downloaded file out of the project.
4. **First owner account:** after the first deploy, register the owner account through the sign-up page. Do not run the demo seed in production.
5. **Check:** open `/api/health` on the live address, sign in, and run the main flows.

### Things to remember at launch

- Free hosting is not production-grade availability, and no uptime is promised.
- Back up the Neon database regularly. The backup scripts in `scripts/` use the same connection string, and a restore has to be tested.
- Schedule `pnpm db:prune-keys` once a day, for example with a free external scheduler that calls a protected endpoint. This is not built yet.

