#!/bin/sh
# Restart the isolated real-API stack (fresh fixture, fresh auth rate limits). Cluster: loopback 55440.
PID=$(powershell.exe -NoProfile -Command "(Get-NetTCPConnection -State Listen -LocalPort 18961 -ErrorAction SilentlyContinue).OwningProcess" | tr -d '\r')
[ -n "$PID" ] && taskkill //PID $PID //F >/dev/null 2>&1
PID2=$(powershell.exe -NoProfile -Command "(Get-NetTCPConnection -State Listen -LocalPort 19998 -ErrorAction SilentlyContinue).OwningProcess" | tr -d '\r')
[ -n "$PID2" ] && taskkill //PID $PID2 //F >/dev/null 2>&1
export PGHOST=127.0.0.1 PGPORT=55440 PGUSER=twillby_app PGPASSWORD=uiqual-app-local PGDATABASE=twillby_activation_test TWILLBY_TEST_DATABASE=1 TWILLBY_TEST_DISABLE_AUTH_RATE_LIMIT=1 NODE_ENV=test
export REAL_API_INFO="$(cygpath -w "$TEMP/real-api-info.json")"
rm -f "$REAL_API_INFO"
(node test/real-api-local.mjs > "$TEMP/real-api.log" 2>&1 &)
for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do [ -f "$REAL_API_INFO" ] && break; sleep 2; done
cat "$REAL_API_INFO" | cut -c1-120
