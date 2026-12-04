#!/usr/bin/env bash
# Spins up a throwaway supabase/postgres container, applies every migration and
# the seed, then runs the pgTAP tests in supabase/tests. Needs Docker.
# (With the full Supabase CLI stack running you can use `npx supabase test db`.)
set -euo pipefail
cd "$(dirname "$0")/.."
IMAGE="${SUPABASE_PG_IMAGE:-supabase/postgres:17.12.0.006}"
NAME="tas-pos-dbtest-$$"
PORT="${DBTEST_PORT:-54398}"
docker run -d --rm --name "$NAME" -e POSTGRES_PASSWORD=postgres -p "$PORT:5432" "$IMAGE" >/dev/null
trap 'docker stop "$NAME" >/dev/null' EXIT
export PGPASSWORD=postgres
PSQL=(psql -h 127.0.0.1 -p "$PORT" -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -q)
for i in $(seq 1 60); do "${PSQL[@]}" -c 'select 1' >/dev/null 2>&1 && break; sleep 1; done
sleep 3
"${PSQL[@]}" -f supabase/test-support/bootstrap_bare_postgres.sql
for f in supabase/migrations/*.sql; do echo "migrate: $f"; "${PSQL[@]}" -f "$f"; done
"${PSQL[@]}" -f supabase/seed.sql
"${PSQL[@]}" -c 'create extension if not exists pgtap with schema extensions;'
status=0
for t in supabase/tests/*.test.sql; do
  echo "test: $t"
  out=$("${PSQL[@]}" -X -A -t -f "$t" 2>&1) || status=1
  echo "$out"
  if echo "$out" | grep -qE '^not ok|Looks like you failed'; then status=1; fi
done
exit $status
