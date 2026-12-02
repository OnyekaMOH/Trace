#!/bin/bash
# Creates a compressed backup of the TraceStock database.
# Usage: scripts/backup-database.sh [path/to/server/.env] [backup-folder]
# The database URL is read from the .env file; it is never printed.
set -euo pipefail
ENV_FILE="${1:-server/.env}"
OUT_DIR="${2:-backups}"
if [ ! -f "$ENV_FILE" ]; then echo "Env file not found: $ENV_FILE" >&2; exit 1; fi
DB_URL=$(grep '^DATABASE_URL=' "$ENV_FILE" | head -1 | cut -d= -f2- | tr -d '"')
if [ -z "$DB_URL" ]; then echo "DATABASE_URL is not set in $ENV_FILE" >&2; exit 1; fi
mkdir -p "$OUT_DIR"
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
FILE="$OUT_DIR/tracestock-$STAMP.dump"
# Custom format (-Fc) is compressed and restorable selectively with pg_restore.
pg_dump --format=custom --no-owner --no-privileges --dbname="${DB_URL%%\?*}" --file="$FILE"
echo "Backup written: $FILE ($(du -h "$FILE" | cut -f1))"
echo "Verify it can be read: pg_restore --list \"$FILE\" > /dev/null && echo readable"
