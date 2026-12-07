#!/usr/bin/env python3
"""Fresh infrastructure roles and read-only Hosted LSP readiness. No funding."""
import importlib.util,json,os,pathlib,subprocess,urllib.request
from datetime import datetime,timezone
ROOT=pathlib.Path('/home/timot/twillby-work/tw-wo006a-pudge')
REPO=pathlib.Path(__file__).resolve().parents[1]
PUBLIC='ed25519/17b172749be74276f0ed35a5d0685752684a3c5722114bba447a2f301136db79'
GENESIS='0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606'
POLICIES={'registration':'read("lsp"); write("lsp");','observer':'read("node"); read("channels"); read("invoices"); read("payments"); read("graph");','channel-operator':'read("node"); read("channels"); read("peers"); write("channels"); write("peers");'}

def rpc(method,params,role):
 credential=(ROOT/'secrets'/(role+'.biscuit')).read_text().strip();request=urllib.request.Request('http://127.0.0.1:18614',json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params}).encode(),{'Content-Type':'application/json','Authorization':'Bearer '+credential})
 with urllib.request.urlopen(request,timeout=20) as response:body=json.load(response)
 if body.get('error'):raise RuntimeError('Hosted LSP readiness rejected '+method+' '+str(body['error'].get('code')))
 return body['result']

def main():
 os.umask(0o077);prepared=json.loads((ROOT/'prepare-r1.json').read_text());assert prepared['genesis']==GENESIS
 for name in POLICIES:
  if (ROOT/'secrets'/(name+'.biscuit')).exists() or (ROOT/'secrets'/(name+'.datalog')).exists():raise RuntimeError('Fresh role already exists; inspect without replacing it')
 for name,policy in POLICIES.items():
  source=ROOT/'secrets'/(name+'.datalog');source.write_text(policy+'\n')
  with (ROOT/'secrets'/(name+'.biscuit')).open('xb') as out:subprocess.run(['/home/timot/.cargo/bin/biscuit','generate','--private-key-file','/home/timot/twillby-work/tw-wo003-devnet/tests/nodes/biscuit-test-private-key','--add-ttl','12h',str(source)],stdout=out,stderr=subprocess.DEVNULL,check=True)
 info=rpc('node_info',[],'observer');assert info['chain_hash']==GENESIS and info['version']=='0.11.0-rc2';channels=rpc('list_channels',[{'include_closed':True}],'observer');assert channels['channels']==[];status=rpc('lsp_get_status',[],'registration')
 spec=importlib.util.spec_from_file_location('address',REPO/'scripts/ckb-address-from-lock.py');address=importlib.util.module_from_spec(spec);spec.loader.exec_module(address);lock=info['default_funding_lock_script'];faucet=address.encode('ckt',b'\x00'+bytes.fromhex(lock['code_hash'][2:])+bytes([address.HASH_TYPES[lock['hash_type']]])+bytes.fromhex(lock['args'][2:]))
 checked=subprocess.run(['/home/timot/ayrvo-wo02d-tools/extracted/ckb-cli_v1.16.0_x86_64-unknown-linux-gnu/ckb-cli','--output-format','json','util','address-info','--address',faucet],capture_output=True,text=True,check=True);decoded=json.loads(checked.stdout);assert decoded['lock_script']==lock
 record={'network':'pudge-testnet','genesis':GENESIS,'observedAt':datetime.now(timezone.utc).isoformat(),'binarySHA256':prepared['binarySHA256'],'nodes':[{'name':'lsp','rpc':18614,'pid':prepared['nodes'][0]['pid'],'info':info,'channels':channels,'faucetAddress':faucet,'addressIndependentlyDecoded':decoded}],'lspStatus':status,'roles':POLICIES,'nativeRoleLifetimeHours':12,'financialMutation':False}
 with (ROOT/'readiness-r1.json').open('x') as out:json.dump(record,out,indent=2)
 print(json.dumps({'network':record['network'],'publicKey':info['pubkey'],'faucetAddress':faucet,'channels':0,'hostedServiceVerified':True,'fundingDispatched':False}))
if __name__=='__main__':main()
