"""One-shot devnet funding/opening for a zero-initial-offchain earning account."""
import pathlib,json,urllib.request,importlib.util,subprocess,re,os,argparse
ROOT=pathlib.Path('/home/timot/twillby-work/tw-wo005b-earned');OLD=pathlib.Path('/home/timot/twillby-work/tw-wo003-devnet');AUTH=pathlib.Path('/home/timot/twillby-work/tw-wo004-authority/secrets')
GENESIS='0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19'
def rpc(port,method,params=None,operator=False):
 token=(pathlib.Path('/home/timot/twillby-work/tw-wo004-owner/channel-operator-005a-r1.biscuit') if operator else AUTH/'observer.biscuit').read_text().strip()
 q=urllib.request.Request(f'http://127.0.0.1:{port}',json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params or []}).encode(),{'Content-Type':'application/json','Authorization':'Bearer '+token})
 with urllib.request.urlopen(q,timeout=15) as response:b=json.load(response)
 if b.get('error'):raise RuntimeError(method+' rejected '+str(b['error']['code']))
 return b['result']
def save(path,record):
 with path.open('w') as output:json.dump(record,output);output.flush();os.fsync(output.fileno())
if __name__=='__main__':
 os.umask(0o077);p=argparse.ArgumentParser();p.add_argument('action',choices=['fund','open','inspect']);a=p.parse_args();info=rpc(18420,'node_info');assert info['chain_hash']==GENESIS
 if a.action=='inspect':print(json.dumps({'key':info['pubkey'],'channels':rpc(18420,'list_channels',[{'include_closed':True}])['channels']}))
 elif a.action=='fund':
  path=ROOT/'funding-r1.json'
  with path.open('x') as output:output.write('{}')
  spec=importlib.util.spec_from_file_location('address','/home/timot/twillby-work/tw-wo004-economy/ckb-address-from-lock.py');module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);lock=info['default_funding_lock_script'];payload=b'\x00'+bytes.fromhex(lock['code_hash'][2:])+bytes([module.HASH_TYPES[lock['hash_type']]])+bytes.fromhex(lock['args'][2:]);address=module.encode('ckt',payload)
  record={'network':'isolated-devnet','state':'dispatch-claimed','publicKey':info['pubkey'],'onchainBootstrapShannons':'50000000000','purpose':'Channel reserves/change only; initial offchain payment balance must remain zero'};save(path,record)
  result=subprocess.run(['/home/timot/ayrvo-wo02d-tools/extracted/ckb-cli_v1.16.0_x86_64-unknown-linux-gnu/ckb-cli','--url','http://127.0.0.1:8114','--output-format','json','wallet','transfer','--privkey-path',str(OLD/'tests/nodes/1/ckb/plain_key'),'--to-address',address,'--capacity','500','--fee-rate','1000','--max-tx-fee','0.01'],cwd=OLD,capture_output=True,text=True,timeout=120)
  hashes=re.findall(r'0x[0-9a-f]{64}',result.stdout);record.update(state='submitted' if result.returncode==0 and len(hashes)==1 else 'ambiguous',hash=hashes[0] if len(hashes)==1 else None,exitCode=result.returncode);save(path,record);print(json.dumps(record))
 else:
  funding=json.loads((ROOT/'funding-r1.json').read_text());assert funding['state']=='submitted';assert rpc(8114,'get_transaction',[funding['hash']])['tx_status']['status']=='committed'
  peer=rpc(18315,'node_info');assert peer['chain_hash']==GENESIS
  assert not rpc(18420,'list_channels',[{'include_closed':True}])['channels'];assert not any(c['pubkey']==info['pubkey'] for c in rpc(18315,'list_channels',[{'include_closed':True}])['channels'])
  path=ROOT/'opening-r1.json'
  with path.open('x') as output:output.write('{}')
  record={'network':'isolated-devnet','state':'connecting','ownerKey':info['pubkey'],'providerKey':peer['pubkey'],'ownerFundingShannons':'10000000000','expectedOwnerInitialPaymentBalance':'0'};save(path,record)
  rpc(18420,'connect_peer',[{'address':peer['addresses'][0]}],True);record['state']='opening-dispatch-claimed';save(path,record)
  try:record.update(state='acknowledged',result=rpc(18420,'open_channel',[{'pubkey':peer['pubkey'],'funding_amount':'0x2540be400','public':False}],True))
  except Exception as error:record.update(state='ambiguous',errorType=type(error).__name__)
  save(path,record);print(json.dumps(record))
