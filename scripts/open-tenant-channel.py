#!/usr/bin/env python3
"""Open one Pudge hosted-tenant channel after the native signer is ready.

Reads the tenant token and channel-open signer material locally without
printing either. The response file contains only the channel ID, unsigned
funding transaction, and public opening context.
"""

import argparse
import json
import os
import pathlib
import sys
import urllib.error
import urllib.request


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--status-file", required=True, type=pathlib.Path)
    parser.add_argument("--lock-script", required=True, type=pathlib.Path)
    parser.add_argument("--output", required=True, type=pathlib.Path)
    parser.add_argument("--control-url", default="http://127.0.0.1:18230/open-channel")
    parser.add_argument(
        "--lsp-node-id",
        default="034ab006fad09eb9b9610f6f13d6cff3b378d1c3bef46b642b3cebd56675ef140f",
    )
    parser.add_argument("--funding-amount-shannons", type=int, default=20_000_000_000)
    args = parser.parse_args()

    status = json.loads(args.status_file.read_text(encoding="utf-8"))
    lock_script = json.loads(args.lock_script.read_text(encoding="utf-8"))
    signer_material = status.get("channel_open_signer_material")
    if not signer_material:
        raise SystemExit("tenant status has no pending channel signer material")
    params = {
        "pubkey": args.lsp_node_id,
        "public": False,
        "funding_amount": hex(args.funding_amount_shannons),
        "funding_udt_type_script": None,
        "shutdown_script": lock_script,
        "funding_lock_script": lock_script,
        "funding_lock_script_cell_deps": None,
        "commitment_delay_epoch": "0x10000000001",
        "commitment_fee_rate": "0x3e8",
        "funding_fee_rate": None,
        "tlc_expiry_delta": None,
        "tlc_min_value": None,
        "tlc_fee_proportional_millionths": None,
        "max_tlc_value_in_flight": None,
        "max_tlc_number_in_flight": None,
        "external_channel_signer": signer_material,
    }
    body = json.dumps({"params": params}, separators=(",", ":")).encode()
    request = urllib.request.Request(
        args.control_url,
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=180) as response:
            payload = json.loads(response.read())
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")
        print(f"channel open failed (HTTP {exc.code}): {detail}", file=sys.stderr)
        return 1
    result = payload
    while "channel_id" not in result and isinstance(result.get("result"), dict):
        result = result["result"]
    if not result.get("channel_id") or not result.get("unsigned_funding_tx"):
        print("channel open response is missing its channel ID or transaction", file=sys.stderr)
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
        f"opening verified for channel {safe_result['channel_id']}; "
        f"{len(tx.get('inputs', []))} input(s), {len(tx.get('outputs', []))} output(s); "
        f"unsigned transaction saved to {args.output}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
