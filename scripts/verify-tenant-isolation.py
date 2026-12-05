#!/usr/bin/env python3
"""Read-only tenant channel-scope check for the local RC2 Hosted LSP."""

from __future__ import annotations

import json
import pathlib
import sys
import urllib.request


RPC = "http://127.0.0.1:18227/"
CONSUMER_STATUS = pathlib.Path(
    "/home/timot/.local/share/twillby/rc2-consumer-native-01/status.json"
)
PROVIDER_B_STATUS = pathlib.Path(
    "/home/timot/.local/share/twillby/provider-b-hosted-01/status.json"
)
PROVIDER_B_CHANNEL = (
    "0x76e19afa4255e390c9bba5aeae4c5277ae2f5e4f5eb485e9c679864d3959fbfa"
)


def rpc(token: str, method: str, params: list) -> dict:
    body = json.dumps(
        {"jsonrpc": "2.0", "id": 1, "method": method, "params": params}
    ).encode()
    request = urllib.request.Request(
        RPC,
        data=body,
        headers={"Content-Type": "application/json", "Authorization": "Bearer " + token},
    )
    with urllib.request.urlopen(request, timeout=15) as response:
        return json.loads(response.read())


def main() -> int:
    consumer = json.loads(CONSUMER_STATUS.read_text(encoding="utf-8"))
    provider_b = json.loads(PROVIDER_B_STATUS.read_text(encoding="utf-8"))
    if consumer["tenant_id"] == provider_b["tenant_id"]:
        print("FAIL: test identities share a tenant")
        return 1

    consumer_list = rpc(
        consumer["tenant_token"], "list_channels", [{"include_closed": True}]
    )
    provider_list = rpc(
        provider_b["tenant_token"], "list_channels", [{"include_closed": True}]
    )
    consumer_channels = {
        channel["channel_id"]
        for channel in consumer_list.get("result", {}).get("channels", [])
    }
    provider_channels = {
        channel["channel_id"]
        for channel in provider_list.get("result", {}).get("channels", [])
    }
    cross_tenant = rpc(
        consumer["tenant_token"],
        "get_channel_signing_status",
        [{"channel_id": PROVIDER_B_CHANNEL}],
    )
    invalid = rpc(
        "invalid-test-token", "list_channels", [{"include_closed": True}]
    )

    passed = (
        bool(consumer_channels)
        and PROVIDER_B_CHANNEL not in consumer_channels
        and PROVIDER_B_CHANNEL in provider_channels
        and not cross_tenant.get("result")
        and "error" in cross_tenant
        and not invalid.get("result")
        and "error" in invalid
    )
    print(f"consumer_channel_count={len(consumer_channels)}")
    print(f"provider_b_channel_count={len(provider_channels)}")
    print(f"provider_b_channel_hidden_from_consumer={PROVIDER_B_CHANNEL not in consumer_channels}")
    print(f"cross_tenant_signing_status_denied={bool(cross_tenant.get('error'))}")
    print(f"invalid_token_denied={bool(invalid.get('error'))}")
    if cross_tenant.get("error"):
        print(f"cross_tenant_rpc_code={cross_tenant['error'].get('code')}")
    if invalid.get("error"):
        print(f"invalid_token_rpc_code={invalid['error'].get('code')}")
    print("qualification=PASS" if passed else "qualification=FAIL")
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
