#!/usr/bin/env bash
# Nightly backup: database (custom-format pg_dump) and uploaded evidence files.
# Install: sudo crontab -e  →  17 1 * * * /opt/bati/app/deploy/vps/scripts/backup.sh >> /var/log/bati-backup.log 2>&1
# Copy /opt/bati/backups off the server too (e.g. rclone to object storage): a backup on the
# same disk does not survive losing the server.
set -euo pipefail
SUPABASE_DIR=${SUPABASE_DIR:-/opt/bati/supabase-project}
BACKUP_DIR=${BACKUP_DIR:-/opt/bati/backups}
KEEP_DAYS=${KEEP_DAYS:-14}
# Read one value from Supabase's .env (values may contain spaces, so the file is not sourced).
getenv() { { grep -m1 "^$1=" "$SUPABASE_DIR/.env" || true; } | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }
POSTGRES_PASSWORD=$(getenv POSTGRES_PASSWORD)
: "${POSTGRES_PASSWORD:?POSTGRES_PASSWORD missing from $SUPABASE_DIR/.env}"
umask 077
mkdir -p "$BACKUP_DIR"
stamp=$(date -u +%Y%m%d-%H%M)
docker exec -e PGPASSWORD="$POSTGRES_PASSWORD" supabase-db \
  pg_dump -h localhost -U supabase_admin -d postgres -Fc > "$BACKUP_DIR/db-$stamp.dump"
tar -czf "$BACKUP_DIR/storage-$stamp.tar.gz" -C "$SUPABASE_DIR/volumes" storage
find "$BACKUP_DIR" -type f -mtime +"$KEEP_DAYS" -delete
ls -lh "$BACKUP_DIR" | tail -4

# Off-site copy to Cloudflare R2, encrypted, when it has been set up (offsite-backup.sh).
if [ -f "${BATI_BACKUP_SETTINGS:-/opt/bati/backup.env}" ]; then
  "$(dirname "$0")/offsite-backup.sh"
fi
