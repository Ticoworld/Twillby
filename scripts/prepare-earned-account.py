"""Fresh earned-fund qualification identity; never replaces a retained signer."""
import pathlib,os,json,socket,hashlib,secrets,subprocess
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
ROOT=pathlib.Path('/home/timot/twillby-work/tw-wo005b-earned');OLD=pathlib.Path('/home/timot/twillby-work/tw-wo003-devnet')
if ROOT.exists():raise RuntimeError('Fresh identity already exists; inspect it, never regenerate')
for port in [18420,18450]:
 with socket.socket() as probe:probe.bind(('127.0.0.1',port))
os.umask(0o077);ROOT.mkdir(mode=0o700);node=ROOT/'node';(node/'ckb').mkdir(parents=True,mode=0o700)
private=ec.generate_private_key(ec.SECP256K1());raw=private.private_numbers().private_value.to_bytes(32,'big');password=secrets.token_hex(32).encode();salt,nonce=secrets.token_bytes(16),secrets.token_bytes(12);key=hashlib.scrypt(password,salt=salt,n=131072,r=8,p=1,dklen=32,maxmem=256*1024*1024)
(node/'ckb/key').write_bytes(b'\x00'+salt+nonce+AESGCM(key).encrypt(nonce,raw,None));(node/'unlock').write_bytes(password)
(node/'dev.toml').write_text((OLD/'tests/nodes/2/dev.toml').read_text().replace('../../deploy/contracts/',str(OLD/'tests/deploy/contracts')+'/'))
(node/'config.yml').write_text(f'''fiber:
  chain: {node}/dev.toml
  listening_addr: /ip4/127.0.0.1/tcp/18450
  announced_addrs: ["/ip4/127.0.0.1/tcp/18450"]
  announce_private_addr: true
  auto_announce_node: true
  auto_accept_channel_ckb_funding_amount: 20000000000
  watchtower_check_interval_seconds: 2
rpc:
  biscuit_public_key: ed25519/17b172749be74276f0ed35a5d0685752684a3c5722114bba447a2f301136db79
  listening_addr: 127.0.0.1:18420
  enabled_modules: [channel, payment, graph, info, invoice, peer, watchtower]
ckb:
  rpc_url: http://127.0.0.1:8114/
  tx_tracing_polling_interval_ms: 300
services: [fiber, rpc, ckb]
''')
with (ROOT/'native-r1.log').open('x') as log:
 process=subprocess.Popen([str(pathlib.Path('/home/timot/twillby-work/fiber-git-http1/target/debug/fnn')),'-d',str(node),'-c',str(node/'config.yml')],env={**os.environ,'FIBER_SECRET_KEY_PASSWORD':password.decode()},stdin=subprocess.DEVNULL,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,cwd=ROOT)
record={'state':'fresh-native-started-readiness-pending','pid':process.pid,'rpc':18420,'network':'isolated-devnet','existingSignerChanged':False,'fundingDispatched':False,'purpose':'Zero initial off-chain balance with separate funded inbound capacity for reward-dependent purchase qualification'};(ROOT/'prepare-r1.json').write_text(json.dumps(record));print(json.dumps(record))
