# Stage 9 — Deployment preparation

**Status: prepared locally; not deployed. No hosting, domain or paid service has been chosen or enabled.**

## Prepared
- Production build: `pnpm build` (server compiles to `server/dist`, web to `web/dist`); verified.
- Production start: `pnpm start`; verified locally in production mode against the built web app.
- Environment variable reference (`docs/DEPLOYMENT.md`).
- Migration instructions: `pnpm db:migrate` (deploy mode, additive); the integrity migration documented.
- Seed instructions with production refusal (`ALLOW_DEMO_SEED`).
- Backup and restore guidance and scripts (tested locally).
- Live smoke-test checklist (`docs/DEPLOYMENT.md`).
- Production security checklist: `docs/SECURITY.md` and the smoke checklist.

## Not done (needs your decision or approval)
- Choosing a hosting provider. Official pricing and free-tier terms were **not** checked in this build, so no provider or figures are recommended yet.
- Domain, HTTPS certificate, managed PostgreSQL, backups schedule, email service.
- Public deployment, DNS changes, exposing any database.

## Files
`docs/DEPLOYMENT.md`, `docs/OWNER_OPERATIONS_GUIDE.md`, `scripts/backup-database.sh`, `scripts/restore-database.sh`, `package.json` scripts.

## Next action
Decide on a hosting option and approve it, then the team can run the smoke checklist on a staging environment.
