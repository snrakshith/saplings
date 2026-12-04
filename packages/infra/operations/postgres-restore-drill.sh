#!/usr/bin/env bash
# Use separate libpq PGHOST/PGDATABASE/PGUSER and PGPASSFILE for a disposable target.
set -euo pipefail
: "${PGHOST:?}" "${PGDATABASE:?}" "${PGUSER:?}" "${BACKUP_FILE:?}" "${SOURCE_PGHOST:?}" "${SOURCE_PGDATABASE:?}"
[[ "${SAPLING_DISPOSABLE_RESTORE_CONFIRM:-}" == 'yes' ]] || { echo 'Refusing restore without disposable confirmation' >&2; exit 1; }
[[ "$PGHOST:$PGDATABASE" != "$SOURCE_PGHOST:$SOURCE_PGDATABASE" ]] || { echo 'Restore target must differ' >&2; exit 1; }
[[ "$(psql -XAtq -v ON_ERROR_STOP=1 -c 'SELECT rolbypassrls OR rolsuper FROM pg_roles WHERE rolname = current_user')" == 't' ]] || { echo 'Restore verification role must bypass forced RLS.' >&2; exit 1; }
backup_dir=$(cd "$(dirname "$BACKUP_FILE")" && pwd)
backup_name=$(basename "$BACKUP_FILE")
(cd "$backup_dir" && sha256sum -c "$backup_name.sha256")
# Do not use --clean. Existing objects cause failure, not destruction.
pg_restore --dbname="$PGDATABASE" --exit-on-error --single-transaction --no-owner --no-acl "$backup_dir/$backup_name"
rows=$(psql -XAtq -v ON_ERROR_STOP=1 -c 'SELECT count(*) FROM sapling_records;')
min=${RESTORE_MIN_ROWS:-1}
[[ "$min" =~ ^[0-9]+$ ]] || { echo 'RESTORE_MIN_ROWS must be an integer' >&2; exit 1; }
(( rows >= min )) || { echo "Restore drill FAILED: $rows rows < $min" >&2; exit 1; }
echo "Restore drill passed: $rows rows. Verify application invariants, object storage and RPO/RTO."
