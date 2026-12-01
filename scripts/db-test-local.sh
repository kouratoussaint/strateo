#!/usr/bin/env bash
# Teste les migrations et les politiques RLS sur un PostgreSQL local jetable, sans Docker.
# Prérequis : binaires PostgreSQL 16+ (initdb, pg_ctl) et l'extension pgTAP installée.
# La CI utilise la vraie pile Supabase (workflow database-tests) ; ce script sert au développement.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
DATA="$(mktemp -d /tmp/strateo-pg-XXXX)"
SOCK="$DATA/sock"
PORT="${PGPORT_TEST:-55432}"
mkdir -p "$SOCK"

run_as_pg() { if [ "$(id -u)" = "0" ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
cleanup() { run_as_pg "$PGBIN/pg_ctl -D '$DATA/db' -m immediate stop" >/dev/null 2>&1 || true; rm -rf "$DATA"; }
trap cleanup EXIT

[ "$(id -u)" = "0" ] && chown -R postgres "$DATA"
run_as_pg "$PGBIN/initdb -D '$DATA/db' -U postgres -A trust --locale=C.UTF-8 -E UTF8" >/dev/null
run_as_pg "$PGBIN/pg_ctl -D '$DATA/db' -o \"-k '$SOCK' -p $PORT -c listen_addresses=''\" -w start" >/dev/null

PSQL=(psql -X -q -v ON_ERROR_STOP=1 -h "$SOCK" -p "$PORT" -U postgres -d postgres)

"${PSQL[@]}" -f "$ROOT/supabase/tests/local/supabase-stubs.sql" >/dev/null
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "→ migration $(basename "$f")"
  "${PSQL[@]}" -f "$f" >/dev/null
done
"${PSQL[@]}" -c "create extension if not exists pgtap with schema extensions" >/dev/null

failed=0
for t in "$ROOT"/supabase/tests/database/*.test.sql; do
  out="$("${PSQL[@]}" -t -A -c "set search_path = public, extensions" -f "$t" 2>&1)" || { echo "✗ $(basename "$t") (erreur SQL)"; echo "$out" | tail -20; failed=1; continue; }
  if echo "$out" | grep -qE '^not ok|Looks like you failed|planned [0-9]+ tests? but ran'; then
    echo "✗ $(basename "$t")"; echo "$out" | grep -E '^not ok|^#' | head -40; failed=1
  else
    echo "✓ $(basename "$t") ($(echo "$out" | grep -c '^ok') assertions)"
  fi
done
exit $failed
