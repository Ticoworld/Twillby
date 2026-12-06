"""Recover absent retained devnet services; never reset state or replay payments.

Use the existing protected node-1 wrapper password and upstream fixture loading
for nodes 2/3. No key/password/token is emitted. Native auth is added to nodes 1/2
using the existing public root; node 3's existing configuration stays unchanged.
"""
import json
import os
import pathlib
import re
import socket
import subprocess
import time

base = pathlib.Path('/home/timot/twillby-work/tw-wo003-devnet')
authority = pathlib.Path('/home/timot/twillby-work/tw-wo004-authority')
binary = pathlib.Path('/home/timot/twillby-work/fiber-git-http1/target/debug/fnn')
ckb = pathlib.Path('/home/timot/ayrvo-wo02d-tools/extracted/ckb_v0.210.0_x86_64-unknown-linux-gnu-portable/ckb')
data = base / 'tests/deploy/node-data'
public = 'ed25519/17b172749be74276f0ed35a5d0685752684a3c5722114bba447a2f301136db79'
os.umask(0o077)
receipt = authority / 'resume-absent-devnet-r1.json'
with receipt.open('x') as target:
    target.write('{"state":"preflight"}\n')

def save(record):
    receipt.write_text(json.dumps(record, indent=2) + '\n', encoding='utf-8')

for proc in pathlib.Path('/proc').iterdir():
    if not proc.name.isdecimal():
        continue
    try:
        command = (proc / 'cmdline').read_bytes().replace(b'\0', b' ').decode(errors='replace')
    except (OSError, PermissionError):
        continue
    if (str(data) in command or any(str(base / f'tests/nodes/{n}') in command for n in (1, 2, 3))) and ('fnn' in command or '/ckb ' in command):
        raise RuntimeError('Retained service is still present; preserving it')

configs = {n: base / f'tests/nodes/{n}/config.yml' for n in (1, 2, 3)}
ports = [8114, 8115]
for path in configs.values():
    text = path.read_text(encoding='utf-8')
    ports += [int(value) for value in re.findall(r'^\s*listening_addr:\s*(?:127\.0\.0\.1:|/ip4/127\.0\.0\.1/tcp/)(\d+)', text, re.M)]
for port in ports:
    with socket.socket() as probe:
        probe.bind(('127.0.0.1', port))
for path in (binary, ckb, data / 'data/db/CURRENT'):
    if not path.exists():
        raise RuntimeError('Retained binary or current chain state missing')

for n in (1, 2):
    path = configs[n]
    text = path.read_text(encoding='utf-8')
    if 'biscuit_public_key' in text:
        raise RuntimeError('Existing auth configuration preserved for inspection')
    with path.with_suffix('.before-authority.yml').open('x') as target:
        target.write(text)
    path.write_text(text.replace('rpc:\n', 'rpc:\n  biscuit_public_key: ' + public + '\n', 1), encoding='utf-8')

logs = authority / 'logs'
logs.mkdir(mode=0o700, exist_ok=True)
record = {'network': 'isolated-devnet', 'state': 'starting-absent-services', 'processes': [],
          'retainedStateReset': False, 'historicalPaymentsReplayed': False,
          'nativeAuthAddedToNodes': [1, 2], 'existingRootChanged': False}
save(record)
with (logs / 'retained-ckb-r1.log').open('xb') as log:
    process = subprocess.Popen([str(ckb), '-C', str(data), 'run'], cwd=base,
                               stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
                               start_new_session=True)
record['processes'].append({'service': 'ckb', 'pid': process.pid, 'rpc': 8114})
save(record)
for attempt in range(40):
    try:
        with socket.create_connection(('127.0.0.1', 8114), timeout=1):
            break
    except OSError:
        if process.poll() is not None:
            raise RuntimeError('CKB exited; inspect protected local log')
        time.sleep(0.25)
else:
    raise RuntimeError('CKB startup not confirmed')

fixture = (base / 'tests/nodes/start.sh').read_text(encoding='utf-8')
for n in (1, 2, 3):
    if n == 1:
        password = (base / 'secrets/node1-password').read_text().strip()
    else:
        match = re.search(r"FIBER_SECRET_KEY_PASSWORD='([^']+)' LOG_PREFIX=\$'\[node " + str(n) + r"\]'", fixture)
        if not match:
            raise RuntimeError('Existing fixture credential loader unavailable')
        password = match.group(1)
    environment = {**os.environ, 'FIBER_SECRET_KEY_PASSWORD': password}
    with (logs / f'retained-node-{n}-r1.log').open('xb') as log:
        process = subprocess.Popen([str(binary), '-d', str(base / f'tests/nodes/{n}'), '-c', str(configs[n])],
                                   env=environment, cwd=base, stdin=subprocess.DEVNULL,
                                   stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
    del password, environment
    record['processes'].append({'service': f'node-{n}', 'pid': process.pid, 'rpc': 18313 + n})
    save(record)
record['state'] = 'processes-started-readiness-not-yet-qualified'
save(record)
print(json.dumps(record))
