"""Renew retained public RPC credentials by preserving every signed policy block."""
import os
from pathlib import Path
import re
import subprocess
from datetime import datetime, timezone, timedelta

root = Path.home() / "twillby-work"
cli = Path(os.environ.get("TWILLBY_BISCUIT_CLI", Path.home() / ".cargo/bin/biscuit"))
signer = Path(os.environ.get("TWILLBY_BISCUIT_SIGNER", root / "tw-wo003-devnet/tests/nodes/biscuit-test-private-key"))
public = "ed25519/17b172749be74276f0ed35a5d0685752684a3c5722114bba447a2f301136db79"
credentials = {
    "tw-wo005b-pudge": ("observer", "payer", "invoice-manager", "gateway-observer", "gateway-payer"),
    "reward-payer-pudge-r1": ("observer", "payer"),
    "tw-wo006a-pudge": ("observer-006b-r1", "registration-006b-r1"),
}
os.umask(0o077)
now = datetime.now(timezone.utc)
stamp = now.strftime("%Y%m%dT%H%M%SZ")
expiry = re.compile(r"(check if time\(\$time\), \$time <= )(\d{4}-\d\d-\d\dT[0-9:.]+Z)(;)")

def inspect(path):
    report = subprocess.check_output([cli, "inspect", path, "--public-key", public], text=True)
    blocks = re.findall(r"== Datalog v[\d.]+ ==\n(.*?)\n\s*== Revocation id ==", report, re.S)
    if not blocks or len(expiry.findall(blocks[0])) != 1:
        raise RuntimeError(f"Unexpected signed policy for {path.name}")
    return [block.strip() for block in blocks]

prepared = []
manifest = os.environ.get("TWILLBY_RPC_CREDENTIAL_FILES")
if manifest:
    paths = [Path(value) for value in manifest.split(":")]
else:
    paths = [root / directory / "secrets" / (role + ".biscuit")
             for directory, roles in credentials.items() for role in roles]
for active in paths:
    role = active.name
    original = inspect(active)
    old = datetime.fromisoformat(expiry.search(original[0])[2].replace("Z", "+00:00"))
    if old > now + timedelta(hours=2):
        continue
    expected = original.copy()
    renewed = (now + timedelta(hours=12)).strftime("%Y-%m-%dT%H:%M:%SZ")
    expected[0] = expiry.sub(lambda match: match[1] + renewed + match[3], expected[0])
    policy = active.with_suffix(".renewing-policy-" + stamp)
    policy.write_text(expected[0] + "\n")
    candidate = active.with_suffix(".renewing-" + stamp)
    with candidate.open("xb") as output:
        subprocess.run([cli, "generate", "--private-key-file", signer, policy], stdout=output, stderr=subprocess.DEVNULL, check=True)
    policy.unlink()
    for index, block in enumerate(expected[1:]):
        attenuated = active.with_suffix(f".attenuating-{stamp}-{index}")
        with attenuated.open("xb") as output:
            subprocess.run([cli, "attenuate", candidate, "--block", block], stdout=output, stderr=subprocess.DEVNULL, check=True)
        attenuated.replace(candidate)
    if inspect(candidate) != expected:
        raise RuntimeError(f"Renewed policy differs for {role}")
    prepared.append((active, candidate))
for active, candidate in prepared:
    backup = active.with_suffix(".previous-" + stamp)
    os.link(active, backup)
    candidate.replace(active)
    print(f"Renewed {active.parents[1].name}/{active.stem}")
