"""Fresh owner qualification identity; retained nodes, signers and channels untouched.
Secrets stay in protected Linux files. Funding/opening have exclusive receipts.
"""
import argparse
import hashlib
import importlib.util
import json
import os
import pathlib
import re
import secrets
import socket
import subprocess
import urllib.request
from datetime import datetime, timezone
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ROOT = pathlib.Path('/home/timot/twillby-work/tw-wo004-owner')
OLD = pathlib.Path('/home/timot/twillby-work/tw-wo003-devnet')
AUTH = pathlib.Path('/home/timot/twillby-work/tw-wo004-authority/secrets')
GENESIS = '0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19'
PUBLIC = 'ed25519/17b172749be74276f0ed35a5d0685752684a3c5722114bba447a2f301136db79'
RPC, P2P = 18418, 18448

def rpc(port, method, params=None, operator=False):
    credential = (ROOT/'channel-operator.biscuit' if operator else AUTH/'observer.biscuit').read_text(encoding='utf-8').strip()
    request = urllib.request.Request(f'http://127.0.0.1:{port}', json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params or []}).encode(), {'Content-Type':'application/json','Authorization':'Bearer '+credential})
    with urllib.request.urlopen(request, timeout=20) as response:
        body = json.load(response)
    if body.get('error'):
        raise RuntimeError('Native '+method+' rejected; inspect original state')
    return body['result']

def save(path, record):
    with path.open('w', encoding='utf-8') as output:
        json.dump(record, output, indent=2)
        output.flush()
        os.fsync(output.fileno())

def exclusive(name):
    path = ROOT/(name+'.json')
    with path.open('x', encoding='utf-8') as output:
        json.dump({'stage':'claimed','network':'isolated-devnet','at':datetime.now(timezone.utc).isoformat()}, output)
    return path

def prepare():
    if ROOT.exists():
        raise RuntimeError('Existing owner identity preserved; use inspection')
    for port in [RPC, P2P]:
        with socket.socket() as probe:
            probe.bind(('127.0.0.1', port))
    if rpc(8114,'get_block_hash',['0x0']) != GENESIS:
        raise RuntimeError('Wrong devnet')
    ROOT.mkdir(mode=0o700)
    node = ROOT/'node'
    (node/'ckb').mkdir(mode=0o700, parents=True)
    private = ec.generate_private_key(ec.SECP256K1())
    raw = private.private_numbers().private_value.to_bytes(32,'big')
    password = secrets.token_hex(32).encode()
    salt, nonce = secrets.token_bytes(16), secrets.token_bytes(12)
    key = hashlib.scrypt(password,salt=salt,n=131072,r=8,p=1,dklen=32,maxmem=256*1024*1024)
    (node/'ckb/key').write_bytes(b'\x00'+salt+nonce+AESGCM(key).encrypt(nonce,raw,None))
    (node/'unlock').write_bytes(password)
    chain=(OLD/'tests/nodes/2/dev.toml').read_text(encoding='utf-8').replace('../../deploy/contracts/',str(OLD/'tests/deploy/contracts')+'/')
    (node/'dev.toml').write_text(chain,encoding='utf-8')
    config=f'''fiber:
  chain: {node}/dev.toml
  listening_addr: /ip4/127.0.0.1/tcp/{P2P}
  announced_addrs: ["/ip4/127.0.0.1/tcp/{P2P}"]
  announce_private_addr: true
  auto_announce_node: true
  auto_accept_channel_ckb_funding_amount: 20000000000
  watchtower_check_interval_seconds: 2
rpc:
  biscuit_public_key: {PUBLIC}
  listening_addr: 127.0.0.1:{RPC}
  enabled_modules: [channel, payment, graph, info, invoice, peer, watchtower]
ckb:
  rpc_url: http://127.0.0.1:8114/
  tx_tracing_polling_interval_ms: 300
services: [fiber, rpc, ckb]
'''
    (node/'config.yml').write_text(config,encoding='utf-8')
    policy=ROOT/'channel-operator.datalog'
    policy.write_text('read("node"); read("channels"); read("peers"); write("channels"); write("peers");\n',encoding='utf-8')
    with (ROOT/'channel-operator.biscuit').open('xb') as output:
        subprocess.run(['/home/timot/.cargo/bin/biscuit','generate','--private-key-file',str(OLD/'tests/nodes/biscuit-test-private-key'),'--add-ttl','2h',str(policy)],stdout=output,stderr=subprocess.DEVNULL,check=True)
    environment={**os.environ,'FIBER_SECRET_KEY_PASSWORD':password.decode()}
    del raw,private,password,key
    with (ROOT/'native.log').open('xb') as log:
        process=subprocess.Popen(['/home/timot/twillby-work/fiber-git-http1/target/debug/fnn','-d',str(node),'-c',str(node/'config.yml')],cwd=ROOT,env=environment,stdin=subprocess.DEVNULL,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
    record={'stage':'fresh-node-started','pid':process.pid,'rpc':RPC,'network':'isolated-devnet','fundingSubmitted':False,'existingStateChanged':False}
    save(ROOT/'process.json',record)
    print(json.dumps(record))

def inspect():
    info=rpc(RPC,'node_info')
    if info['chain_hash']!=GENESIS:
        raise RuntimeError('Owner network mismatch')
    channels=rpc(RPC,'list_channels',[{'include_closed':True}])['channels']
    print(json.dumps({'nodeKey':info['pubkey'],'genesis':info['chain_hash'],'fundingLock':info['default_funding_lock_script'],'channels':channels}))

def fund(retry=False):
    info=rpc(RPC,'node_info')
    if info['chain_hash']!=GENESIS:
        raise RuntimeError('Owner network mismatch')
    absence=None
    if retry:
        previous=json.loads((ROOT/'funding.json').read_text(encoding='utf-8'))
        search={'script':info['default_funding_lock_script'],'script_type':'lock','script_search_mode':'exact'}
        history=rpc(8114,'get_transactions',[search,'asc','0x64'])['objects']
        pool=rpc(8114,'get_raw_tx_pool',[False])
        indexed=rpc(8114,'get_indexer_tip')
        tip=rpc(8114,'get_tip_block_number')
        if previous['stage']!='ambiguous' or previous.get('transactionHash') or history or pool.get('pending') or pool.get('proposed') or int(indexed['block_number'],16)<int(tip,16):
            raise RuntimeError('Previous submission cannot be proven absent')
        absence={'history':0,'poolPending':0,'poolProposed':0,'indexerAtTip':True,'tip':tip}
    path=exclusive('funding-confirmed-absent-retry-r1' if retry else 'funding')
    module_path=pathlib.Path('/home/timot/twillby-work/tw-wo004-economy/ckb-address-from-lock.py')
    spec=importlib.util.spec_from_file_location('address',module_path)
    module=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    lock=info['default_funding_lock_script']
    payload=b'\x00'+bytes.fromhex(lock['code_hash'][2:])+bytes([module.HASH_TYPES[lock['hash_type']]])+bytes.fromhex(lock['args'][2:])
    address=module.encode('ckt',payload)
    record={'stage':'dispatch-claimed','network':'isolated-devnet','nodeKey':info['pubkey'],'destinationLock':lock,'amountShannons':'50000000000','priorSubmissionAbsent':absence}
    save(path,record)
    cli='/home/timot/ayrvo-wo02d-tools/extracted/ckb-cli_v1.16.0_x86_64-unknown-linux-gnu/ckb-cli'
    result=subprocess.run([cli,'--url','http://127.0.0.1:8114','--output-format','json','wallet','transfer','--privkey-path',str(OLD/'tests/nodes/1/ckb/plain_key'),'--to-address',address,'--capacity','500','--fee-rate','1000','--max-tx-fee','0.01'],cwd=OLD,capture_output=True,text=True,timeout=120)
    hashes=re.findall(r'0x[0-9a-f]{64}',result.stdout)
    record.update({'stage':'submitted' if result.returncode==0 and len(hashes)==1 else 'ambiguous','transactionHash':hashes[0] if len(hashes)==1 else None,'exitCode':result.returncode})
    if record['stage']=='ambiguous':
        with path.with_suffix('.private-error').open('x',encoding='utf-8') as output:
            output.write(result.stderr)
    save(path,record)
    print(json.dumps(record))

def open_channel():
    left,right=rpc(RPC,'node_info'),rpc(18315,'node_info')
    if left['chain_hash']!=GENESIS or right['chain_hash']!=GENESIS or left['pubkey']==right['pubkey']:
        raise RuntimeError('Wrong route identities')
    if any(c['pubkey']==right['pubkey'] for c in rpc(RPC,'list_channels',[{'include_closed':True}])['channels']):
        raise RuntimeError('Existing route must be inspected, not recreated')
    path=exclusive('opening')
    record={'stage':'connecting','network':'isolated-devnet','ownerKey':left['pubkey'],'providerKey':right['pubkey'],'ownerFundingShannons':'20000000000','topology':'one private bidirectional owner-provider route; treasury can route rewards through existing provider link'}
    save(path,record)
    rpc(RPC,'connect_peer',[{'address':right['addresses'][0]}],operator=True)
    record['stage']='opening-dispatch-claimed'
    save(path,record)
    try:
        result=rpc(RPC,'open_channel',[{'pubkey':right['pubkey'],'funding_amount':'0x4a817c800','public':False}],operator=True)
        record.update({'stage':'opening-acknowledged','result':result})
    except Exception:
        record['stage']='ambiguous'
    save(path,record)
    print(json.dumps(record))

if __name__=='__main__':
    os.umask(0o077)
    parser=argparse.ArgumentParser()
    parser.add_argument('action',choices=['prepare','inspect','fund','fund-confirmed-absent-retry','open'])
    parser.add_argument('--isolated-devnet-owner-fixture',action='store_true')
    args=parser.parse_args()
    if not args.isolated_devnet_owner_fixture:
        parser.error('Explicit isolated devnet fixture flag required')
    {'prepare':prepare,'inspect':inspect,'fund':fund,'fund-confirmed-absent-retry':lambda:fund(True),'open':open_channel}[args.action]()
