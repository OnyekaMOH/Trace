# Stage 5 — Accountability and audit

**Status: implemented and tested (automated).**

## Implemented
- Audit events (append-only, enforced by a database trigger) for: organization renamed, member added, role changed, member removed, product created/updated/archived/restored, category created/renamed/deleted, location created/updated.
- Each event records actor, action, target type and id, human-readable summary and timestamp.
- Stock history lives in the ledger (stage 4), kept separate from audit events, as the brief requires.
- Audit log page for owners and administrators, paged.
- No passwords, tokens or unnecessary personal data in audit records (members are recorded by email, the only identifier shown).

## Files
`server/src/audit.ts`, `server/src/routes/org.ts` (audit endpoint), `web/src/pages/Audit.tsx`.

## Tests run and actual results
- `ledger.test.ts`: database refuses to delete audit events — **passed**.
- `rbac-and-members.test.ts`: inventory managers cannot read the audit log; owners and administrators can — **passed**.

## Known limitations
Sign-in events are not audited (see KNOWN_LIMITATIONS). Users are never deleted by the application, so audit names remain resolvable.

## Manual verification
Change a role in Team & roles, then open Audit log and confirm the entry.

## Next stage
Stage 6 — stock control and reporting.
