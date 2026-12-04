#!/usr/bin/env python3
"""Start a separate, restricted SDK signer identity for Provider B qualification."""

from __future__ import annotations

import os
import argparse
import pathlib
import socket
import subprocess
import sys
import time


ROOT = pathlib.Path(__file__).resolve().parents[1]
STATE = pathlib.Path("/home/timot/.local/share/twillby/provider-b-hosted-01")
STATUS = STATE / "status.json"
RUNTIME = ROOT / ".runtime"
AGENT = pathlib.Path(
    "/home/timot/twillby-work/fiber-git-http1/target/debug/fiber-lsp-sdk-agent"
)
LSP_NODE_ID = "034ab006fad09eb9b9610f6f13d6cff3b378d1c3bef46b642b3cebd56675ef140f"
CONTROL = "127.0.0.1:18231"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--configure-chain",
        action="store_true",
        help="enable the independent chain verifier for provider-side preimage release",
    )
    args = parser.parse_args()
    token_file = RUNTIME / "secrets/operator-token.txt"
    log_file = RUNTIME / "logs/provider-b-agent.log"
    if not AGENT.is_file() or not token_file.is_file():
        raise SystemExit("the existing RC2 SDK agent or local operator credential is unavailable")
    recovering = STATE.exists() and any(STATE.iterdir())
    if recovering and not all((STATE / name).is_file() for name in ("root.key", "agent.json")):
        raise SystemExit("Provider B has incomplete signer state; refusing to replace or initialize over it")
    STATE.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(STATE, 0o700)
    # Status is regenerated from the preserved signer store on restart. The
    # encrypted/local root and persisted tenant token are never replaced.
    try:
        with socket.create_connection(("127.0.0.1", 18231), timeout=0.5):
            raise SystemExit("Provider B agent already owns control port 18231")
    except OSError:
        pass

    env = os.environ.copy()
    env["FIBER_LSP_SDK_AGENT_OPERATOR_TOKEN"] = token_file.read_text(encoding="utf-8").strip()
    command = [
        str(AGENT),
        "--rpc",
        "http://127.0.0.1:18227",
        "--ws-rpc",
        "ws://127.0.0.1:18229",
        "--store",
        str(STATE),
        "--lsp-node-id",
        LSP_NODE_ID,
        "--status-file",
        str(STATUS),
        "--control-addr",
        CONTROL,
        "--contracts-dir",
        str(RUNTIME / "contracts/pudge-rc2"),
        "--ckb-rpc",
        "http://172.23.32.1:18116",
    ]
    if not args.configure_chain:
        command.append("--skip-chain-config")
    log_file.parent.mkdir(parents=True, exist_ok=True)
    previous_log_size = log_file.stat().st_size if log_file.exists() else 0
    with log_file.open("ab", buffering=0) as log:
        os.chmod(log_file, 0o600)
        process = subprocess.Popen(
            command,
            stdin=subprocess.DEVNULL,
            stdout=log,
            stderr=subprocess.STDOUT,
            env=env,
            close_fds=True,
            start_new_session=True,
            preexec_fn=lambda: os.umask(0o077),
        )
    for _ in range(900):
        if process.poll() is not None:
            raise SystemExit("Provider B agent exited during startup; inspect its private runtime log")
        try:
            with log_file.open("rb") as log:
                log.seek(previous_log_size)
                ready = b"hosted LSP SDK agent ready" in log.read()
        except OSError:
            ready = False
        if ready and STATUS.is_file():
            os.chmod(STATUS, 0o600)
            print(
                "Provider B signer agent reopened; preserved tenant status is stored with mode 0600"
                if recovering
                else "Provider B signer agent started; fresh tenant status is stored with mode 0600"
            )
            return 0
        time.sleep(0.2)
    print("Provider B agent is still initializing; process state was preserved", file=sys.stderr)
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
