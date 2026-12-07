"""Operator-run fresh Pudge nodes. Do not use this to replace retained state."""
import argparse
import hashlib
import json
import os
import pathlib
import secrets
import socket
import subprocess
import urllib.request
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ROOT = pathlib.Path('/home/timot/twillby-work/tw-wo005b-pudge')
BINARY = pathlib.Path('/mnt/c/Users/timot/Desktop/2026/CKB/Twillby/.runtime/toolchain/fiber-v0.11.0-rc2/fnn')
GENESIS = '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606'
SHA256 = '1e2258c2738b496866e1978adec6b2acec46f7dda48e94c160a27a53e60f47fb'

def official_scripts():
    template=(BINARY.parent/'config/testnet/config.yml').read_text()
    block='  scripts:'+template.split('  scripts:',1)[1].split('\nrpc:',1)[0]
    if 'name: FundingLock' not in block or 'name: CommitmentLock' not in block:
        raise RuntimeError('Pinned official testnet contracts missing')
    return block

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--create-fresh-public-pudge-nodes', action='store_true')
    args = parser.parse_args()
    if not args.create_fresh_public_pudge_nodes:
        parser.error('Explicit fresh public-Pudge infrastructure action required')
    if ROOT.exists():
        raise RuntimeError('Existing qualification root must be inspected, never regenerated')
    if hashlib.sha256(BINARY.read_bytes()).hexdigest() != SHA256:
        raise RuntimeError('Pinned official RC2 binary hash differs')
    scripts = official_scripts()
    relay = os.environ.get('TWILLBY_PUDGE_CHAIN_RELAY')
    if relay != 'http://172.23.32.1:18116/':
        raise RuntimeError('Explicit retained private chain relay required')
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    request = urllib.request.Request(relay, json.dumps({'jsonrpc':'2.0','id':1,'method':'get_block_hash','params':['0x0']}).encode(), {'Content-Type':'application/json'})
    with opener.open(request, timeout=15) as response:
        if json.load(response).get('result') != GENESIS:
            raise RuntimeError('Public Pudge genesis was not verified')
    nodes = [('treasury',18514,18544),('provider',18515,18545),('member',18516,18546)]
    for _, rpc, p2p in nodes:
        for port in (rpc,p2p):
            with socket.socket() as probe:
                probe.bind(('127.0.0.1',port))
    os.umask(0o077)
    ROOT.mkdir(mode=0o700)
    (ROOT/'secrets').mkdir(mode=0o700)
    record = {'network':'pudge-testnet','genesis':GENESIS,'binarySHA256':SHA256,'nodes':[], 'retainedSignersChanged':False,'fundingDispatched':False}
    for name, rpc, p2p in nodes:
        node = ROOT/name
        (node/'ckb').mkdir(parents=True,mode=0o700)
        private = ec.generate_private_key(ec.SECP256K1())
        raw = private.private_numbers().private_value.to_bytes(32,'big')
        password = secrets.token_hex(32).encode()
        salt, nonce = secrets.token_bytes(16), secrets.token_bytes(12)
        key = hashlib.scrypt(password,salt=salt,n=131072,r=8,p=1,dklen=32,maxmem=256*1024*1024)
        (node/'ckb/key').write_bytes(b'\x00'+salt+nonce+AESGCM(key).encrypt(nonce,raw,None))
        (node/'unlock').write_bytes(password)
        (node/'config.yml').write_text(f'''fiber:
  chain: testnet
  listening_addr: /ip4/127.0.0.1/tcp/{p2p}
  announced_addrs: ["/ip4/127.0.0.1/tcp/{p2p}"]
  announce_private_addr: true
  auto_announce_node: true
  store_sync_writes: true
  auto_accept_channel_ckb_funding_amount: 20000000000
  watchtower_check_interval_seconds: 2
{scripts}
rpc:
  biscuit_public_key: ed25519/17b172749be74276f0ed35a5d0685752684a3c5722114bba447a2f301136db79
  listening_addr: 127.0.0.1:{rpc}
  enabled_modules: [channel, payment, graph, info, invoice, peer, watchtower]
ckb:
  rpc_url: {relay}
  tx_tracing_polling_interval_ms: 1000
services: [fiber, rpc, ckb]
''')
        with (node/'native-r1.log').open('x') as log:
            process = subprocess.Popen([str(BINARY),'-d',str(node),'-c',str(node/'config.yml')], env={**os.environ,'FIBER_SECRET_KEY_PASSWORD':password.decode()}, stdin=subprocess.DEVNULL,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,cwd=ROOT)
        record['nodes'].append({'name':name,'rpc':rpc,'p2p':p2p,'pid':process.pid})
    record['state'] = 'processes-started-readiness-not-yet-qualified'
    (ROOT/'prepare-r1.json').write_text(json.dumps(record,indent=2))
    print(json.dumps(record))

if __name__ == '__main__':
    main()
