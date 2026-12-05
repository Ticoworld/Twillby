#!/usr/bin/env python3
"""Verify the native SDK signer rejects an invalid zero-value payment authorization."""

from __future__ import annotations

import json
import pathlib
import time
import urllib.error
import urllib.request


STATUS = pathlib.Path(
    "/home/timot/.local/share/twillby/provider-b-hosted-01/status.json"
)
TENANT_RPC = "http://127.0.0.1:18227/"
AGENT_CONTROL = "http://127.0.0.1:18231/authorize"


def rpc(token: str, method: str, params: list) -> dict:
    body = json.dumps(
        {"jsonrpc": "2.0", "id": 1, "method": method, "params": params}
    ).encode()
    request = urllib.request.Request(
        TENANT_RPC,
        data=body,
        headers={"Content-Type": "application/json", "Authorization": "Bearer " + token},
    )
    with urllib.request.urlopen(request, timeout=15) as response:
        return json.loads(response.read())


def channel(token: str, channel_id: str) -> dict:
    result = rpc(token, "list_channels", [{"include_closed": True}])
    return next(
        (
            item
            for item in result.get("result", {}).get("channels", [])
            if item.get("channel_id") == channel_id
        ),
        {},
    )


def main() -> int:
    status = json.loads(STATUS.read_text(encoding="utf-8"))
    token = status["tenant_token"]
    channel_id = status["bound_channel_ids"][0]
    before = channel(token, channel_id)
    before_state = before.get("state", {}).get("state_name")
    before_tlcs = before.get("pending_tlcs") or []
    if before_state != "ChannelReady" or before_tlcs:
        print("FAIL: Provider B channel is not ready and settled before probe")
        return 1

    now_ms = int(time.time() * 1000)
    payload = {
        "type": "Payment",
        "channel_id": channel_id,
        "terms": {
            "payment_hash": "0x" + "00" * 32,
            "hash_algorithm": "ckb_hash",
            "inbound": False,
            "amount": 0,
            "expires_at_ms": now_ms + 180_000,
            "min_tlc_expiry_delta_ms": 60_000,
            "max_tlc_expiry_ms": now_ms + 604_800_000,
        },
    }
    request = urllib.request.Request(
        AGENT_CONTROL,
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            print(f"invalid_authorization_http_status={response.status}")
            rejected = False
    except urllib.error.HTTPError as error:
        rejected = error.code == 400
        print(f"invalid_authorization_http_status={error.code}")

    after = channel(token, channel_id)
    after_state = after.get("state", {}).get("state_name")
    after_tlcs = after.get("pending_tlcs") or []
    unchanged = after_state == "ChannelReady" and not after_tlcs
    print(f"provider_b_channel_unchanged={unchanged}")
    print(f"payment_submitted=False")
    print("qualification=PASS" if rejected and unchanged else "qualification=FAIL")
    return 0 if rejected and unchanged else 1


if __name__ == "__main__":
    raise SystemExit(main())
