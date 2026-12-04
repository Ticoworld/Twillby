#!/usr/bin/env python3
"""Create and settle one Provider B hold invoice using its independent SDK signer."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import pathlib
import secrets
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone


ROOT = pathlib.Path(__file__).resolve().parents[1]
DEFAULT_STATUS = pathlib.Path("/home/timot/.local/share/twillby/provider-b-hosted-01/status.json")
DEFAULT_RECEIPT = ROOT / "docs/evidence/receipts/EC-PRE-02-provider-b.json"
TENANT_RPC = "http://127.0.0.1:18227"
AGENT_CONTROL = "http://127.0.0.1:18231"
LSP_NODE_ID = "034ab006fad09eb9b9610f6f13d6cff3b378d1c3bef46b642b3cebd56675ef140f"


class RpcError(RuntimeError):
    def __init__(self, method: str, code: int | None):
        super().__init__(f"{method} RPC rejected ({code})")
        self.code = code


def post_json(url: str, payload: dict, token: str | None = None, timeout: int = 30) -> dict:
    request = urllib.request.Request(
        url,
        data=json.dumps(payload, separators=(",", ":")).encode(),
        headers={
            "Content-Type": "application/json",
            **({"Authorization": "Bearer " + token} if token else {}),
        },
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read())


def rpc(url: str, method: str, params: list, token: str, timeout: int = 30):
    response = post_json(
        url,
        {"jsonrpc": "2.0", "id": 1, "method": method, "params": params},
        token,
        timeout,
    )
    if response.get("error"):
        raise RpcError(method, response["error"].get("code"))
    return response.get("result")


def channel(url: str, token: str, channel_id: str) -> dict:
    channels = rpc(url, "list_channels", [{"only_pending": False}], token).get("channels", [])
    found = next((entry for entry in channels if entry.get("channel_id") == channel_id), None)
    if found is None:
        raise RuntimeError("Provider B channel is unavailable")
    state = found.get("state")
    return {
        "channel_id": found.get("channel_id"),
        "state": state.get("state_name") if isinstance(state, dict) else state,
        "enabled": found.get("enabled"),
        "local_balance_shannons": int(found.get("local_balance", "0x0"), 16),
        "remote_balance_shannons": int(found.get("remote_balance", "0x0"), 16),
        "pending_tlcs": [
            {
                "payment_hash": tlc.get("payment_hash"),
                "amount_shannons": int(tlc.get("amount", "0x0"), 16),
                "status": str(tlc.get("status")),
            }
            for tlc in (found.get("pending_tlcs") or [])
        ],
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--status-file", type=pathlib.Path, default=DEFAULT_STATUS)
    parser.add_argument("--agent-control", default=AGENT_CONTROL)
    parser.add_argument("--tenant-rpc", default=TENANT_RPC)
    parser.add_argument("--amount-shannons", type=int, default=40_000_001)
    parser.add_argument("--wait-seconds", type=int, default=1800)
    parser.add_argument("--receipt", type=pathlib.Path, default=DEFAULT_RECEIPT)
    args = parser.parse_args()
    if args.amount_shannons < 1 or args.amount_shannons > 10_000_000_000:
        parser.error("amount must be between 1 shannon and 100 CKB")

    status = json.loads(args.status_file.read_text(encoding="utf-8"))
    token = status.get("tenant_token")
    channel_ids = status.get("bound_channel_ids", [])
    if not token or not channel_ids:
        raise SystemExit("Provider B has no registered signer or bound channel")
    channel_id = channel_ids[0]
    before = channel(args.tenant_rpc, token, channel_id)
    if before["state"] != "ChannelReady" or before["pending_tlcs"]:
        raise SystemExit("Provider B must start with a ready channel and no pending TLCs")

    preimage_bytes = bytearray(secrets.token_bytes(32))
    preimage = "0x" + preimage_bytes.hex()
    payment_hash = "0x" + hashlib.blake2b(
        bytes(preimage_bytes), digest_size=32, person=b"ckb-default-hash"
    ).hexdigest()
    now_ms = int(time.time() * 1000)
    invoice = rpc(
        args.tenant_rpc,
        "new_invoice",
        [
            {
                "amount": hex(args.amount_shannons),
                "description": "Twillby Provider B qualification purchase",
                "currency": "Fibt",
                "payment_hash": payment_hash,
                "expiry": hex(1800),
                "final_expiry_delta": hex(86_400_000),
                "hash_algorithm": "ckb_hash",
                "allow_mpp": False,
                "allow_trampoline_routing": True,
            }
        ],
        token,
    )
    invoice_data = invoice.get("invoice", {}).get("data", {})
    if invoice_data.get("payment_hash") != payment_hash:
        raise RuntimeError("Provider B invoice hash differs from its local preimage")
    if int(invoice.get("invoice", {}).get("amount", "0x0"), 16) != args.amount_shannons:
        raise RuntimeError("Provider B invoice amount differs from the approved amount")

    terms = {
        "payment_hash": payment_hash,
        "hash_algorithm": "ckb_hash",
        "inbound": True,
        "amount": args.amount_shannons,
        "expires_at_ms": now_ms + 3_000_000,
        "min_tlc_expiry_delta_ms": 60_000,
        "max_tlc_expiry_ms": now_ms + 604_800_000,
    }
    post_json(
        args.agent_control + "/authorize",
        {
            "type": "Invoice",
            "channel_id": channel_id,
            "terms": terms,
            "preimage": preimage,
        },
        timeout=45,
    )
    started = time.monotonic()
    created_at = datetime.now(timezone.utc).isoformat()
    public = {
        "network": "Pudge testnet",
        "currency": "Fibt",
        "provider": "B",
        "destination_type": "separate Hosted LSP tenant with independent SDK signer",
        "provider_tenant_id": status["tenant_id"],
        "channel_id": channel_id,
        "payment_hash": payment_hash,
        "amount_shannons": args.amount_shannons,
        "invoice_address": invoice["invoice_address"],
        "created_at_utc": created_at,
        "expires_in_seconds": 1800,
        "preimage_recorded": False,
    }
    print(json.dumps(public, separators=(",", ":")), flush=True)
    receipt = {
        **public,
        "invoice_received_at_utc": None,
        "preimage_release_sdk_authorized": False,
        "settlement_acknowledged": False,
        "channels_before": before,
        "channels_after": None,
        "timings_ms": {},
        "preimage_or_token_recorded": False,
    }
    deadline = time.monotonic() + args.wait_seconds
    release_attempted = False
    while time.monotonic() < deadline:
        state = rpc(args.tenant_rpc, "get_invoice", [{"payment_hash": payment_hash}], token)
        invoice_status = str(state.get("status", "")).lower()
        current = channel(args.tenant_rpc, token, channel_id)
        matching = any(tlc["payment_hash"] == payment_hash for tlc in current["pending_tlcs"])
        if invoice_status == "received" and matching and not release_attempted:
            receipt["invoice_received_at_utc"] = datetime.now(timezone.utc).isoformat()
            release_attempted = True
            try:
                post_json(
                    args.agent_control + "/authorize",
                    {
                        "type": "ReleasePreimage",
                        "channel_id": channel_id,
                        "payment_hash": payment_hash,
                        "preimage": preimage,
                        "target": "Invoice",
                    },
                    timeout=90,
                )
                receipt["preimage_release_sdk_authorized"] = True
                receipt["settlement_acknowledged"] = True
            except Exception as error:
                # The request may have reached the LSP; reconcile the same invoice
                # and never resend the preimage after an ambiguous acknowledgement.
                receipt["settlement_acknowledgement"] = "ambiguous"
                receipt["settlement_error_type"] = type(error).__name__
            receipt["timings_ms"]["received_to_sdk_settlement_ack"] = int(
                (time.monotonic() - started) * 1000
            )
        if invoice_status == "paid" and not current["pending_tlcs"]:
            receipt["channels_after"] = current
            receipt["invoice_status"] = "Paid"
            receipt["pending_tlcs_reconciled"] = not current["pending_tlcs"]
            receipt["elapsed_ms"] = int((time.monotonic() - started) * 1000)
            if not receipt["invoice_received_at_utc"]:
                receipt["invoice_received_at_utc"] = datetime.now(timezone.utc).isoformat()
            break
        time.sleep(1)
    else:
        current = channel(args.tenant_rpc, token, channel_id)
        state = rpc(args.tenant_rpc, "get_invoice", [{"payment_hash": payment_hash}], token)
        receipt["channels_after"] = current
        receipt["invoice_status"] = state.get("status")
        receipt["pending_tlcs_reconciled"] = not current["pending_tlcs"]
        receipt["elapsed_ms"] = int((time.monotonic() - started) * 1000)
        receipt["timeout"] = True

    args.receipt.parent.mkdir(parents=True, exist_ok=True)
    args.receipt.write_text(json.dumps(receipt, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    try:
        os.chmod(args.receipt, 0o600)
    except OSError:
        pass
    preimage_bytes[:] = b"\x00" * len(preimage_bytes)
    preimage = ""
    print(
        json.dumps(
            {
                "receipt": str(args.receipt.relative_to(ROOT))
                if args.receipt.is_relative_to(ROOT)
                else str(args.receipt),
                "payment_hash": payment_hash,
                "invoice_status": receipt.get("invoice_status"),
                "pending_tlcs_reconciled": receipt.get("pending_tlcs_reconciled"),
                "preimage_recorded": False,
                "elapsed_ms": receipt.get("elapsed_ms"),
            },
            separators=(",", ":"),
        ),
        flush=True,
    )
    return 0 if receipt.get("invoice_status") == "Paid" and receipt.get("pending_tlcs_reconciled") else 2


if __name__ == "__main__":
    raise SystemExit(main())
