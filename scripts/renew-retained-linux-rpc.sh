#!/bin/bash
set -euo pipefail
cd /home/twillbyops/twillby-private/files
environment="TWILLBY_RPC_CREDENTIAL_FILES=$(printf '%s:' "$PWD"/*.biscuit)"
environment=${environment%:}
sudo -u twillbyops env "$environment" TWILLBY_BISCUIT_CLI=/home/twillbyops/biscuit \
 TWILLBY_BISCUIT_SIGNER=/home/twillbyops/twillby-native/issuer/key \
 python3 /home/twillbyops/twillby/Renew-RetainedPublicFiber.py
for unit in start-pudge-gateway start-pudge-reward-gateway sponsor-two-gateway start-pudge-provider start-pudge-owner wallet planner start-pudge-persistent-app; do
    service=twillby-retained-linux@"$unit".service
    [[ $(systemctl show "$service" -p LoadState --value) == loaded ]] || continue
    since=$(systemctl show "$service" -p ActiveEnterTimestamp --value)
    if [[ -z "$since" ]] || find . -maxdepth 1 -name '*.biscuit' -newermt "$since" | grep -q .; then
        systemctl restart "$service"
    fi
done
