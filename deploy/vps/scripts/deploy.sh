#!/usr/bin/env bash
# Pulls the latest BATI code, rebuilds the app image and restarts the stack.
# Usage: ./deploy.sh    (safe to run again for every update)
set -euo pipefail
APP_DIR=${BATI_APP_DIR:-/opt/bati/app}
SUPABASE_DIR=${SUPABASE_DIR:-/opt/bati/supabase-project}
git -C "$APP_DIR" pull --ff-only
cp "$APP_DIR/deploy/vps/docker-compose.bati.yml" "$SUPABASE_DIR/"
cd "$SUPABASE_DIR"
FILES=(-f docker-compose.yml -f docker-compose.caddy.yml -f docker-compose.bati.yml)
docker compose "${FILES[@]}" build bati-app
docker compose "${FILES[@]}" up -d
# Caddy reads its configuration from the app folder: reload it so Caddyfile changes apply.
docker exec supabase-caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile \
  || docker compose "${FILES[@]}" restart caddy
docker compose "${FILES[@]}" ps
