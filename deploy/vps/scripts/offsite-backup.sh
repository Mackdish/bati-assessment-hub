#!/usr/bin/env bash
# Copies the BATI backups to a Cloudflare R2 bucket, encrypted on this server first (rclone
# crypt), so R2 only ever holds unreadable files. Also stores an encrypted copy of
# supabase-project/.env, which is needed to restore (database password, API keys and the Vault
# key that decrypts secrets inside the database dump). Old copies in R2 are deleted after
# R2_KEEP_DAYS.
#
# Settings: /opt/bati/backup.env (readable by root only), see deploy/vps/README.md.
# backup.sh runs this after every backup when that file exists.
#
# Usage: ./offsite-backup.sh              upload new backups, delete old ones in R2
#        ./offsite-backup.sh check        test the connection and the encryption
#        ./offsite-backup.sh list         list what's in R2
#        ./offsite-backup.sh fetch NAME DIR   download and decrypt one file into DIR
set -euo pipefail
trap 'echo "offsite-backup.sh stopped at line $LINENO (exit $?)" >&2' ERR
SETTINGS=${BATI_BACKUP_SETTINGS:-/opt/bati/backup.env}
SUPABASE_DIR=${SUPABASE_DIR:-/opt/bati/supabase-project}
BACKUP_DIR=${BACKUP_DIR:-/opt/bati/backups}

[ -f "$SETTINGS" ] || { echo "No $SETTINGS: off-site backup is not set up (see deploy/vps/README.md)." >&2; exit 1; }
command -v rclone >/dev/null || { echo "rclone is not installed: apt install -y rclone" >&2; exit 1; }
# R2 support ("provider = Cloudflare") arrived in rclone 1.59.
# Read all of rclone's output (no early close), so the strict pipe setting can't stop the script.
rclone_version=$(rclone version 2>/dev/null | sed -n '1s/^[^0-9]*\([0-9][0-9]*\.[0-9][0-9]*\).*/\1/p' || true)
if [ "$(printf '%s\n1.59\n' "$rclone_version" | sort -V | head -1)" != "1.59" ]; then
  echo "rclone $rclone_version is too old for R2 (needs 1.59 or newer). Install the current one:" >&2
  echo "  curl -fsSL https://rclone.org/install.sh | bash" >&2
  exit 1
fi
if [ "$(stat -c %a "$SETTINGS")" != "600" ]; then
  echo "$SETTINGS must be readable by its owner only: chmod 600 $SETTINGS" >&2
  exit 1
fi
setting() { { grep -m1 "^$1=" "$SETTINGS" || true; } | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }
R2_ACCOUNT_ID=$(setting R2_ACCOUNT_ID)
R2_ACCESS_KEY_ID=$(setting R2_ACCESS_KEY_ID)
R2_SECRET_ACCESS_KEY=$(setting R2_SECRET_ACCESS_KEY)
R2_BUCKET=$(setting R2_BUCKET)
PASSWORD=$(setting BACKUP_ENCRYPTION_PASSWORD)
KEEP_DAYS=$(setting R2_KEEP_DAYS)
KEEP_DAYS=${KEEP_DAYS:-90}
PING_URL=$(setting BACKUP_PING_URL)
# Buckets with a jurisdiction use their own address: R2_JURISDICTION=eu (or fedramp).
JURISDICTION=$(setting R2_JURISDICTION)
for v in R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET PASSWORD; do
  [ -n "${!v}" ] || { echo "$v is missing in $SETTINGS" >&2; exit 1; }
done
[ ${#PASSWORD} -ge 20 ] || { echo "BACKUP_ENCRYPTION_PASSWORD must be at least 20 characters" >&2; exit 1; }

# rclone settings come from the environment, so no key is written to an rclone config file.
# "r2" is the bucket; "bati" encrypts everything on its way into r2:<bucket>/bati.
export RCLONE_CONFIG_R2_TYPE=${RCLONE_CONFIG_R2_TYPE:-s3}
export RCLONE_CONFIG_R2_PROVIDER=Cloudflare
export RCLONE_CONFIG_R2_ACCESS_KEY_ID=$R2_ACCESS_KEY_ID
export RCLONE_CONFIG_R2_SECRET_ACCESS_KEY=$R2_SECRET_ACCESS_KEY
export RCLONE_CONFIG_R2_ENDPOINT=https://$R2_ACCOUNT_ID${JURISDICTION:+.$JURISDICTION}.r2.cloudflarestorage.com
export RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
export RCLONE_CONFIG_BATI_TYPE=crypt
export RCLONE_CONFIG_BATI_REMOTE=r2:$R2_BUCKET/bati
export RCLONE_CONFIG_BATI_FILENAME_ENCRYPTION=off
export RCLONE_CONFIG_BATI_DIRECTORY_NAME_ENCRYPTION=false
RCLONE_CONFIG_BATI_PASSWORD=$(rclone obscure "$PASSWORD")
export RCLONE_CONFIG_BATI_PASSWORD
RC=(rclone --config /dev/null --retries 3 --low-level-retries 10 --stats-one-line --stats 0)

case "${1:-upload}" in
  check)
    echo "Bucket: $R2_BUCKET   Address: $RCLONE_CONFIG_R2_ENDPOINT"
    probe=$(mktemp -d)
    trap 'rm -rf "$probe"' EXIT
    echo "BATI off-site backup check $(date -u +%FT%TZ)" > "$probe/check.txt"
    "${RC[@]}" copyto "$probe/check.txt" bati:check.txt
    "${RC[@]}" copyto bati:check.txt "$probe/back.txt"
    cmp -s "$probe/check.txt" "$probe/back.txt" || { echo "Read-back differs" >&2; exit 1; }
    # What R2 stores must not be readable.
    "${RC[@]}" cat r2:"$R2_BUCKET"/bati/check.txt.bin | grep -q "off-site backup check" \
      && { echo "Stored copy is not encrypted" >&2; exit 1; }
    "${RC[@]}" deletefile bati:check.txt
    echo "R2 connection and encryption work (bucket $R2_BUCKET)."
    ;;
  list)
    "${RC[@]}" lsl bati: | sort -k2,3
    ;;
  fetch)
    name=${2:?Usage: offsite-backup.sh fetch NAME DIR}
    dir=${3:?Usage: offsite-backup.sh fetch NAME DIR}
    mkdir -p "$dir"
    "${RC[@]}" copyto "bati:$name" "$dir/$(basename "$name")"
    ls -l "$dir/$(basename "$name")"
    ;;
  upload)
    [ -d "$BACKUP_DIR" ] || { echo "No $BACKUP_DIR: run backup.sh first" >&2; exit 1; }
    # New backup files only (copy skips files already there with the same size).
    "${RC[@]}" copy "$BACKUP_DIR" bati:backups --include 'db-*.dump' --include 'storage-*.tar.gz'
    if [ -f "$SUPABASE_DIR/.env" ]; then
      "${RC[@]}" copyto "$SUPABASE_DIR/.env" "bati:config/supabase-env-$(date -u +%Y%m%d).txt"
    fi
    "${RC[@]}" delete bati:backups --min-age "${KEEP_DAYS}d"
    "${RC[@]}" delete bati:config --min-age "${KEEP_DAYS}d"
    echo "Off-site copy done: $("${RC[@]}" size bati: 2>/dev/null | tr '\n' ' ')"
    if [ -n "$PING_URL" ]; then curl -fsS -m 10 --retry 3 "$PING_URL" >/dev/null || true; fi
    ;;
  *)
    echo "Unknown command: $1 (use check, list, fetch or no argument)" >&2
    exit 1
    ;;
esac
