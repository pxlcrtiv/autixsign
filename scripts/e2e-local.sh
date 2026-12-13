#!/usr/bin/env bash
# Run the e2e suite against a LOCAL Supabase stack.
#
# Why local: .env points at feqnsdprwngektudrgvv.supabase.co, which returns
# NXDOMAIN (the project no longer exists), so the browser can never reach the
# backend. This script boots the real stack with this repo's real migrations
# and points vite at it via .env.e2e.
set -euo pipefail
cd "$(dirname "$0")/.."

SUPABASE_BIN="${SUPABASE_BIN:-supabase}"

# 1) stack up (idempotent). Exclude services the suite never touches —
#    Studio/logflare alone are >1GB of images and this host's disk is tight.
EXCLUDE="${SUPABASE_EXCLUDE:-studio,logflare,vector,postgres-meta,supavisor,mailpit,imgproxy}"
if [ -z "$(docker ps -q --filter name=supabase_db_)" ]; then
  echo "==> starting supabase local stack (excluding: $EXCLUDE)"
  "$SUPABASE_BIN" start --exclude "$EXCLUDE"
fi

# 2) local env for vite (mode e2e loads .env.e2e)
echo "==> writing .env.e2e"
# `status -o env` emits API_URL/PUBLISHABLE_KEY/ANON_KEY — never VITE_* —
# so the old grep produced an empty file and vite fell back to .env's dead
# hosted URL. Map the stack's names onto the client's names explicitly.
STATUS_ENV="$("$SUPABASE_BIN" status -o env)"
# strip surrounding quotes only (tr has no \x escapes — the old
# `tr -d '"\x27'` deleted the literal chars x/2/7 and mangled the URL)
pick() {
  printf '%s\n' "$STATUS_ENV" | sed -n "s/^$1=//p" | head -1 \
    | sed -e 's/^["'"'"']//' -e 's/["'"'"']$//'
}
API_URL="$(pick API_URL)"
PUBLISHABLE_KEY="$(pick PUBLISHABLE_KEY)"
ANON_KEY="$(pick ANON_KEY)"
cat > .env.e2e <<ENV
VITE_SUPABASE_URL=${API_URL}
VITE_SUPABASE_PUBLISHABLE_KEY=${PUBLISHABLE_KEY:-$ANON_KEY}
VITE_SUPABASE_PROJECT_ID=local
ENV
grep -o '^[A-Z_]*' .env.e2e  # names only — never echo key values

# 3) apply this repo's migrations + seed (validates the full chain)
echo "==> supabase db reset (applies every migration)"
"$SUPABASE_BIN" db reset

# 4) system DNS is flaky on this host — run the raw-DNS proxy for the browser
PROXY_SCRIPT="${PROXY_SCRIPT:-/private/var/folders/c0/vd34qgf97194dt_3lp8w9xm00000gn/T/opencode/dnsfix-proxy.py}"
if [ -f "$PROXY_SCRIPT" ]; then
  pkill -f dnsfix-proxy.py 2>/dev/null || true
  nohup python3 "$PROXY_SCRIPT" >/dev/null 2>&1 &
  sleep 1
  export E2E_PROXY=1
  echo "==> dns proxy on 127.0.0.1:8888 (E2E_PROXY=1)"
fi

# 5) run the suite
npx playwright test "$@"
