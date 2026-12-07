"""Read-only readiness and funding-address evidence for already provisioned nodes."""
import hashlib, importlib.util, json, pathlib, subprocess, urllib.request
from datetime import datetime, timezone
ROOT=pathlib.Path('/home/timot/twillby-work/tw-wo005b-pudge')
GENESIS='0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606'
BINARY=pathlib.Path('/mnt/c/Users/timot/Desktop/2026/CKB/Twillby/.runtime/toolchain/fiber-v0.11.0-rc2/fnn')
PUBLIC='ed25519/17b172749be74276f0ed35a5d0685752684a3c5722114bba447a2f301136db79'
def rpc(port,method,params=None,token=None):
 headers={'Content-Type':'application/json'}
 if token:headers['Authorization']='Bearer '+token
 request=urllib.request.Request('http://127.0.0.1:'+str(port),json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params or []}).encode(),headers)
 with urllib.request.urlopen(request,timeout=20) as response:return json.load(response)
def main():
 prepared=json.loads((ROOT/'prepare-r1.json').read_text())
 assert prepared['genesis']==GENESIS and hashlib.sha256(BINARY.read_bytes()).hexdigest()==prepared['binarySHA256']
 observer=(ROOT/'secrets/observer.biscuit').read_text().strip()
 spec=importlib.util.spec_from_file_location('address','/home/timot/twillby-work/tw-wo004-economy/ckb-address-from-lock.py');address=importlib.util.module_from_spec(spec);spec.loader.exec_module(address)
 out={'network':'pudge-testnet','genesis':GENESIS,'observedAt':datetime.now(timezone.utc).isoformat(),'binarySHA256':prepared['binarySHA256'],'nodes':[],'probes':[],'financialMutation':False}
 for node in prepared['nodes']:
  info=rpc(node['rpc'],'node_info',token=observer);assert 'error' not in info;info=info['result'];assert info['chain_hash']==GENESIS and info['version']=='0.11.0-rc2'
  channels=rpc(node['rpc'],'list_channels',[{'include_closed':True}],observer);assert 'error' not in channels
  lock=info['default_funding_lock_script'];assert lock['hash_type']=='type' and len(bytes.fromhex(lock['args'][2:]))==20
  faucet=address.encode('ckt',b'\x00'+bytes.fromhex(lock['code_hash'][2:])+bytes([address.HASH_TYPES[lock['hash_type']]])+bytes.fromhex(lock['args'][2:]))
  cli='/home/timot/ayrvo-wo02d-tools/extracted/ckb-cli_v1.16.0_x86_64-unknown-linux-gnu/ckb-cli'
  checked=subprocess.run([cli,'--output-format','json','util','address-info','--address',faucet],capture_output=True,text=True,check=True)
  decoded=json.loads(checked.stdout);assert decoded['lock_script']==lock
  out['nodes'].append({'name':node['name'],'rpc':node['rpc'],'pid':node['pid'],'info':info,'channels':channels['result'],'faucetAddress':faucet,'addressIndependentlyDecoded':decoded})
  for role,method in [('none','node_info'),('observer','send_payment_with_router'),('observer','new_invoice'),('payer','node_info'),('payer','settle_invoice'),('invoice-manager','send_payment_with_router'),('invoice-manager','shutdown_channel'),('channel-operator','send_payment_with_router')]:
   token=None if role=='none' else (ROOT/'secrets'/(role+'.biscuit')).read_text().strip()
   params=[{'invoice':'invalid-dry-run-inspection','router':[],'keysend':False,'dry_run':True}] if method=='send_payment_with_router' else []
   result=rpc(node['rpc'],method,params,token);assert result.get('error',{}).get('code')==-32999,(node['name'],role,method)
   out['probes'].append({'node':node['name'],'role':role,'method':method,'result':'denied','code':-32999})
 assert len(set(n['info']['pubkey'] for n in out['nodes']))==3
 with (ROOT/'readiness-r1.json').open('x') as file:json.dump(out,file,indent=2)
 print(json.dumps({'network':out['network'],'nodes':[{'name':n['name'],'publicKey':n['info']['pubkey'],'address':n['faucetAddress'],'channels':len(n['channels']['channels'])} for n in out['nodes']],'deniedProbes':len(out['probes']),'financialMutation':False}))
if __name__=='__main__':main()
