#!/usr/bin/env python3
"""Execute one hosted hold-invoice payment on Pudge using the native SDK agent.

The preimage exists only in this process and the local agent request. It is never
written to disk, emitted to stdout, or included in the sanitized receipt. The
sponsor payment is submitted at most once; an ambiguous result is reconciled by
payment hash before any later operator decision.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import pathlib
import secrets
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone


ROOT = pathlib.Path(__file__).resolve().parents[1]
CONSUMER_CHANNEL = "0xbc2b53824367efb404b4972c9bcfc79967fb1837f9d880a5392b0c2cd2583cbf"
SPONSOR_CHANNEL = "0x1dd8f2fdc1062862f8117354373f3e6ad727ecd0b1d442e30c6d5c5356ef8225"
DEFAULT_STATUS = pathlib.Path("/home/timot/.local/share/twillby/rc2-consumer-native-01/status.json")
DEFAULT_SPONSOR_TOKEN = ROOT / ".runtime/secrets/node-operator-token.txt"


class RpcFailure(RuntimeError):
    def __init__(self, method: str, code: int | None):
        super().__init__(f"{method} RPC error ({code})")
        self.method = method
        self.code = code


def post_json(url: str, payload: dict, headers: dict[str, str], timeout: float = 30) -> dict:
    body = json.dumps(payload, separators=(",", ":")).encode()
    request = urllib.request.Request(
        url, data=body, headers={"Content-Type": "application/json", **headers}
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read())


def rpc(url: str, method: str, params: list, token: str, timeout: float = 30):
    body = post_json(
        url,
        {"jsonrpc": "2.0", "id": 1, "method": method, "params": params},
        {"Authorization": "Bearer " + token},
        timeout,
    )
    if body.get("error"):
        raise RpcFailure(method, body["error"].get("code"))
    return body.get("result")


def short_rpc(url: str, method: str, params: list, token: str):
    return rpc(url, method, params, token, timeout=20)


def channel(url: str, token: str, channel_id: str) -> dict:
    result = short_rpc(url, "list_channels", [{"only_pending": False}], token)
    found = next(
        (item for item in result.get("channels", []) if item.get("channel_id") == channel_id),
        None,
    )
    if found is None:
        raise RuntimeError("expected funded channel is unavailable")
    state = found.get("state")
    return {
        "channel_id": found.get("channel_id"),
        "state": state.get("state_name") if isinstance(state, dict) else state,
        "enabled": found.get("enabled"),
        "local_balance_shannons": int(found.get("local_balance", "0x0"), 16),
        "remote_balance_shannons": int(found.get("remote_balance", "0x0"), 16),
        "pending_tlc_count": len(found.get("pending_tlcs") or []),
    }


def invoice_state(url: str, token: str, payment_hash: str):
    try:
        result = short_rpc(url, "get_invoice", [{"payment_hash": payment_hash}], token)
        return result.get("status"), result
    except RpcFailure as failure:
        if failure.code in (-32000, -32001, -32004):
            return None, None
        raise


def payment_state(url: str, token: str, payment_hash: str):
    try:
        return short_rpc(url, "get_payment", [{"payment_hash": payment_hash}], token)
    except RpcFailure as failure:
        if failure.code in (-32000, -32001, -32004):
            return None
        raise


def safe_payment_fields(result):
    if not isinstance(result, dict):
        return None
    return {
        key: result.get(key)
        for key in (
            "payment_hash",
            "status",
            "created_at",
            "last_updated_at",
            "fee",
            "failed_error",
        )
        if key in result
    }


def rpc_error_code(error):
    if isinstance(error, RpcFailure):
        return error.code
    if isinstance(error, urllib.error.HTTPError):
        return error.code
    return None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--amount-shannons", type=int, default=100_000_000)
    parser.add_argument("--status-file", type=pathlib.Path, default=DEFAULT_STATUS)
    parser.add_argument("--sponsor-token-file", type=pathlib.Path, default=DEFAULT_SPONSOR_TOKEN)
    parser.add_argument("--tenant-rpc", default="http://127.0.0.1:18227")
    parser.add_argument("--sponsor-rpc", default="http://127.0.0.1:18228")
    parser.add_argument("--agent-control", default="http://127.0.0.1:18230")
    parser.add_argument("--receipt-dir", type=pathlib.Path, default=ROOT / "docs/evidence/receipts")
    parser.add_argument("--confirm-testnet-payment", action="store_true")
    args = parser.parse_args()
    if not args.confirm_testnet_payment:
        parser.error("pass --confirm-testnet-payment to authorize one Pudge testnet payment")
    if not 1 <= args.amount_shannons <= 10_000_000_000:
        parser.error("amount must be between 1 shannon and 100 CKB")

    status = json.loads(args.status_file.read_text(encoding="utf-8"))
    tenant_token = status.get("tenant_token")
    sponsor_token = args.sponsor_token_file.read_text(encoding="utf-8").strip()
    if not tenant_token or not sponsor_token:
        raise SystemExit("required local authentication is unavailable")

    preimage_bytes = secrets.token_bytes(32)
    preimage = "0x" + preimage_bytes.hex()
    payment_hash = "0x" + hashlib.blake2b(
        preimage_bytes, digest_size=32, person=b"ckb-default-hash"
    ).hexdigest()
    started = time.monotonic()
    started_utc = datetime.now(timezone.utc).isoformat()
    timing = {}
    baseline = {}
    receipt = {
        "network": "Pudge testnet",
        "currency": "Fibt",
        "software": {
            "fiber_version": "0.11.0-rc2",
            "fiber_commit": "b6f722f5a5459f56bc253547a713de69e4443b02",
            "signer": "fiber-lsp-sdk native manual-signing fixture",
        },
        "payment_hash": payment_hash,
        "amount_shannons": args.amount_shannons,
        "amount_ckb": args.amount_shannons / 100_000_000,
        "preimage_recorded": False,
        "started_at_utc": started_utc,
        "channels_before": baseline,
        "timings_ms": timing,
        "stages": {},
    }

    try:
        baseline["consumer"] = channel(args.tenant_rpc, tenant_token, CONSUMER_CHANNEL)
        baseline["sponsor"] = channel(args.sponsor_rpc, sponsor_token, SPONSOR_CHANNEL)
        if baseline["consumer"]["state"] != "ChannelReady" or baseline["consumer"]["pending_tlc_count"]:
            raise RuntimeError("consumer channel is not ready and settled before payment")
        if baseline["sponsor"]["state"] != "ChannelReady" or baseline["sponsor"]["pending_tlc_count"]:
            raise RuntimeError("sponsor route channel is not ready and settled before payment")

        now_ms = int(time.time() * 1000)
        invoice_params = {
            "amount": hex(args.amount_shannons),
            "description": "Twillby EC-PRE-02 hosted hold invoice",
            "currency": "Fibt",
            "payment_hash": payment_hash,
            "expiry": hex(3600),
            "final_expiry_delta": hex(86_400_000),
            "hash_algorithm": "ckb_hash",
            "allow_mpp": False,
            "allow_trampoline_routing": True,
        }
        invoice = short_rpc(args.tenant_rpc, "new_invoice", [invoice_params], tenant_token)
        invoice_data = invoice.get("invoice", {}).get("data", {})
        if invoice_data.get("payment_hash") != payment_hash:
            raise RuntimeError("created invoice hash did not match the local hold secret")
        if int(invoice.get("invoice", {}).get("amount", "0x0"), 16) != args.amount_shannons:
            raise RuntimeError("created invoice amount did not match local authorization")
        timing["invoice_creation"] = int((time.monotonic() - started) * 1000)
        receipt["invoice"] = {
            "created": True,
            "currency": invoice.get("invoice", {}).get("currency"),
            "amount_shannons": args.amount_shannons,
            "expires_in_seconds": 3600,
            "final_tlc_expiry_delta_ms": 86_400_000,
        }

        auth = {
            "type": "Invoice",
            "channel_id": CONSUMER_CHANNEL,
            "terms": {
                "payment_hash": payment_hash,
                "hash_algorithm": "ckb_hash",
                "inbound": True,
                "amount": args.amount_shannons,
                "expires_at_ms": now_ms + 3_000_000,
                "min_tlc_expiry_delta_ms": 60_000,
                # On the observed Pudge route, Fiber computed a final TLC expiry
                # about 76 hours ahead (three 24-hour routing windows plus margin).
                # Keep the wallet bound at seven days while limiting new acceptance
                # to the 50-minute invoice authorization window above.
                "max_tlc_expiry_ms": now_ms + 604_800_000,
            },
            "preimage": preimage,
        }
        post_json(args.agent_control + "/authorize", auth, {}, timeout=45)
        timing["local_invoice_authorization"] = int((time.monotonic() - started) * 1000)
        receipt["stages"]["local_manual_signer_invoice_authorization"] = "accepted"

        # This is the only sponsor send_payment call for this hash. If its HTTP
        # response is ambiguous, later iterations query the same payment hash.
        send_started = time.monotonic()
        send_error = None
        try:
            send_result = short_rpc(
                args.sponsor_rpc,
                "send_payment",
                [{"invoice": invoice["invoice_address"], "timeout": hex(600)}],
                sponsor_token,
            )
            receipt["stages"]["sponsor_send_rpc"] = "acknowledged"
            receipt["sponsor_payment_initial"] = safe_payment_fields(send_result)
        except Exception as error:  # query the existing operation; never resubmit
            send_error = error
            receipt["stages"]["sponsor_send_rpc"] = "ambiguous"
            receipt["sponsor_send_error_type"] = type(error).__name__
            receipt["sponsor_send_error_code"] = rpc_error_code(error)
        timing["sponsor_send_response"] = int((time.monotonic() - send_started) * 1000)

        receipt["stages"]["observed_invoice_status"] = None
        receipt["stages"]["independent_chain_checked_preimage_release"] = "not yet"
        receipt["stages"]["sponsor_payment_status"] = None
        deadline = time.monotonic() + 360
        released = False
        last_status = None
        while time.monotonic() < deadline:
            invoice_status, invoice_result = invoice_state(args.tenant_rpc, tenant_token, payment_hash)
            pay = payment_state(args.sponsor_rpc, sponsor_token, payment_hash)
            pay_status = pay.get("status") if isinstance(pay, dict) else None
            if invoice_status:
                last_status = str(invoice_status)
                receipt["stages"]["observed_invoice_status"] = last_status
            if pay_status:
                receipt["stages"]["sponsor_payment_status"] = str(pay_status)
                receipt["sponsor_payment_latest"] = safe_payment_fields(pay)

            if not released and str(invoice_status).lower() == "received":
                current = channel(args.tenant_rpc, tenant_token, CONSUMER_CHANNEL)
                if current["pending_tlc_count"] > 0:
                    release = {
                        "type": "ReleasePreimage",
                        "channel_id": CONSUMER_CHANNEL,
                        "payment_hash": payment_hash,
                        "preimage": preimage,
                        "target": "Invoice",
                    }
                    post_json(args.agent_control + "/authorize", release, {}, timeout=90)
                    released = True
                    receipt["stages"]["independent_chain_checked_preimage_release"] = "accepted by SDK verifier and invoice settlement RPC"
                    timing["preimage_release_authorization"] = int((time.monotonic() - started) * 1000)
            if str(invoice_status).lower() == "paid" and str(pay_status).lower() in ("success", "succeeded"):
                receipt["stages"]["economic_lifecycle"] = "received and paid"
                break
            if str(pay_status).lower() in ("failed", "cancelled"):
                receipt["stages"]["economic_lifecycle"] = "payment failed"
                break
            time.sleep(2)

        if send_error and receipt["stages"].get("sponsor_payment_status") is None:
            receipt["stages"]["economic_lifecycle"] = "ambiguous; original hash queried without retry"
        receipt["finished_at_utc"] = datetime.now(timezone.utc).isoformat()
        receipt["elapsed_ms"] = int((time.monotonic() - started) * 1000)
        receipt["timings_ms"]["end_to_end"] = receipt["elapsed_ms"]
        receipt["channels_after"] = {
            "consumer": channel(args.tenant_rpc, tenant_token, CONSUMER_CHANNEL),
            "sponsor": channel(args.sponsor_rpc, sponsor_token, SPONSOR_CHANNEL),
        }
        invoice_status, _ = invoice_state(args.tenant_rpc, tenant_token, payment_hash)
        pay = payment_state(args.sponsor_rpc, sponsor_token, payment_hash)
        receipt["final_invoice_status"] = invoice_status
        receipt["final_sponsor_payment"] = safe_payment_fields(pay)
        receipt["pending_tlcs_reconciled"] = (
            receipt["channels_after"]["consumer"]["pending_tlc_count"] == 0
            and receipt["channels_after"]["sponsor"]["pending_tlc_count"] == 0
        )
    except Exception as error:
        receipt["failure"] = {
            "stage": next(reversed(receipt["stages"]), "preflight"),
            "error_type": type(error).__name__,
            "rpc_error_code": rpc_error_code(error),
        }
        receipt["finished_at_utc"] = datetime.now(timezone.utc).isoformat()
        receipt["elapsed_ms"] = int((time.monotonic() - started) * 1000)
        receipt["timings_ms"]["end_to_end"] = receipt["elapsed_ms"]
        try:
            receipt["channels_after"] = {
                "consumer": channel(args.tenant_rpc, tenant_token, CONSUMER_CHANNEL),
                "sponsor": channel(args.sponsor_rpc, sponsor_token, SPONSOR_CHANNEL),
            }
        except Exception:
            receipt["channels_after"] = None
        invoice_status, _ = invoice_state(args.tenant_rpc, tenant_token, payment_hash)
        receipt["final_invoice_status"] = invoice_status
        receipt["final_sponsor_payment"] = safe_payment_fields(
            payment_state(args.sponsor_rpc, sponsor_token, payment_hash)
        )

    receipt["postimage_or_secret_in_receipt"] = False
    args.receipt_dir.mkdir(parents=True, exist_ok=True)
    receipt_path = args.receipt_dir / f"EC-PRE-02-incoming-{payment_hash[2:14]}.json"
    receipt_path.write_text(json.dumps(receipt, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(json.dumps({
        "receipt": str(receipt_path.relative_to(ROOT)),
        "payment_hash": payment_hash,
        "invoice_status": receipt.get("final_invoice_status"),
        "sponsor_payment_status": (receipt.get("final_sponsor_payment") or {}).get("status"),
        "consumer_channel_after": receipt.get("channels_after", {}).get("consumer") if receipt.get("channels_after") else None,
        "sponsor_channel_after": receipt.get("channels_after", {}).get("sponsor") if receipt.get("channels_after") else None,
        "elapsed_ms": receipt.get("elapsed_ms"),
        "preimage_recorded": False,
        "failure": receipt.get("failure"),
    }, indent=2, sort_keys=True))
    return 0 if receipt.get("final_invoice_status") == "Paid" and receipt.get("pending_tlcs_reconciled") else 2


if __name__ == "__main__":
    sys.exit(main())
