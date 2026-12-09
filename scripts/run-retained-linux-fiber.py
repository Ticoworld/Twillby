"""Run one of the admitted Pudge signer stores from the offline cutover copy."""
from pathlib import Path
import os
import sys

paths = {
    "treasury": "tw-wo005b-pudge/treasury",
    "provider": "tw-wo005b-pudge/provider",
    "member": "tw-wo005b-pudge/member",
    "rewards": "reward-payer-pudge-r1/payer",
    "lsp": "tw-wo006a-pudge/lsp",
    "sponsor-two": "sponsor-two",
}
root = Path("/home/twillbyops/twillby-native") / paths[sys.argv[1]]
binary = "/home/twillbyops/fnn"
if not Path("/etc/twillby/live-enabled").is_file() or not (root / "ckb/key").is_file():
    raise SystemExit("Fenced or retained signer store missing")
environment = {**os.environ, "FIBER_SECRET_KEY_PASSWORD": (root / "unlock").read_text().strip()}
os.chdir(root)
os.execve(binary, [binary, "-d", str(root), "-c", str(root / "config.yml")], environment)
