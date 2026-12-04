#!/usr/bin/env python3
"""Reconcile an interrupted hosted channel open using its exact saved intent.

The upstream HostedSession persists the original request before making the RPC
and explicitly supports retrying that identical intent after interruption.
This helper retries only that stored request and records no tenant token or
signer material in the output file.
"""

import argparse
import json
import os
import pathlib
import sys
import urllib.request


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--store", required=True, type=pathlib.Path)
    parser.add_argument("--output", required=True, type=pathlib.Path)
    parser.add_argument("--rpc", default="http://127.0.0.1:18227")
    args = parser.parse_args()

    state = json.loads((args.store / "agent.json").read_text(encoding="utf-8"))
    encoded_intent = state.get("opening_request")
    if not encoded_intent:
        raise SystemExit("no persisted opening intent to reconcile")
    if isinstance(encoded_intent, list):
        intent = json.loads(bytes(encoded_intent).decode("utf-8"))
    elif isinstance(encoded_intent, str):
        intent = json.loads(encoded_intent)
    else:
        raise SystemExit("persisted opening intent has an unsupported format")

    status = json.loads((args.store / "status.json").read_text(encoding="utf-8"))
    token = status["tenant_token"]
    payload = json.dumps(
        {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "open_channel_with_external_funding",
            "params": [intent],
        },
        separators=(",", ":"),
    ).encode()
    request = urllib.request.Request(
        args.rpc,
        data=payload,
        headers={
            "Content-Type": "application/json",
            "Authorization": "Bearer " + token,
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            rpc_result = json.loads(response.read())
    except Exception as exc:
        print(f"opening intent reconciliation failed: {type(exc).__name__}", file=sys.stderr)
        return 1
    if rpc_result.get("error"):
        print(
            "opening intent reconciliation RPC error: "
            + rpc_result["error"].get("message", "unknown"),
            file=sys.stderr,
        )
        return 1
    result = rpc_result.get("result") or {}
    if not result.get("channel_id") or not result.get("unsigned_funding_tx"):
        print("retry returned no opening transaction", file=sys.stderr)
        return 1

    safe_result = {
        "channel_id": result["channel_id"],
        "unsigned_funding_tx": result["unsigned_funding_tx"],
        "opening_context": result.get("opening_context"),
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(safe_result, indent=2), encoding="utf-8")
    try:
        os.chmod(args.output, 0o600)
    except OSError:
        pass
    tx = safe_result["unsigned_funding_tx"]
    print(
        f"recovered identical opening for channel {safe_result['channel_id']}; "
        f"{len(tx.get('inputs', []))} input(s), {len(tx.get('outputs', []))} output(s)"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
