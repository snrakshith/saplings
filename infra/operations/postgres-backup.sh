#!/usr/bin/env bash
# Use a dedicated login with BYPASSRLS and SELECT on all required tables.
# Supply libpq credentials via PGPASSFILE; never put a password in command arguments.
set -euo pipefail
umask 077
: "${PGHOST:?}" "${PGDATABASE:?}" "${PGUSER:?}" "${BACKUP_DIR:?separate encrypted backup volume required}"
[[ "$(psql -XAtq -v ON_ERROR_STOP=1 -c 'SELECT rolbypassrls OR rolsuper FROM pg_roles WHERE rolname = current_user')" == 't' ]] || { echo 'Backup role must bypass forced RLS.' >&2; exit 1; }
mkdir -p "$BACKUP_DIR"
cd "$BACKUP_DIR"
file="sapling-$(date -u +%Y%m%dT%H%M%SZ).dump"
trap 'rm -f "$file.partial"' EXIT
pg_dump --format=custom --no-owner --no-acl --file="$file.partial"
pg_restore --list "$file.partial" >/dev/null
mv "$file.partial" "$file"
sha256sum "$file" > "$file.sha256"
printf 'Backup archive created and catalog readable; restore drill still required.\n'
