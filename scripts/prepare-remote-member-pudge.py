#!/usr/bin/env python3
"""One fresh official-RC2 Hosted LSP; never edits/restarts retained native state.

No funds or channels are dispatched. Tenant signing keys are created by browsers,
not this infrastructure bootstrap. Run once only after inspecting the fresh root.
"""
import argparse,hashlib,importlib.util,json,os,pathlib,secrets,socket,subprocess,urllib.request
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
ROOT=pathlib.Path('/home/timot/twillby-work/tw-wo006a-pudge')
REPO=pathlib.Path(__file__).resolve().parents[1]
GENESIS='0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606'
PUBLIC='ed25519/17b172749be74276f0ed35a5d0685752684a3c5722114bba447a2f301136db79'
ISSUER=pathlib.Path('/home/timot/twillby-work/tw-wo003-devnet/tests/nodes/biscuit-test-private-key')

def main():
 parser=argparse.ArgumentParser();parser.add_argument('--create-fresh-pudge-hosted-lsp',action='store_true');args=parser.parse_args()
 if not args.create_fresh_pudge_hosted_lsp:parser.error('Explicit fresh infrastructure action required')
 if ROOT.exists():raise RuntimeError('Preserve existing root; do not provision again')
 spec=importlib.util.spec_from_file_location('retained_pudge_bootstrap',REPO/'scripts/prepare-public-pudge-nodes.py');base=importlib.util.module_from_spec(spec);spec.loader.exec_module(base)
 if hashlib.sha256(base.BINARY.read_bytes()).hexdigest()!=base.SHA256:raise RuntimeError('Official RC2 binary differs')
 scripts=base.official_scripts()
 relay='http://172.23.32.1:18116/'
 request=urllib.request.Request(relay,json.dumps({'jsonrpc':'2.0','id':1,'method':'get_block_hash','params':['0x0']}).encode(),{'Content-Type':'application/json'})
 with urllib.request.urlopen(request,timeout=20) as response:
  if json.load(response).get('result')!=GENESIS:raise RuntimeError('Pudge genesis mismatch')
 if not ISSUER.is_file():raise RuntimeError('Retained native tenant issuer unavailable')
 for port in (18614,18644):
  with socket.socket() as probe:probe.bind(('127.0.0.1',port))
 os.umask(0o077);ROOT.mkdir(mode=0o700);(ROOT/'secrets').mkdir(mode=0o700);node=ROOT/'lsp';(node/'ckb').mkdir(parents=True,mode=0o700)
 private=ec.generate_private_key(ec.SECP256K1());raw=private.private_numbers().private_value.to_bytes(32,'big');password=secrets.token_hex(32).encode();salt,nonce=secrets.token_bytes(16),secrets.token_bytes(12);key=hashlib.scrypt(password,salt=salt,n=131072,r=8,p=1,dklen=32,maxmem=256*1024*1024)
 (node/'ckb/key').write_bytes(b'\x00'+salt+nonce+AESGCM(key).encrypt(nonce,raw,None));(node/'unlock').write_bytes(password)
 (node/'config.yml').write_text(f'''fiber:
  chain: testnet
  listening_addr: /ip4/127.0.0.1/tcp/18644
  announced_addrs: ["/ip4/127.0.0.1/tcp/18644"]
  announce_private_addr: true
  auto_announce_node: true
  store_sync_writes: true
  open_channel_auto_accept_min_ckb_funding_amount: 10000000000
  auto_accept_channel_ckb_funding_amount: 20000000000
  watchtower_check_interval_seconds: 2
{scripts}
rpc:
  biscuit_public_key: {PUBLIC}
  biscuit_private_key_path: {ISSUER}
  listening_addr: 127.0.0.1:18614
  enabled_modules: [channel, payment, graph, info, invoice, peer, watchtower, lsp]
lsp:
  token_ttl_secs: 86400
ckb:
  rpc_url: {relay}
  tx_tracing_polling_interval_ms: 1000
services: [fiber, rpc, ckb, lsp]
''')
 record={'network':'pudge-testnet','genesis':GENESIS,'binarySHA256':base.SHA256,'nativeVersion':'0.11.0-rc2','nodes':[{'name':'lsp','rpc':18614,'p2p':18644}],'retainedSignersChanged':False,'existingServicesRestarted':False,'fundingDispatched':False,'state':'prepared-not-started'}
 with (ROOT/'prepare-r1.json').open('x') as out:json.dump(record,out,indent=2)
 with (node/'native-r1.log').open('x') as log:process=subprocess.Popen([str(base.BINARY),'-d',str(node),'-c',str(node/'config.yml')],env={**os.environ,'FIBER_SECRET_KEY_PASSWORD':password.decode()},stdin=subprocess.DEVNULL,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,cwd=ROOT)
 record['nodes'][0]['pid']=process.pid;record['state']='process-started-readiness-unqualified';(ROOT/'prepare-r1.json').write_text(json.dumps(record,indent=2));print(json.dumps(record))
if __name__=='__main__':main()
