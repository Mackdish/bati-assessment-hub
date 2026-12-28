#!/usr/bin/env bash
# Updates the BATI VPS (the main BATI system) to the latest code on GitHub, in one go:
#   1. backs up the database and uploaded files
#   2. pulls the latest code
#   3. applies new database changes (migrate.sh); stops here if one fails
#   4. rebuilds and restarts the website, reloads Caddy, refreshes the database API
# Usage: ./deploy.sh              (safe to run again; does nothing new when up to date)
#        ./deploy.sh --check      (show what's new, change nothing)
set -euo pipefail
APP_DIR=${BATI_APP_DIR:-/opt/bati/app}
SUPABASE_DIR=${SUPABASE_DIR:-/opt/bati/supabase-project}
SCRIPTS="$APP_DIR/deploy/vps/scripts"
FILES=(-f docker-compose.yml -f docker-compose.caddy.yml -f docker-compose.bati.yml)

if [ "${1:-}" = "--check" ]; then
  git -C "$APP_DIR" fetch -q
  echo "New commits:"; git -C "$APP_DIR" log --oneline HEAD..origin/main || true
  echo "Database changes (after pulling):"
  git -C "$APP_DIR" diff --name-only HEAD origin/main -- docs/migrations | grep -E '/[0-9]{4}_[a-z0-9_]+\.sql$' || echo "  none in the new commits"
  "$SCRIPTS/migrate.sh" --dry-run
  exit 0
fi

echo "== 1/4 Backup"
"$SCRIPTS/backup.sh"

echo "== 2/4 Get the latest code"
git -C "$APP_DIR" pull --ff-only
cp "$APP_DIR/deploy/vps/docker-compose.bati.yml" "$SUPABASE_DIR/"

echo "== 3/4 Database changes"
# Run the freshly pulled copy of the script.
"$APP_DIR/deploy/vps/scripts/migrate.sh"

echo "== 4/4 Website"
cd "$SUPABASE_DIR"
docker compose "${FILES[@]}" build bati-app caddy
docker compose "${FILES[@]}" up -d
# Caddy reads its configuration from the app folder: reload it so Caddyfile changes apply,
# but only after checking it, so a broken configuration never replaces the running one.
if docker exec supabase-caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1; then
  docker exec supabase-caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile \
    || docker compose "${FILES[@]}" restart caddy
else
  echo "WARNING: the new Caddy configuration is not valid; Caddy keeps running the previous one." >&2
  docker exec supabase-caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile 2>&1 | tail -5 >&2 || true
fi
# The database API caches table and function definitions: refresh it after changes.
docker compose "${FILES[@]}" restart rest
docker compose "${FILES[@]}" ps
echo "Done. Check https://$(grep -m1 '^BATI_DOMAIN=' .env | cut -d= -f2-) and sign in."
