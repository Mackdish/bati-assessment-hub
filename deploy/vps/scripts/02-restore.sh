#!/usr/bin/env bash
# Restores the dump into the self-hosted database, then applies BATI's extra pieces.
# Usage: ./02-restore.sh            (run from anywhere; Supabase must be running)
set -euo pipefail
SUPABASE_DIR=${SUPABASE_DIR:-/opt/bati/supabase-project}
DUMP_DIR=${DUMP_DIR:-/opt/bati/migration}
HERE=$(cd "$(dirname "$0")/.." && pwd)
# Read one value from Supabase's .env (values may contain spaces, so the file is not sourced).
getenv() { { grep -m1 "^$1=" "$SUPABASE_DIR/.env" || true; } | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }
POSTGRES_PASSWORD=$(getenv POSTGRES_PASSWORD)
BATI_DOMAIN=$(getenv BATI_DOMAIN)
: "${POSTGRES_PASSWORD:?POSTGRES_PASSWORD missing from $SUPABASE_DIR/.env}"
: "${BATI_DOMAIN:?Set BATI_DOMAIN in $SUPABASE_DIR/.env}"

for f in roles schema data; do
  [ -s "$DUMP_DIR/$f.sql" ] || { echo "No $DUMP_DIR/$f.sql: run ./01-dump-cloud.sh first, and check it finished without errors." >&2; exit 1; }
done

# From the Supabase restore guide: skip a setting that can stop the restore.
sed -i.bak 's/^SET transaction_timeout/-- &/' "$DUMP_DIR/data.sql"

docker cp "$HERE/sql/before-restore.sql" supabase-db:/tmp/before.sql
docker cp "$HERE/sql/after-restore.sql" supabase-db:/tmp/after.sql
for f in roles schema data; do docker cp "$DUMP_DIR/$f.sql" "supabase-db:/tmp/$f.sql"; done

run() { docker exec -e PGPASSWORD="$POSTGRES_PASSWORD" supabase-db psql -h localhost -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }
run -f /tmp/before.sql
run --single-transaction -f /tmp/roles.sql -f /tmp/schema.sql \
  -c 'SET session_replication_role = replica' -f /tmp/data.sql
run -v bati_url="https://$BATI_DOMAIN" -f /tmp/after.sql

docker exec supabase-db rm -f /tmp/roles.sql /tmp/schema.sql /tmp/data.sql
run -c "select (select count(*) from auth.users) users, (select count(*) from public.organizations) organisations, (select count(*) from public.assessments) assessments, (select count(*) from cron.job) scheduled_jobs;"
echo "Restore finished. Delete $DUMP_DIR when you have checked the site."
