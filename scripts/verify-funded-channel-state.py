#!/usr/bin/env python3
"""Read-only, secret-safe snapshot of the qualified Pudge channels and cells."""

import argparse
import json
import pathlib
import urllib.request

CONSUMER_CHANNEL = "0xbc2b53824367efb404b4972c9bcfc79967fb1837f9d880a5392b0c2cd2583cbf"
SPONSOR_CHANNEL = "0x1dd8f2fdc1062862f8117354373f3e6ad727ecd0b1d442e30c6d5c5356ef8225"
CONSUMER_FUNDING_TX = "0x7d4b5be5b1292441c0c4234016924c9960e09f9ce5a300ac093d6ea95f5de945"
SPONSOR_FUNDING_TX = "0x53ae73f70ea43a5f6c328c56ea2b30bede5aeecc9ac94f58cede940fba117d55"


def rpc(url: str, method: str, params: list, token: str | None = None):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode()
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    request = urllib.request.Request(url, data=body, headers=headers)
    with urllib.request.urlopen(request, timeout=20) as response:
        result = json.loads(response.read())
    if result.get("error"):
        error = result["error"]
        raise RuntimeError(f"{method} failed: {error.get('code')} {error.get('message', '')}")
    return result["result"]


def channel_snapshot(url: str, token: str, channel_id: str):
    result = rpc(url, "list_channels", [{"only_pending": False}], token)
    channels = result.get("channels", [])
    channel = next((item for item in channels if item.get("channel_id") == channel_id), None)
    if channel is None:
        raise RuntimeError(f"channel not found: {channel_id}")
    return {
        "channel_id": channel.get("channel_id"),
        "state": channel.get("state"),
        "enabled": channel.get("enabled"),
        "funding_outpoint": channel.get("channel_outpoint"),
        "local_balance_shannons_hex": channel.get("local_balance"),
        "remote_balance_shannons_hex": channel.get("remote_balance"),
        "pending_tlc_count": len(channel.get("pending_tlcs") or []),
        "failure_detail": channel.get("failure_detail"),
    }


def cell_snapshot(url: str, tx_hash: str, index: int):
    result = rpc(url, "get_live_cell", [{"tx_hash": tx_hash, "index": hex(index)}, True])
    cell = result.get("cell") or {}
    output = cell.get("output") or {}
    return {
        "outpoint": f"{tx_hash}:{index}",
        "status": result.get("status"),
        "capacity_shannons_hex": output.get("capacity"),
    }


def tx_snapshot(url: str, tx_hash: str):
    result = rpc(url, "get_transaction", [tx_hash, "0x2"])
    status = result.get("tx_status") or {}
    return {
        "transaction_hash": tx_hash,
        "status": status.get("status"),
        "block_hash": status.get("block_hash"),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--tenant-status-file", required=True, type=pathlib.Path)
    parser.add_argument("--sponsor-token-file", required=True, type=pathlib.Path)
    parser.add_argument("--extra-tenant-status-file", type=pathlib.Path)
    parser.add_argument("--extra-channel-id")
    parser.add_argument("--extra-funding-tx")
    parser.add_argument("--tenant-rpc", default="http://127.0.0.1:18227")
    parser.add_argument("--sponsor-rpc", default="http://127.0.0.1:18228")
    parser.add_argument("--ckb-rpc", default="http://172.23.32.1:18116/")
    args = parser.parse_args()

    tenant_token = json.loads(args.tenant_status_file.read_text(encoding="utf-8")).get("tenant_token")
    sponsor_token = args.sponsor_token_file.read_text(encoding="utf-8").strip()
    if not tenant_token or not sponsor_token:
        raise SystemExit("required local credential is missing")

    result = {
        "consumer_channel": channel_snapshot(args.tenant_rpc, tenant_token, CONSUMER_CHANNEL),
        "sponsor_route_channel": channel_snapshot(args.sponsor_rpc, sponsor_token, SPONSOR_CHANNEL),
        "transactions": [
            tx_snapshot(args.ckb_rpc, SPONSOR_FUNDING_TX),
            tx_snapshot(args.ckb_rpc, CONSUMER_FUNDING_TX),
        ],
        "cells": [
            cell_snapshot(args.ckb_rpc, SPONSOR_FUNDING_TX, 0),
            cell_snapshot(args.ckb_rpc, CONSUMER_FUNDING_TX, 0),
            cell_snapshot(args.ckb_rpc, CONSUMER_FUNDING_TX, 1),
            cell_snapshot(args.ckb_rpc, CONSUMER_FUNDING_TX, 2),
        ],
        "secrets_printed": False,
    }
    if args.extra_tenant_status_file or args.extra_channel_id or args.extra_funding_tx:
        if not (args.extra_tenant_status_file and args.extra_channel_id and args.extra_funding_tx):
            raise SystemExit("extra tenant status, channel ID, and funding transaction are required together")
        extra_token = json.loads(args.extra_tenant_status_file.read_text(encoding="utf-8")).get("tenant_token")
        if not extra_token:
            raise SystemExit("extra tenant credential is missing")
        result["provider_b"] = channel_snapshot(args.tenant_rpc, extra_token, args.extra_channel_id)
        result["provider_b_transaction"] = tx_snapshot(args.ckb_rpc, args.extra_funding_tx)
        result["provider_b_funding_cell"] = cell_snapshot(args.ckb_rpc, args.extra_funding_tx, 0)
    print(json.dumps(result, indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
