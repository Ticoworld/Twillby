#!/usr/bin/env python3
"""Start two fresh private devnet identities without changing retained nodes.

No funding or payment occurs here. Run in Ubuntu with the installed cryptography library. All new state is Linux-native with mode 0700.
"""
import argparse,hashlib,json,os,pathlib,secrets,socket,subprocess,urllib.request
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.asymmetric import ec

BASE=pathlib.Path('/home/timot/twillby-work/tw-wo004-economy')
OLD=pathlib.Path('/home/timot/twillby-work/tw-wo003-devnet')
BIN=pathlib.Path('/home/timot/twillby-work/fiber-git-http1/target/debug')
CHAIN='0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19'

def rpc(port,method,params):
    q=urllib.request.Request(f'http://127.0.0.1:{port}',json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params}).encode(),{'Content-Type':'application/json'})
    with urllib.request.urlopen(q,timeout=5) as r:body=json.load(r)
    if body.get('error'):raise RuntimeError('read-only devnet inspection rejected')
    return body['result']

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--create-fresh-isolated-devnet-nodes',action='store_true');args=parser.parse_args()
    if not args.create_fresh_isolated_devnet_nodes:parser.error('explicit fresh isolated devnet flag required')
    if rpc(8114,'get_block_hash',['0x0'])!=CHAIN:raise RuntimeError('wrong chain')
    nodes=[('member-external',18414,18444),('provider-b',18415,18445)]
    for name,port,p2p in nodes:
        if (BASE/'nodes'/name).exists():raise RuntimeError('existing node state preserved; inspect instead of recreating')
        for listener in (port,p2p):
            with socket.socket() as sock:sock.bind(('127.0.0.1',listener))
    os.umask(0o077)
    (BASE/'nodes').mkdir(mode=0o700,parents=True,exist_ok=True)
    (BASE/'logs').mkdir(mode=0o700,exist_ok=True)
    chain=(OLD/'tests/nodes/2/dev.toml').read_text().replace('../../deploy/contracts/',str(OLD/'tests/deploy/contracts')+'/')
    for name,port,p2p in nodes:
        directory=BASE/'nodes'/name
        directory.mkdir(mode=0o700)
        (directory/'ckb').mkdir(mode=0o700)
        # Exact RC2 encrypt_decrypt_file.rs v0 layout, using maintained crypto
        # primitives: version || salt16 || nonce12 || AES256-GCM(ciphertext+tag).
        # The pinned scrypt 0.11 Params::recommended is N=2^17,r=8,p=1.
        private=ec.generate_private_key(ec.SECP256K1())
        raw=private.private_numbers().private_value.to_bytes(32,'big')
        password=secrets.token_hex(32).encode();salt=secrets.token_bytes(16);nonce=secrets.token_bytes(12)
        wrapping=hashlib.scrypt(password,salt=salt,n=131072,r=8,p=1,dklen=32,maxmem=256*1024*1024)
        encrypted=b'\x00'+salt+nonce+AESGCM(wrapping).encrypt(nonce,raw,None)
        assert AESGCM(wrapping).decrypt(nonce,encrypted[29:],None)==raw
        with (directory/'unlock').open('xb') as target:target.write(password)
        with (directory/'ckb/key').open('xb') as target:target.write(encrypted)
        del private,raw,password,wrapping
        (directory/'dev.toml').write_text(chain)
        config=f'''fiber:
  chain: {directory}/dev.toml
  listening_addr: /ip4/127.0.0.1/tcp/{p2p}
  announced_addrs: ["/ip4/127.0.0.1/tcp/{p2p}"]
  announce_private_addr: true
  auto_announce_node: true
  auto_accept_channel_ckb_funding_amount: 20000000000
  watchtower_check_interval_seconds: 2
rpc:
  listening_addr: 127.0.0.1:{port}
  enabled_modules: [channel, payment, graph, info, invoice, peer, watchtower]
ckb:
  rpc_url: http://127.0.0.1:8114/
  tx_tracing_polling_interval_ms: 300
services: [fiber, rpc, ckb]
'''
        (directory/'config.yml').write_text(config)
        env={**os.environ,'FIBER_SECRET_KEY_PASSWORD':(directory/'unlock').read_text()}
        with (BASE/'logs'/f'{name}.log').open('xb') as log:
            process=subprocess.Popen([str(BIN/'fnn'),'-d',str(directory),'-c',str(directory/'config.yml')],env=env,stdin=subprocess.DEVNULL,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,cwd=BASE)
        (directory/'process.json').write_text(json.dumps({'pid':process.pid,'rpcPort':port,'network':'isolated-devnet','custody':'Separate team-operated devnet identity; not a real external partner or built-in browser account.'}))
        print(json.dumps({'node':name,'pid':process.pid,'rpcPort':port,'fundingSubmitted':False}))

if __name__=='__main__':main()
