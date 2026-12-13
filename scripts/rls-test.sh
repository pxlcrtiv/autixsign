#!/usr/bin/env bash
# Ticket #17 RLS regression test.
#
# Boots a throwaway Postgres cluster, applies Supabase-compatible shims +
# every project migration + seed data, then runs assertions proving that
# anon can neither read signing tokens nor forge signatures, while the
# token-validated signing RPCs still work for legitimate recipients.
#
# Usage:  bash scripts/rls-test.sh
# Env:    RLS_TEST_PORT  (default 55432)
#         PG_BIN         (auto-detected if unset)
set -euo pipefail

cd "$(dirname "$0")/.."

PORT="${RLS_TEST_PORT:-55432}"

# Locate postgres binaries (Homebrew, PATH, or Linux distro layout — any
# version: glob whatever is installed).
if [ -z "${PG_BIN:-}" ]; then
  if command -v initdb >/dev/null 2>&1; then
    PG_BIN="$(dirname "$(command -v initdb)")"
  else
    for candidate in /opt/homebrew/opt/postgresql@*/bin \
                     /usr/lib/postgresql/*/bin \
                     /usr/local/pgsql/bin; do
      if [ -x "$candidate/initdb" ]; then PG_BIN="$candidate"; break; fi
    done
  fi
fi
if [ -z "${PG_BIN:-}" ] || [ ! -x "$PG_BIN/initdb" ]; then
  echo "ERROR: postgres binaries not found (set PG_BIN)" >&2
  exit 1
fi

TMP="$(mktemp -d)"
cleanup() {
  "$PG_BIN/pg_ctl" -D "$TMP/data" stop -m immediate >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT

echo "==> initdb ($TMP, port $PORT)"
"$PG_BIN/initdb" -D "$TMP/data" -A trust -U postgres >/dev/null
"$PG_BIN/pg_ctl" -D "$TMP/data" -l "$TMP/postgres.log" \
  -o "-p $PORT -k $TMP -c listen_addresses=" start >/dev/null

PSQL=("$PG_BIN/psql" -v ON_ERROR_STOP=1 -q -U postgres -h "$TMP" -p "$PORT")

echo "==> shims"
"${PSQL[@]}" -f scripts/rls/shims.sql

echo "==> migrations"
for f in supabase/migrations/*.sql; do
  echo "    - $(basename "$f")"
  "${PSQL[@]}" -f "$f"
done

echo "==> grants"
"${PSQL[@]}" -f scripts/rls/grants.sql

echo "==> seed"
"${PSQL[@]}" -f scripts/rls/seed.sql

echo "==> assertions"
"${PSQL[@]}" -f scripts/rls/assert.sql

echo "RLS TEST PASSED"
