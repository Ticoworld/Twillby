"""Start the retained Pudge nodes with their existing configs and encrypted stores."""
import os
from pathlib import Path
import socket
import subprocess

root = Path.home() / "twillby-work"
binary = Path("/mnt/c/Users/timot/Desktop/2026/CKB/Twillby/.runtime/toolchain/fiber-v0.11.0-rc2/fnn")
nodes = {
    "tw-wo005b-pudge/treasury": 18514,
    "tw-wo005b-pudge/provider": 18515,
    "tw-wo005b-pudge/member": 18516,
    "reward-payer-pudge-r1/payer": 18765,
    "tw-wo006a-pudge/lsp": 18614,
}
for relative, port in nodes.items():
    with socket.socket() as probe:
        if probe.connect_ex(("127.0.0.1", port)) == 0:
            continue
    node = root / relative
    if not (node / "config.yml").is_file() or not (node / "ckb/key").is_file():
        raise RuntimeError(f"Retained configuration or signer missing for {relative}")
    env = {**os.environ, "FIBER_SECRET_KEY_PASSWORD": (node / "unlock").read_text().strip()}
    with (node / "release-restart.log").open("a") as log:
        subprocess.Popen(
            [str(binary), "-d", str(node), "-c", str(node / "config.yml")],
            env=env, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
            start_new_session=True, cwd=node,
        )
