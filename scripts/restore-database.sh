#!/bin/bash
# Restores a TraceStock backup INTO A NEW, EMPTY DATABASE. It never overwrites an existing database.
# Usage: scripts/restore-database.sh <backup.dump> <target-database-url>
# Example target: postgresql://user:pass@localhost:5432/tracestock_restore_check
set -euo pipefail
DUMP="${1:?Usage: restore-database.sh <backup.dump> <target-database-url>}"
TARGET="${2:?Give the target database URL (must be a new, empty database)}"
if [ ! -f "$DUMP" ]; then echo "Backup not found: $DUMP" >&2; exit 1; fi
TABLES=$(psql "${TARGET%%\?*}" -Atc "select count(*) from information_schema.tables where table_schema='public'" 2>/dev/null || echo "unreachable")
if [ "$TABLES" = "unreachable" ]; then echo "Cannot connect to the target database. Create it first." >&2; exit 1; fi
if [ "$TABLES" != "0" ]; then echo "Target already has $TABLES tables. Refusing to restore into a non-empty database." >&2; exit 1; fi
pg_restore --no-owner --no-privileges --dbname="${TARGET%%\?*}" "$DUMP"
echo "Restore complete. Point a test copy of DATABASE_URL at the target and run the smoke test before any production switch."
