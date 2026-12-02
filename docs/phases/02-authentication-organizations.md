# Stage 2 — Authentication and organizations

**Status: implemented and tested (automated).**

## Implemented
- Registration (creates user, organization and owner membership in one transaction), sign-in, sign-out, current-user endpoint, change password (signs out other sessions).
- scrypt password hashing; passwords 10–200 characters.
- Opaque session tokens in HttpOnly SameSite=Lax cookies; only SHA-256 hashes stored; expiry enforced on every request.
- Organization creation and switching; membership checks on every organization route; non-members get 404.
- Team management: add members (temporary password for new emails), change role, remove member, owner protections.
- Password reset by email: **not implemented** (no email service). Documented as a later requirement.

## Files
`server/src/auth/*`, `server/src/routes/auth.ts`, `server/src/routes/org.ts`, `server/src/app.ts`, `web/src/pages/Login.tsx`, `Register.tsx`, `Organizations.tsx`, `Settings.tsx`, `Members.tsx`, `web/src/App.tsx`, `web/src/components/AppShell.tsx`.

## Tests run and actual results
- `pnpm test` (67 tests total, including this stage): **all passed**. Relevant files: `tenancy-and-auth.test.ts`, `rbac-and-members.test.ts`.
- Browser: sign-in, sign-out verified in Chrome (`e2e/critical-journeys.spec.ts`): **passed**.

## Known issues and limitations
Registration and add-member reveal whether an email exists. No login audit trail. No MFA.

## Manual verification
Sign in as the demo owner; open Team & roles; add a Staff member with a temporary password; sign in as them; confirm the forced password change banner.

## Next stage
Stage 3 — inventory catalogue.
