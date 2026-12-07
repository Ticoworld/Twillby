#!/usr/bin/env python3
"""Fresh 006A development scope only: no node/key replacement or financial dispatch."""
import json,os,pathlib,subprocess,urllib.request
from datetime import datetime,timezone
ROOT=pathlib.Path('/home/timot/twillby-work/tw-wo006a-devnet')
OLD=pathlib.Path('/home/timot/twillby-work/tw-wo003-devnet')
GENESIS='0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19'
PUBLIC='ed25519/17b172749be74276f0ed35a5d0685752684a3c5722114bba447a2f301136db79'
POLICIES={'registration':'read("lsp"); write("lsp");',
 'observer':'read("node"); read("channels"); read("invoices"); read("payments");',
 'provisioner':'read("channels"); write("channels");',
 'payer':'write("payments");','invoice-manager':'write("invoices");'}

def rpc(method,params,credential=''):
 request=urllib.request.Request('http://127.0.0.1:18316',json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params}).encode(),{'Content-Type':'application/json',**({'Authorization':'Bearer '+credential} if credential else {})})
 with urllib.request.urlopen(request,timeout=20) as response:body=json.load(response)
 if body.get('error'):raise RuntimeError('Read-only LSP readiness rejected')
 return body['result']

def main():
 os.umask(0o077)
 config=(OLD/'tests/nodes/3/config.yml').read_text()
 if f'biscuit_public_key: {PUBLIC}' not in config:raise RuntimeError('Retained auth root differs')
 with urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:8114',json.dumps({'jsonrpc':'2.0','id':1,'method':'get_block_hash','params':['0x0']}).encode(),{'Content-Type':'application/json'}),timeout=20) as response:genesis=json.load(response)['result']
 if genesis!=GENESIS:raise RuntimeError('Isolated devnet required')
 if ROOT.exists():raise RuntimeError('Fresh scope root already exists; inspect without reprovisioning')
 ROOT.mkdir(mode=0o700);(ROOT/'secrets').mkdir(mode=0o700)
 record={'network':'isolated-devnet','genesis':GENESIS,'preparedAt':datetime.now(timezone.utc).isoformat(),'existingCredentialsChanged':False,'nativeSignersChanged':False,'financialDispatch':False,'ttlHours':12,'roles':list(POLICIES)}
 (ROOT/'prepare-r1.json').write_text(json.dumps(record,indent=2))
 for role,policy in POLICIES.items():
  source=ROOT/'secrets'/(role+'.datalog');source.write_text(policy+'\n')
  with (ROOT/'secrets'/(role+'.biscuit')).open('xb') as output:
   subprocess.run(['/home/timot/.cargo/bin/biscuit','generate','--private-key-file',str(OLD/'tests/nodes/biscuit-test-private-key'),'--add-ttl','12h',str(source)],stdout=output,stderr=subprocess.DEVNULL,check=True)
 status=rpc('lsp_get_status',[],(ROOT/'secrets/registration.biscuit').read_text().strip())
 (ROOT/'initial-lsp-status.private.json').write_text(json.dumps(status,indent=2))
 record['lspReadinessVerified']=True;(ROOT/'prepare-r1.json').write_text(json.dumps(record,indent=2))
 print(json.dumps(record))
if __name__=='__main__':main()
