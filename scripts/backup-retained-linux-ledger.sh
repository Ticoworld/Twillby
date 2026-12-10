#!/bin/bash
set -euo pipefail
umask 077

backup_dir=/home/twillbyops/twillby-private/ledger-backups
mkdir -p "$backup_dir"
export PGPASSFILE=/home/twillbyops/twillby-private/ledger-backup.pgpass
for attempt in {1..30}; do
    if pg_isready -q -h 127.0.0.1 -p 55433 -d twillby_pudge_test; then
        break
    fi
    sleep 1
done
pg_isready -q -h 127.0.0.1 -p 55433 -d twillby_pudge_test

temporary=$(mktemp "$backup_dir/.ledger.XXXXXXXX")
trap 'rm -f -- "$temporary"' EXIT

pg_dumpall --no-password -h 127.0.0.1 -p 55433 -U twillby_test_admin \
    -l twillby_pudge_test | gzip -c >"$temporary"
gzip -t "$temporary"
mv -- "$temporary" "$backup_dir/twillby-ledger-$(date -u +%F).sql.gz"
find "$backup_dir" -maxdepth 1 -type f -name 'twillby-ledger-????-??-??.sql.gz' -mtime +6 -delete
