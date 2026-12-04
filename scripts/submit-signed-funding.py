#!/usr/bin/env python3
"""Verify and submit the saved Pudge tenant funding transaction once.

Without --submit this performs the same live-cell, output, fee, and LSP signer
status checks but sends nothing. On a transport timeout it reconciles channel
state and never retries the submission automatically.
"""

import argparse
import json
import pathlib
import sys
import time
import urllib.error
import urllib.request


FUNDING_LOCK_CODE_HASH = "0x6c67887fe201ee0c7853f1682c0b77c0e6214044c156c7558269390a8afa6d7c"
APPROVED_SPONSOR_CONTRIBUTION = 20_000_000_000
MAX_SPONSOR_FEE = 100_000_000


def post_json(url: str, payload: dict, token: str | None = None, timeout: int = 30) -> dict:
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(
        url,
        data=json.dumps(payload, separators=(",", ":")).encode(),
        headers=headers,
    )
    with urllib.request.urlopen(req, timeout=timeout) as response:
        return json.loads(response.read())


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--status-file", required=True, type=pathlib.Path)
    parser.add_argument("--signed-tx", required=True, type=pathlib.Path)
    parser.add_argument("--sponsor-lock", required=True, type=pathlib.Path)
    parser.add_argument("--channel-id", required=True)
    parser.add_argument("--fiber-rpc", default="http://127.0.0.1:18227")
    parser.add_argument("--ckb-rpc", default="http://172.23.32.1:18116/")
    parser.add_argument("--submit", action="store_true")
    args = parser.parse_args()

    status = json.loads(args.status_file.read_text(encoding="utf-8"))
    token = status["tenant_token"]
    signed_payload = json.loads(args.signed_tx.read_text(encoding="utf-8"))
    if "signed_funding_tx" in signed_payload:
        if signed_payload.get("channel_id") != args.channel_id:
            raise SystemExit("signed transaction handoff is for a different channel")
        tx = signed_payload["signed_funding_tx"]
    else:
        tx = signed_payload
    sponsor_lock = json.loads(args.sponsor_lock.read_text(encoding="utf-8"))
    inputs = tx.get("inputs", [])
    outputs = tx.get("outputs", [])
    output_data = tx.get("outputs_data", [])
    if not inputs or len(outputs) != len(output_data):
        raise SystemExit("signed transaction has no inputs or mismatched outputs")
    first_lock = outputs[0].get("lock", {})
    if (
        first_lock.get("code_hash") != FUNDING_LOCK_CODE_HASH
        or first_lock.get("hash_type") != "type"
        or len(first_lock.get("args", "").removeprefix("0x")) != 40
    ):
        raise SystemExit("first output is not the expected Pudge Fiber funding-lock cell")
    if any(output.get("type") is not None for output in outputs):
        raise SystemExit("typed asset outputs are outside this CKB approval")
    if any(data != "0x" for data in output_data):
        raise SystemExit("nonempty output data is outside this CKB approval")

    input_locks: list[dict] = []
    input_capacity = 0
    sponsor_capacity = 0
    ckb = 0
    for index, item in enumerate(inputs):
        outpoint = item["previous_output"]
        response = post_json(
            args.ckb_rpc,
            {"jsonrpc": "2.0", "id": 1, "method": "get_live_cell", "params": [outpoint, True]},
            timeout=30,
        )
        if response.get("error"):
            raise SystemExit(f"Pudge RPC rejected input {index}: {response['error'].get('message', 'unknown')}")
        result = response.get("result", {})
        if result.get("status") != "live":
            raise SystemExit(f"funding input {index} is no longer live on Pudge")
        cell = result["cell"]
        cell_output = cell["output"]
        lock = cell_output["lock"]
        if cell_output.get("type") is not None:
            raise SystemExit(f"funding input {index} contains a typed asset")
        if lock not in input_locks:
            input_locks.append(lock)
        capacity = int(cell_output["capacity"], 16)
        input_capacity += capacity
        if lock == sponsor_lock:
            sponsor_capacity += capacity

    output_capacity = 0
    sponsor_change = 0
    for index, output in enumerate(outputs):
        capacity = int(output["capacity"], 16)
        output_capacity += capacity
        if index and output["lock"] not in input_locks:
            raise SystemExit(f"output {index} pays an unrecognized script")
        if output["lock"] == sponsor_lock:
            sponsor_change += capacity
    if outputs[0]["lock"]["code_hash"] != FUNDING_LOCK_CODE_HASH:
        raise SystemExit("channel funding output script mismatch")

    fee = input_capacity - output_capacity
    sponsor_debit = sponsor_capacity - sponsor_change
    if fee < 0 or fee > MAX_SPONSOR_FEE:
        raise SystemExit("transaction fee exceeds the 0.1 CKB submission bound")
    if not APPROVED_SPONSOR_CONTRIBUTION <= sponsor_debit <= APPROVED_SPONSOR_CONTRIBUTION + MAX_SPONSOR_FEE:
        raise SystemExit("sponsor debit differs from the approved 200 CKB plus bounded fee")

    signing = post_json(
        args.fiber_rpc,
        {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "get_channel_signing_status",
            "params": [{"channel_id": args.channel_id}],
        },
        token,
    )
    if signing.get("error"):
        raise SystemExit("cannot confirm channel signing status before funding submission")
    signing_type = signing.get("result", {}).get("status", {}).get("type")
    if signing_type != "NoSignatureRequired":
        raise SystemExit(f"channel still has an outstanding signer request: {signing_type}")

    summary = {
        "channel_id": args.channel_id,
        "input_count": len(inputs),
        "output_count": len(outputs),
        "channel_output_shannons": int(outputs[0]["capacity"], 16),
        "total_input_shannons": input_capacity,
        "total_output_shannons": output_capacity,
        "fee_shannons": fee,
        "sponsor_debit_shannons": sponsor_debit,
        "signing_status": signing_type,
        "submitted": False,
    }
    if not args.submit:
        print(json.dumps(summary, separators=(",", ":")))
        return 0

    try:
        result = post_json(
            args.fiber_rpc,
            {
                "jsonrpc": "2.0",
                "id": 1,
                "method": "submit_signed_funding_tx",
                "params": [
                    {"channel_id": args.channel_id, "signed_funding_tx": tx}
                ],
            },
            token,
            timeout=120,
        )
    except (TimeoutError, urllib.error.URLError) as exc:
        # The submit may have reached the node. Reconcile from channel state;
        # never broadcast the same signed transaction again automatically.
        try:
            channels = post_json(
                args.fiber_rpc,
                {"jsonrpc": "2.0", "id": 1, "method": "list_channels", "params": [{"only_pending": True}]},
                token,
            ).get("result", {}).get("channels", [])
            channel = next((c for c in channels if c.get("channel_id") == args.channel_id), {})
            outpoint = channel.get("channel_outpoint")
        except Exception:
            outpoint = None
        print(
            json.dumps(
                {"submit_result": "ambiguous", "channel_outpoint": outpoint, "transport_error": type(exc).__name__},
                separators=(",", ":"),
            ),
            file=sys.stderr,
        )
        return 2
    if result.get("error"):
        print("funding submission rejected:", result["error"].get("message", "unknown"), file=sys.stderr)
        return 1
    value = result.get("result", {})
    summary["submitted"] = True
    summary["funding_tx_hash"] = value.get("funding_tx_hash")
    print(json.dumps(summary, separators=(",", ":")))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
