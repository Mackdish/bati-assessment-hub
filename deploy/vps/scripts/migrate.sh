#!/usr/bin/env bash
# Applies BATI database changes (docs/migrations/NNNN_*.sql) that the VPS database doesn't have
# yet, in number order. Each file runs in one transaction: if it fails, nothing of it is saved
# and the script stops, so later files and the website update don't run on a half-changed
# database. Applied files are recorded in public.bati_schema_migrations.
#
# Usage: ./migrate.sh            apply what's pending
#        ./migrate.sh --dry-run  list what would be applied, change nothing
#
# The VPS database was copied from the cloud project after 0034, so on the first run every
# file up to BATI_MIGRATION_BASELINE (default 0034) is recorded as already applied.
set -euo pipefail
SUPABASE_DIR=${SUPABASE_DIR:-/opt/bati/supabase-project}
APP_DIR=${BATI_APP_DIR:-/opt/bati/app}
MIGRATIONS_DIR=${MIGRATIONS_DIR:-$APP_DIR/docs/migrations}
BASELINE=${BATI_MIGRATION_BASELINE:-0034}
DRY_RUN=false
[ "${1:-}" = "--dry-run" ] && DRY_RUN=true

getenv() { { grep -m1 "^$1=" "$SUPABASE_DIR/.env" || true; } | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }
POSTGRES_PASSWORD=$(getenv POSTGRES_PASSWORD)
: "${POSTGRES_PASSWORD:?POSTGRES_PASSWORD missing from $SUPABASE_DIR/.env}"
psql_db() { docker exec -i -e PGPASSWORD="$POSTGRES_PASSWORD" -e PGOPTIONS="-c client_min_messages=warning" supabase-db psql -h localhost -U postgres -d postgres -X -q -v ON_ERROR_STOP=1 "$@"; }

psql_db <<'SQL'
CREATE TABLE IF NOT EXISTS public.bati_schema_migrations (
  name text PRIMARY KEY,
  checksum text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.bati_schema_migrations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bati_schema_migrations FROM anon, authenticated;
SQL

applied=$(psql_db -At -c "select name from public.bati_schema_migrations")
mapfile -t files < <(find "$MIGRATIONS_DIR" -maxdepth 1 -type f -regextype posix-extended -regex '.*/[0-9]{4}_[a-z0-9_]+\.sql' -printf '%f\n' | sort)
[ ${#files[@]} -gt 0 ] || { echo "No migration files in $MIGRATIONS_DIR" >&2; exit 1; }

first_run=false
[ -z "$applied" ] && first_run=true
if $first_run && ! $DRY_RUN; then
  echo "First run: recording migrations up to $BASELINE as already applied (copied from the cloud project)."
  for f in "${files[@]}"; do
    [[ "${f:0:4}" > "$BASELINE" ]] && continue
    sum=$(sha256sum "$MIGRATIONS_DIR/$f" | cut -c1-64)
    psql_db -c "insert into public.bati_schema_migrations(name, checksum) values ('$f', '$sum') on conflict do nothing"
  done
fi

pending=()
for f in "${files[@]}"; do
  grep -qxF "$f" <<<"$applied" && continue
  $first_run && [[ ! "${f:0:4}" > "$BASELINE" ]] && continue
  pending+=("$f")
done

if [ ${#pending[@]} -eq 0 ]; then
  echo "Database is up to date."
  exit 0
fi
echo "Database changes to apply: ${pending[*]}"
$DRY_RUN && exit 0

for f in "${pending[@]}"; do
  echo "Applying $f ..."
  sum=$(sha256sum "$MIGRATIONS_DIR/$f" | cut -c1-64)
  # The file and its record go in one transaction: both or neither.
  { cat "$MIGRATIONS_DIR/$f"; printf "\ninsert into public.bati_schema_migrations(name, checksum) values ('%s', '%s');\n" "$f" "$sum"; } \
    | psql_db --single-transaction -f - \
    || { echo "FAILED: $f was not applied (nothing from it was saved). Later changes and the website update were skipped. Send this output to Claude." >&2; exit 1; }
done
echo "Applied ${#pending[@]} database change(s)."
