# Owner operations guide

For you as the owner and operator of TraceStock. This is about running, protecting and paying for the platform, not about writing code.

## What you are responsible for

- **Where the data lives:** in one PostgreSQL database. Locally, it is the cluster in `~/TraceStock-db/pgdata` on port 55432, with databases `tracestock_dev` (working data) and `tracestock_test` (automated tests only).
- **Backups:** you must take them and test restores (below). The application does not back up itself.
- **Secrets:** the database password and `server/.env`. Keep them out of documents, screenshots and chats.
- **Access:** who has owner or administrator roles inside each organization. Review the team list regularly.
- **Hosting, domain, certificate and cost decisions** if you deploy publicly.
- **Personal data:** TraceStock stores names, email addresses and password hashes of users, plus the stock history they create. You are responsible for how it is used, retained and deleted, and for any privacy notices your jurisdiction requires. TraceStock does not claim compliance with any specific law or standard.

## Starting and stopping locally

```bash
# start the database
LC_ALL=C LANG=C pg_ctl -D ~/TraceStock-db/pgdata -o "-p 55432 -k $HOME/TraceStock-db" -l ~/TraceStock-db/server.log -w start
# stop the database (stops the app's database access; save your work first)
pg_ctl -D ~/TraceStock-db/pgdata stop
# run the application (from the project root)
pnpm dev
```

Check the database is up: `pg_isready -h 127.0.0.1 -p 55432`.

## Configuration

Edit `server/.env` (copy from `.env.example` if missing). Important settings:

- `SESSION_TTL_HOURS` — how long a sign-in lasts (default 8).
- `NODE_ENV` — `development` locally; `production` on a real server (turns on secure cookies).
- `TRUST_PROXY` — leave `false` unless a proxy you control sits in front of TraceStock.

After changing `.env`, restart `pnpm dev` (or the server in production).

## Database changes and migrations

- Apply migrations with `pnpm db:migrate`. It uses "deploy" mode, which applies only new migrations and never resets data.
- Do not run `prisma migrate reset` or drop a database that holds real data. The reset command deletes everything.
- Before any migration on a real database, take a backup.

## Demo accounts and demo data

- Create demo data: `pnpm db:seed` (only if the demo organization does not already exist; it says so if it does).
- The demo owner's password is printed once when the data is created. To choose your own, set `DEMO_PASSWORD` before running the seed.
- Demo data is fictional. Do not add real customer records to demo organizations.
- To reset demo data safely: stop the app, back up the database (below), drop only `tracestock_dev` and recreate it with `CREATE DATABASE`, run `pnpm db:migrate`, then `pnpm db:seed`. This deletes all data in `tracestock_dev`; it does not touch `tracestock_test` or real databases.

## Backup

```bash
./scripts/backup-database.sh server/.env ~/TraceStock-backups
```

Creates a compressed file named by UTC date and time. The database URL is read from `.env` and not printed. Keep backups somewhere private and encrypted if possible, because they contain personal data and password hashes.

Recommended schedule once you have real data: daily backups, keep at least 14 days, and one copy stored off the machine that runs the database.

## Restore (test it before you need it)

Restore into a **new, empty** database. The script refuses to restore into a database that already has tables.

```bash
# 1. create an empty database (owner account must have permission to create databases)
psql "postgresql://tracestock:…@127.0.0.1:55432/postgres" -c "create database tracestock_restore_check;"
# 2. restore
./scripts/restore-database.sh ~/TraceStock-backups/tracestock-<date>.dump "postgresql://tracestock:…@127.0.0.1:55432/tracestock_restore_check"
# 3. compare counts with the live database, then drop the check database when satisfied
```

This was tested on this Mac: a backup of the development database was restored into a new database and the counts of products, movements and users matched exactly. Drop the check database afterwards.

## Deploying an update without Git or GitHub

1. Make a backup of the database.
2. Copy the new project folder to the server (or the new build output, if you build elsewhere).
3. On the server, run `pnpm install --frozen-lockfile`, then `pnpm build`.
4. Run `pnpm db:migrate` (only if there are new migrations).
5. Restart the server process.
6. Run the live smoke test in `DEPLOYMENT.md`.
7. Keep the previous build folder until the smoke test passes.

## Roles and permissions (reference)

Enforced on the server for every request. The matrix is in `server/src/auth/rbac.ts` and summarized in `USER_GUIDE.md`.

## Monitoring

- Health: `GET /api/health` (200 means the API can reach the database).
- Logs: the server prints the route and error type for unexpected errors. It does not log passwords, tokens or request bodies.
- Check the audit log periodically for unexpected member or organization changes.

## Costs that may arise as usage grows

These are categories, not quotes. Check current official pricing before you commit.

- **Hosting** for the Node.js application (may have free tiers with sleep after inactivity; those are not suitable for daily business use without checking the limits).
- **Managed PostgreSQL** (storage, connections, backup retention; free tiers often have size or time limits).
- **Backup storage** (grows with the size and history of the database).
- **Bandwidth** (small for this application; CSV exports of large histories are the largest transfers).
- **Domain and HTTPS certificate** (often low cost or free, but a domain is a recurring cost).
- **Future email service** if you add invitations or password reset (not in this build).

Storage grows with the number of movements. Each movement is one small row, so growth is slow, but plan backups accordingly.

## Responsibilities that remain yours

- Choosing and paying for hosting; security of the server and database; HTTPS; backups and restore tests.
- Account management and removing people who leave.
- Legal basis, privacy notices, retention and deletion requests for personal data.
- Applying updates, including dependency updates (`pnpm audit`).
- Any industry-specific traceability or regulatory requirement — TraceStock does not provide these.

## Known limitations

See `KNOWN_LIMITATIONS.md`. Read it before relying on TraceStock for anything important.
