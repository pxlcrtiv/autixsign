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
"$SUPABASE_BIN" status -o env | grep -E "^VITE_SUPABASE|^SUPABASE" > .env.e2e || true
# The client reads the publishable key name from .env:
grep -q "VITE_SUPABASE_PUBLISHABLE_KEY" .env.e2e || \
  echo "VITE_SUPABASE_PUBLISHABLE_KEY=$(grep '^VITE_SUPABASE_ANON_KEY=' .env.e2e | cut -d= -f2-)" >> .env.e2e
cat .env.e2e | sed 's/=.*/=***/'

# 3) apply this repo's migrations + seed (validates the full chain)
echo "==> supabase db reset (applies every migration)"
"$SUPABASE_BIN" db reset

# 4) system DNS is flaky on this host — run the raw-DNS proxy for the browser
PROXY_SCRIPT="${PROXY_SCRIPT:-/private/var/folders/c0/vd34qgf97194dt_3lp8w9xm00000gn/T/opencode/dnsfix-proxy.py}"
if [ -f "$PROXY_SCRIPT" ]; then
  pkill -f dnsfix-proxy.py 2>/dev/null || true
  nohup python3 "$PROXY_SCRIPT" >/dev/null 2>&1 &
  sleep 1
  echo "==> dns proxy on 127.0.0.1:8888"
fi

# 5) run the suite
npx playwright test "$@"
