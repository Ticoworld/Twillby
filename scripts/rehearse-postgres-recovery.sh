#!/usr/bin/env bash
set -euo pipefail
umask 077

r=$(mktemp -d /tmp/twillby-wo016-pg.XXXXXXXX)
trap 'pg_ctl -D "$r/source" -m fast stop >/dev/null 2>&1 || true; pg_ctl -D "$r/restored" -m fast stop >/dev/null 2>&1 || true' EXIT
for n in source restored; do initdb -D "$r/$n" -A trust --no-locale >/dev/null; done
export PGHOST="$r" PGPORT=55472 PGDATABASE=postgres
start() { pg_ctl -D "$r/$1" -l "$r/$1.log" -o "-k $r -p $PGPORT -c listen_addresses=''" -w start >/dev/null; psql -qAt -v ON_ERROR_STOP=1 -c "SELECT pg_is_in_recovery()"; }
sql() { psql -qAt -v ON_ERROR_STOP=1 "$@"; }
start source
sql -c "CREATE TABLE receipt (id int PRIMARY KEY, state text); CHECKPOINT"
sql -c "INSERT INTO receipt VALUES (1, 'pending')"
pg_ctl -D "$r/source" -m immediate -w stop >/dev/null
start source
test "$(sql -c 'SELECT state FROM receipt')" = pending
grep -E 'interrupted|redo starts|ready to accept' "$r/source.log"
sql -c "UPDATE receipt SET state='settled' WHERE id=1"
pg_dump --format=custom --file="$r/ledger.dump"
pg_ctl -D "$r/source" -m fast -w stop >/dev/null
grep -E 'fast shutdown request|database system is shut down' "$r/source.log"
start restored
pg_restore --exit-on-error --dbname=postgres "$r/ledger.dump"
test "$(sql -c 'SELECT state FROM receipt')" = settled
echo "Isolated restore returned the original settled row."
