#!/usr/bin/env python3
"""Create one ordinary Fiber invoice on the independently controlled sponsor node."""

from __future__ import annotations

import json
import os
import pathlib
import urllib.request


ROOT = pathlib.Path(__file__).resolve().parents[1]
TOKEN_FILE = ROOT / ".runtime/secrets/node-operator-token.txt"
OUTPUT = ROOT / ".runtime/transactions/provider-a-invoice.json"
RPC = "http://127.0.0.1:18228"
AMOUNT_SHANNONS = 60_000_000  # 0.6 CKB


def rpc(method: str, params: list) -> dict:
    body = json.dumps(
        {"jsonrpc": "2.0", "id": 1, "method": method, "params": params},
        separators=(",", ":"),
    ).encode()
    request = urllib.request.Request(
        RPC,
        data=body,
        headers={
            "Content-Type": "application/json",
            "Authorization": "Bearer " + TOKEN_FILE.read_text(encoding="utf-8").strip(),
        },
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        payload = json.loads(response.read())
    if payload.get("error"):
        error = payload["error"]
        raise RuntimeError(f"{method} rejected ({error.get('code')})")
    return payload["result"]


def main() -> int:
    if OUTPUT.exists():
        raise SystemExit("Provider A invoice already exists; refusing to replace it")
    channels = rpc("list_channels", [{"only_pending": False}]).get("channels", [])
    ready = []
    for channel in channels:
        state = channel.get("state")
        state_name = state.get("state_name") if isinstance(state, dict) else state
        if state_name == "ChannelReady" and channel.get("enabled"):
            ready.append(channel)
    if not ready:
        raise SystemExit("Provider A has no enabled ready Fiber channel")
    node_id = rpc("node_info", []).get("node_id")
    if not node_id:
        raise SystemExit("Provider A node identity is unavailable")
    invoice = rpc(
        "new_invoice",
        [
            {
                "amount": hex(AMOUNT_SHANNONS),
                "description": "Twillby Provider A qualification purchase",
                "currency": "Fibt",
                "expiry": hex(1800),
                "final_expiry_delta": hex(86_400_000),
                "hash_algorithm": "ckb_hash",
                "allow_mpp": False,
                "allow_trampoline_routing": True,
            }
        ],
    )
    data = invoice.get("invoice", {}).get("data", {})
    if invoice.get("invoice", {}).get("currency") != "Fibt":
        raise SystemExit("Provider A returned the wrong invoice currency")
    if int(invoice.get("invoice", {}).get("amount", "0x0"), 16) != AMOUNT_SHANNONS:
        raise SystemExit("Provider A returned an invoice with the wrong amount")
    record = {
        "network": "Pudge testnet",
        "provider": "A",
        "destination_type": "ordinary Fiber FNN node",
        "node_id": node_id,
        "channel_id": ready[0].get("channel_id"),
        "payment_hash": data.get("payment_hash"),
        "amount_shannons": AMOUNT_SHANNONS,
        "invoice_address": invoice.get("invoice_address"),
        "currency": "Fibt",
        "created_at": invoice.get("invoice", {}).get("created_at"),
        "preimage_recorded": False,
        "invoice_status": "Open",
    }
    if not record["payment_hash"] or not record["invoice_address"]:
        raise SystemExit("Provider A invoice response omitted its public payment fields")
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(OUTPUT, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as stream:
        json.dump(record, stream, indent=2)
        stream.write("\n")
        stream.flush()
        os.fsync(stream.fileno())
    print(
        json.dumps(
            {
                "provider": "A",
                "payment_hash": record["payment_hash"],
                "amount_shannons": AMOUNT_SHANNONS,
                "invoice_address": record["invoice_address"],
                "expires_in_seconds": 1800,
            },
            separators=(",", ":"),
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
