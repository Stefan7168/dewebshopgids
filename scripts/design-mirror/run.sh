#!/usr/bin/env bash
# `npm run design:mirror`: rebuilds the Claude Design canvas that mirrors the site.
# Local only, free: demo database (needs PGHOST, PGPORT, PGUSER as for `npm run test:db`),
# the REST stand-in, `next build` + `next start`, then capture.mjs. Never touches production.
# Then publish .design-mirror/ as described in scripts/design-mirror/README.md.
set -euo pipefail
cd "$(dirname "$0")/../.."

PORT="${MIRROR_PORT:-3100}"
REST_PORT="${REST_PORT:-54321}"
export NEXT_PUBLIC_SUPABASE_URL="http://localhost:$REST_PORT" NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=local SUPABASE_SERVICE_ROLE_KEY=
export DEV_DATABASE_URL="${DEV_DATABASE_URL:-postgres:///dewebshopgids_dev}"
unset BASIC_AUTH_USER BASIC_AUTH_PASSWORD

npm run -s db:dev
node --import tsx scripts/dev/rest.ts &
REST=$!
SERVER=
# next start runs the server as a child process: stop children first.
trap 'for p in $REST $SERVER; do pkill -P "$p" 2>/dev/null || true; kill "$p" 2>/dev/null || true; done' EXIT
# db:dev gives every row a new random id. A fetch cache left by an earlier build would mix old
# category ids with new shop ids (no breadcrumb, no "Vergelijkbare webshops"), so start clean.
rm -rf .next/cache/fetch-cache
npx next build
node_modules/.bin/next start -p "$PORT" &
SERVER=$!
for _ in $(seq 1 60); do curl -sf -o /dev/null "http://localhost:$PORT/" && break; sleep 1; done
node scripts/design-mirror/capture.mjs "http://localhost:$PORT"
