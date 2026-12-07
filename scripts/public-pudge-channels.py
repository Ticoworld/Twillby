"""One-shot fresh qualification channels; inspect never dispatches or retries."""
import argparse, json, os, pathlib, urllib.request
from datetime import datetime, timezone
ROOT=pathlib.Path('/home/timot/twillby-work/tw-wo005b-pudge')
def call(port,method,params=None,role='observer'):
 token=(ROOT/'secrets'/(role+'.biscuit')).read_text().strip()
 q=urllib.request.Request('http://127.0.0.1:'+str(port),json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params or []}).encode(),{'Content-Type':'application/json','Authorization':'Bearer '+token})
 with urllib.request.urlopen(q,timeout=30) as response:b=json.load(response)
 if b.get('error'):raise RuntimeError(str(b['error']))
 return b['result']
def save(path,record,exclusive=False):
 with path.open('x' if exclusive else 'w') as f:json.dump(record,f,indent=2);f.flush();os.fsync(f.fileno())
def main():
 os.umask(0o077);p=argparse.ArgumentParser();p.add_argument('action',choices=['open','accept','inspect']);p.add_argument('node',choices=['treasury','member']);p.add_argument('--round',choices=['r1','r2','r3'],default='r1');args=p.parse_args()
 readiness=json.loads((ROOT/'readiness-r1.json').read_text());nodes={n['name']:n for n in readiness['nodes']};sender,provider=nodes[args.node],nodes['provider']
 for n in [sender,provider]:
  info=call(n['rpc'],'node_info');assert info['chain_hash']==readiness['genesis'] and info['pubkey']==n['info']['pubkey']
 path=ROOT/(args.node+'-public-opening-'+args.round+'.json')
 if args.action=='open':
  if args.round=='r3':
   previous=json.loads((ROOT/(args.node+'-public-opening-r2.json')).read_text());assert previous['state']=='ambiguous' and 'Contract CommitmentLock should exist' in previous['error']
   assert json.loads((ROOT/'contract-config-correction-r1.json').read_text())['state']=='fresh-config-corrected-readiness-pending'
   assert (ROOT/'public-contract-cells-r1.json').exists()
   assert not [c for c in call(provider['rpc'],'list_channels',[{'include_closed':True}])['channels'] if c['pubkey']==sender['info']['pubkey']]
  if args.round=='r2':
   previous=json.loads((ROOT/(args.node+'-public-opening-r1.json')).read_text());assert previous['state']=='ambiguous' and 'feature not found, waiting for peer to send Init message' in previous['error']
   assert not [c for c in call(provider['rpc'],'list_channels',[{'include_closed':True}])['channels'] if c['pubkey']==sender['info']['pubkey']]
   assert any(p['pubkey']==provider['info']['pubkey'] for p in call(sender['rpc'],'list_peers',role='channel-operator')['peers'])
  assert not call(sender['rpc'],'list_channels',[{'include_closed':True}])['channels']
  funding=json.loads((ROOT/'faucet-observation-r1.json').read_text());assert all(c['status']=='committed' and c['matchingOutputs'][0]['capacity']=='1000000000000' for c in funding['claims'])
  amount=100000000000 if args.node=='treasury' else 10000000000
  record={'network':'pudge-testnet','state':'opening-claimed','createdAt':datetime.now(timezone.utc).isoformat(),'senderKey':sender['info']['pubkey'],'providerKey':provider['info']['pubkey'],'fundingShannons':str(amount),'public':True}
  save(path,record,True)
  try:
   if not any(p['pubkey']==provider['info']['pubkey'] for p in call(sender['rpc'],'list_peers',role='channel-operator')['peers']):
    call(sender['rpc'],'connect_peer',[{'address':provider['info']['addresses'][0]}],'channel-operator')
   record.update(state='acknowledged',result=call(sender['rpc'],'open_channel',[{'pubkey':provider['info']['pubkey'],'funding_amount':hex(amount),'public':True}],'channel-operator'))
  except Exception as error:record.update(state='ambiguous',error=str(error))
  save(path,record);print(json.dumps(record));return
 opening=json.loads(path.read_text());assert opening['state']=='acknowledged'
 channels=call(provider['rpc'],'list_channels',[{'include_closed':True}])['channels'];matching=[c for c in channels if c['pubkey']==sender['info']['pubkey']]
 if args.action=='accept':
  if matching:print(json.dumps({'state':'already-present-no-accept-dispatched','channels':matching}));return
  receipt=ROOT/(args.node+'-public-acceptance-'+args.round+'.json');record={'network':'pudge-testnet','state':'acceptance-claimed','temporaryChannelId':opening['result']['temporary_channel_id'],'providerFundingShannons':'20000000000'};save(receipt,record,True)
  try:record.update(state='acknowledged',result=call(provider['rpc'],'accept_channel',[{'temporary_channel_id':record['temporaryChannelId'],'funding_amount':'0x4a817c800'}],'channel-operator'))
  except Exception as error:record.update(state='ambiguous',error=str(error))
  save(receipt,record);print(json.dumps(record));return
 left=[c for c in call(sender['rpc'],'list_channels',[{'include_closed':True}])['channels'] if c['pubkey']==provider['info']['pubkey']]
 record={'network':'pudge-testnet','observedAt':datetime.now(timezone.utc).isoformat(),'sender':left,'provider':matching}
 if len(left)==len(matching)==1 and all(c['state']['state_name']=='ChannelReady' for c in left+matching):
  assert left[0]['channel_id']==matching[0]['channel_id'] and left[0]['is_public'] and matching[0]['is_public']
  if args.node=='member':assert int(left[0]['local_balance'],16)==0
  record['state']='both-ready';target=ROOT/(args.node+'-public-ready-r1.json')
  if not target.exists():save(target,record,True)
 print(json.dumps(record))
if __name__=='__main__':main()
