#!/usr/bin/env python3
"""Explicit isolated-devnet browser helper; never points at Pudge or mainnet."""
import hashlib,importlib.util,json,os,pathlib,re,urllib.request
from http.server import ThreadingHTTPServer
ROOT=pathlib.Path(__file__).resolve().parents[1]
RUN=os.environ.get('TWILLBY_DEVNET_BROWSER_RUN','initial')
if not re.fullmatch(r'[a-z0-9-]{1,32}',RUN):raise SystemExit('invalid isolated devnet run name')
DATA=pathlib.Path('/home/timot/twillby-work/tw-wo003-devnet')/('browser-helper' if RUN=='initial' else 'browser-helper-'+RUN)
GENESIS='0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19'
LSP='03032b99943822e721a651c5a5b9621043017daa9dc3ec81d83215fd2e25121187'
def rpc(url,method,params,token=''):
 q=urllib.request.Request(url,json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params}).encode(),{'Content-Type':'application/json',**({'Authorization':'Bearer '+token} if token else {})})
 with urllib.request.urlopen(q,timeout=15) as r: body=json.load(r)
 if body.get('error'):raise RuntimeError(f'{method} rejected')
 return body['result']
if rpc('http://127.0.0.1:8114','get_block_hash',['0x0'])!=GENESIS:raise SystemExit('unexpected devnet genesis')
observer_path=os.environ.get('TWILLBY_DEVNET_BROWSER_OBSERVER_FILE')
observer=pathlib.Path(observer_path).read_text().strip() if observer_path else ''
sponsor=rpc('http://127.0.0.1:18314','node_info',[],observer)
if sponsor['chain_hash']!=GENESIS:raise SystemExit('unexpected sponsor chain')
block=rpc('http://127.0.0.1:8114','get_block_by_number',['0x0']);tx=block['transactions'][0];txhash=tx['hash'];depgroup=block['transactions'][1]['hash']
def contract(index):
 data=bytes.fromhex(tx['outputs_data'][index][2:]);return {'code_hash':'0x'+hashlib.blake2b(data,digest_size=32,person=b'ckb-default-hash').hexdigest(),'hash_type':'data2','args':'0x'}
def dep(i,txid=txhash,kind=0):return {'out_point':{'tx_hash':txid,'index':hex(i)},'dep_type':kind}
manifest={'network':'isolated devnet','genesis_hash':GENESIS,'funding_deps':[dep(6),dep(5)],'commitment_deps':[dep(7),dep(5),dep(0,depgroup,1)],'contracts':{'funding-lock':{'fiber_script':contract(6)},'commitment-lock':{'fiber_script':contract(7)}},'epoch_duration_ms':80000}
DATA.mkdir(parents=True,exist_ok=True);(DATA/'manifest.json').write_text(json.dumps(manifest,indent=2));(DATA/'sponsor-lock.json').write_text(json.dumps(sponsor['default_funding_lock_script']))
spec=importlib.util.spec_from_file_location('twillby_browser_helper',ROOT/'scripts/fiber-browser-qualification-server.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
m.ORIGIN='http://127.0.0.1:8767';m.FIBER_RPC='http://127.0.0.1:18316/';m.SPONSOR_RPC='http://127.0.0.1:18314/';m.CKB_RPC='http://127.0.0.1:8114/';m.LSP_NODE_ID=LSP
m.INVOICE_FILE=DATA/'browser-invoice.json';m.OPENING_FILE=DATA/'browser-opening.json';m.SIGNED_FILE=DATA/'browser-signed.json'
m.ALLOW_REJECTED_OPENING_RECOVERY=RUN.startswith('wo006a-')
m.read_token=lambda name: (pathlib.Path(os.environ.get('TWILLBY_DEVNET_LSP_REGISTRATION_FILE','/home/timot/twillby-work/tw-wo003-devnet/secrets/devnet-lsp-operator-token')).read_text().strip() if name=='operator-token.txt' else observer or 'devnet-local-only')
m.public_config=lambda:{'network':'isolated devnet','currency':'Fibd','member_owned_exit':RUN.startswith('wo006a-'),'devnet_local_exit_experiment':True,'lsp_node_id':LSP,'fiber_rpc_url':m.FIBER_RPC,'opening_network':{'funding_lock':manifest['contracts']['funding-lock']['fiber_script'],'commitment_lock':manifest['contracts']['commitment-lock']['fiber_script'],'commitment_cell_deps':2,'epoch_duration_ms':80000,'minimum_shutdown_fee':100000000},'sponsor_lock_script':sponsor['default_funding_lock_script']}
class RunHandler(m.Handler):
 def transaction_file(self,kind):
  selected=self.headers.get('X-Twillby-Qualification-Run')
  if not selected:return super().transaction_file(kind)
  if not re.fullmatch(r'wo006a-r[1-9][0-9]{0,2}',selected):raise PermissionError('Invalid isolated qualification namespace')
  return DATA.parent/('browser-helper-'+selected)/{'invoice':'browser-invoice.json','opening':'browser-opening.json','signed':'browser-signed.json'}[kind]
print('Isolated devnet browser helper on 127.0.0.1:8767',flush=True);ThreadingHTTPServer(('127.0.0.1',8767),RunHandler).serve_forever()
