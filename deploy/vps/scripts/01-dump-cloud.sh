#!/usr/bin/env bash
# Dumps the Supabase cloud project (roles, schema, data incl. users) into $DUMP_DIR.
# Usage: CLOUD_DB_URL='postgresql://postgres.<ref>:<password>@<pooler-host>:5432/postgres' ./01-dump-cloud.sh
# Take CLOUD_DB_URL from the cloud dashboard (Connect > Session pooler). Type it on the server
# only; don't save it in a file or paste it into chat.
set -euo pipefail
: "${CLOUD_DB_URL:?Set CLOUD_DB_URL to the cloud database connection string}"
DUMP_DIR=${DUMP_DIR:-/opt/bati/migration}
command -v supabase >/dev/null || { echo "Install the Supabase CLI first (see README)"; exit 1; }
umask 077
mkdir -p "$DUMP_DIR" && cd "$DUMP_DIR"
supabase db dump --remote="$CLOUD_DB_URL" -f roles.sql --role-only
supabase db dump --remote="$CLOUD_DB_URL" -f schema.sql
supabase db dump --remote="$CLOUD_DB_URL" -f data.sql --use-copy --data-only \
  -x storage.buckets_vectors -x storage.vector_indexes -x storage.buckets_analytics
ls -l "$DUMP_DIR"
echo "data.sql holds password hashes: keep it private and delete it after the restore."
