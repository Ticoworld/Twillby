#!/usr/bin/env python3
"""Fetch and verify the RC2 Fiber contract cells deployed on Pudge testnet.

The artifacts are runtime inputs for the test-only matching SDK agent. They are
written under ignored .runtime storage and are never committed to this project.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import struct
import urllib.request
from pathlib import Path


DEPLOYMENTS = {
    "auth": {
        "out_point": {
            "tx_hash": "0x12c569a258dd9c5bd99f632bb8314b1263b90921ba31496467580d6b79dd14a7",
            "index": "0x0",
        },
        "type_id_args": None,
        "fiber_script_hash": None,
    },
    "funding-lock": {
        "out_point": {
            "tx_hash": "0x12c569a258dd9c5bd99f632bb8314b1263b90921ba31496467580d6b79dd14a7",
            "index": "0x1",
        },
        "type_id_args": "0x3cb7c0304fe53f75bb5727e2484d0beae4bd99d979813c6fc97c3cca569f10f6",
        "fiber_script_hash": "0x6c67887fe201ee0c7853f1682c0b77c0e6214044c156c7558269390a8afa6d7c",
    },
    "commitment-lock": {
        "out_point": {
            "tx_hash": "0x764260c9cdd1f154b3942143a0aae01e4221287f94fca8c6f8945967c115331d",
            "index": "0x0",
        },
        "type_id_args": "0xf7e458887495cf70dd30d1543cad47dc1dfe9d874177bf19291e4db478d5751b",
        "fiber_script_hash": "0x740dee83f87c6f309824d8fd3fbdd3c8380ee6fc9acc90b1a748438afcdf81d8",
    },
}

TYPE_ID_CODE_HASH = "0x00000000000000000000000000000000000000000000000000545950455f4944"


def ckb_hash(data: bytes) -> str:
    return "0x" + hashlib.blake2b(
        data, digest_size=32, person=b"ckb-default-hash"
    ).hexdigest()


def script_hash(script: dict) -> str:
    code_hash = bytes.fromhex(script["code_hash"][2:])
    args = bytes.fromhex(script["args"][2:])
    hash_type = {"data": 0, "type": 1, "data1": 2, "data2": 4}[script["hash_type"]]
    total_size = 53 + len(args)
    molecule = (
        struct.pack("<IIII", total_size, 16, 48, 49)
        + code_hash
        + bytes([hash_type])
        + struct.pack("<I", len(args))
        + args
    )
    return ckb_hash(molecule)


def rpc(url: str, method: str, params: list) -> dict:
    request = urllib.request.Request(
        url,
        data=json.dumps(
            {"jsonrpc": "2.0", "id": 1, "method": method, "params": params}
        ).encode(),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        payload = json.load(response)
    if payload.get("error"):
        raise RuntimeError(f"{method} failed: {payload['error']}")
    return payload["result"]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--rpc-url", default="https://testnet.ckbapp.dev")
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=Path(".runtime/contracts/pudge-rc2"),
    )
    args = parser.parse_args()
    args.out_dir.mkdir(parents=True, exist_ok=True)

    manifest = {
        "network": "pudge-testnet",
        "genesis_hash": "0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606",
        "funding_deps": [
            {
                "out_point": DEPLOYMENTS["funding-lock"]["out_point"],
                "dep_type": 0,
            },
            {"out_point": DEPLOYMENTS["auth"]["out_point"], "dep_type": 0},
        ],
        "commitment_deps": [],
        "contracts": {},
    }
    consensus = rpc(args.rpc_url, "get_consensus", [])
    if consensus.get("genesis_hash") != manifest["genesis_hash"]:
        raise RuntimeError("the RPC endpoint is not the pinned Pudge testnet")
    epoch_target_seconds = int(consensus["epoch_duration_target"], 16)
    manifest["epoch_duration_ms"] = epoch_target_seconds * 1000
    genesis = rpc(args.rpc_url, "get_block_by_number", ["0x0"])
    genesis_transactions = genesis.get("transactions", [])
    if len(genesis_transactions) < 2:
        raise RuntimeError("Pudge genesis block is missing the secp256k1 dep group")
    manifest["commitment_deps"] = [
        {
            "out_point": DEPLOYMENTS["commitment-lock"]["out_point"],
            "dep_type": 0,
        },
        {"out_point": DEPLOYMENTS["auth"]["out_point"], "dep_type": 0},
        {
            "out_point": {"tx_hash": genesis_transactions[1]["hash"], "index": "0x0"},
            "dep_type": 1,
        },
    ]

    for name, expected in DEPLOYMENTS.items():
        result = rpc(args.rpc_url, "get_live_cell", [expected["out_point"], True])
        if result.get("status") != "live":
            raise RuntimeError(f"deployed {name} cell is not live: {result.get('status')}")
        cell = result["cell"]
        content = cell["data"]["content"]
        data = bytes.fromhex(content.removeprefix("0x"))
        data_hash = ckb_hash(data)
        if data_hash != cell["data"]["hash"]:
            raise RuntimeError(f"{name} data hash does not match the independent RPC response")

        type_script = cell["output"].get("type")
        observed_type_id_args = None
        observed_fiber_script_hash = None
        if expected["type_id_args"] is not None:
            if type_script is None:
                raise RuntimeError(f"{name} deployment has no Type-ID script")
            if (
                type_script["code_hash"] != TYPE_ID_CODE_HASH
                or type_script["hash_type"] != "type"
                or type_script["args"] != expected["type_id_args"]
            ):
                raise RuntimeError(f"{name} Type-ID script does not match the pinned deployment")
            observed_type_id_args = type_script["args"]
            observed_fiber_script_hash = script_hash(type_script)
            if observed_fiber_script_hash != expected["fiber_script_hash"]:
                raise RuntimeError(f"{name} Fiber script hash does not match the RC2 Pudge config")

        file_path = args.out_dir / name
        file_path.write_bytes(data)
        manifest["contracts"][name] = {
            "out_point": expected["out_point"],
            "data_bytes": len(data),
            "data_hash": data_hash,
            "type_id_args": observed_type_id_args,
            "fiber_script_hash": observed_fiber_script_hash,
            "fiber_script": (
                {
                    "code_hash": observed_fiber_script_hash,
                    "hash_type": "type",
                    "args": "0x",
                }
                if observed_fiber_script_hash is not None
                else None
            ),
        }
        print(
            f"{name}: live; {len(data)} bytes; data_hash={data_hash}; "
            f"fiber_script_hash={observed_fiber_script_hash or 'n/a'}"
        )

    manifest_path = args.out_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(
        f"Pudge consensus epoch target: {epoch_target_seconds}s; "
        f"manifest written to {manifest_path}"
    )


if __name__ == "__main__":
    main()
