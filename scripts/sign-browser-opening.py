#!/usr/bin/env python3
"""Sign exactly one browser-created Pudge channel funding transaction.

The browser retains the tenant signer and submits the signed transaction to its
tenant RPC. This helper only lends the separately controlled sponsor CKB wallet
signature after the browser has gated funding on both verified recovery lanes.
"""

from __future__ import annotations

import argparse
import json
import os
import pathlib
import subprocess
import sys


ROOT = pathlib.Path(__file__).resolve().parents[1]
RUNTIME = ROOT / ".runtime"
DEFAULT_SIGNER = pathlib.Path(
    "/home/timot/twillby-work/fiber-git-http1/target/debug/twillby-sponsor-funding-signer"
)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--opening",
        type=pathlib.Path,
        default=RUNTIME / "transactions/browser-consumer-opening.json",
    )
    parser.add_argument(
        "--signed-output",
        type=pathlib.Path,
        default=RUNTIME / "transactions/browser-consumer-signed.json",
    )
    parser.add_argument("--signer", type=pathlib.Path, default=DEFAULT_SIGNER)
    parser.add_argument(
        "--encrypted-key",
        type=pathlib.Path,
        default=RUNTIME / "state/rc2-testnet-sponsor/ckb/key",
    )
    parser.add_argument(
        "--password-file",
        type=pathlib.Path,
        default=RUNTIME / "secrets/sponsor-ckb-password.txt",
    )
    parser.add_argument(
        "--contracts-manifest",
        type=pathlib.Path,
        default=RUNTIME / "contracts/pudge-rc2/manifest.json",
    )
    parser.add_argument("--ckb-rpc", default="http://172.23.32.1:18116")
    parser.add_argument("--approved-contribution-shannons", type=int, default=20_000_000_000)
    parser.add_argument("--sign", action="store_true")
    parser.add_argument("--isolated-devnet", action="store_true")
    args = parser.parse_args()

    opening = json.loads(args.opening.read_text(encoding="utf-8"))
    tx = opening.get("unsigned_funding_tx")
    channel_id = opening.get("channel_id")
    if not isinstance(channel_id, str) or not isinstance(tx, dict):
        raise SystemExit("opening file is missing the public channel ID or unsigned transaction")
    inputs, outputs = tx.get("inputs", []), tx.get("outputs", [])
    if not inputs or not outputs:
        raise SystemExit("opening transaction has no inputs or outputs")
    if args.signed_output.exists():
        raise SystemExit("signed handoff already exists; refusing to overwrite it")
    if not args.sign:
        print(
            json.dumps(
                {
                    "channel_id": channel_id,
                    "input_count": len(inputs),
                    "output_count": len(outputs),
                    "contribution_shannons": args.approved_contribution_shannons,
                    "signature_created": False,
                },
                separators=(",", ":"),
            )
        )
        return 0

    command = [
        str(args.signer),
        "--encrypted-key",
        str(args.encrypted_key),
        "--password-file",
        str(args.password_file),
        "--contracts-manifest",
        str(args.contracts_manifest),
        "--ckb-rpc",
        args.ckb_rpc,
        "--approved-contribution-shannons",
        str(args.approved_contribution_shannons),
    ]
    if args.isolated_devnet:
        command.append("--isolated-devnet")
    result = subprocess.run(
        command,
        input=json.dumps({"unsigned_funding_tx": tx}, separators=(",", ":")),
        text=True,
        capture_output=True,
        timeout=120,
        check=False,
    )
    if result.returncode:
        print("sponsor signing rejected the transaction; no handoff was written", file=sys.stderr)
        if result.stderr.strip():
            print(result.stderr.strip(), file=sys.stderr)
        return result.returncode or 1
    signed_tx = json.loads(result.stdout)
    signed_inputs, signed_outputs = signed_tx.get("inputs", []), signed_tx.get("outputs", [])
    if signed_inputs != inputs or signed_outputs != outputs:
        raise SystemExit("signer changed the unsigned transaction inputs or outputs")
    if signed_tx.get("outputs_data") != tx.get("outputs_data"):
        raise SystemExit("signer changed the unsigned transaction output data")

    args.signed_output.parent.mkdir(parents=True, exist_ok=True)
    # O_EXCL ensures this single-use public transaction handoff cannot replace
    # an earlier signature if an operator accidentally reruns the command.
    fd = os.open(args.signed_output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as output:
        json.dump({"channel_id": channel_id, "signed_funding_tx": signed_tx}, output)
        output.write("\n")
        output.flush()
        os.fsync(output.fileno())
    print(
        json.dumps(
            {
                "channel_id": channel_id,
                "input_count": len(signed_inputs),
                "output_count": len(signed_outputs),
                "signature_created": True,
                "submitted": False,
            },
            separators=(",", ":"),
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
