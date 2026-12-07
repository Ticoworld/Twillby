"""One fresh Pudge LSP/provider channel. Never modifies retained channels/keys."""
import argparse,json,os,pathlib,subprocess,urllib.request
from datetime import datetime,timezone
ROOT=pathlib.Path('/home/timot/twillby-work/tw-wo006a-pudge')
OLD=pathlib.Path('/home/timot/twillby-work/tw-wo005b-pudge')
REPO=pathlib.Path(__file__).resolve().parents[1]
GENESIS='0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606'
def rpc(port,role,method,params=None):
 root=ROOT if port==18614 else OLD
 token=(root/'secrets'/(role+'.biscuit')).read_text().strip()
 request=urllib.request.Request('http://127.0.0.1:'+str(port),json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params or []}).encode(),{'Content-Type':'application/json','Authorization':'Bearer '+token})
 with urllib.request.urlopen(request,timeout=30) as response:body=json.load(response)
 if body.get('error'):raise RuntimeError('Native route operation rejected: '+str(body['error'].get('code')))
 return body['result']
def save(path,record,new=False):
 with path.open('x' if new else 'w') as out:json.dump(record,out,indent=2);out.flush();os.fsync(out.fileno())
def source_git(*args):
 # This retained checkout is managed by Windows Git (CRLF conversion enabled in
 # its global configuration). Use that exact Git/configuration for clean-source
 # checks; Linux Git otherwise reports line-ending-only changes across baseline.
 windows_repo=subprocess.check_output(['wslpath','-w',str(REPO)],text=True).strip()
 return subprocess.check_output(['/mnt/c/Program Files/Git/cmd/git.exe','-C',windows_repo,*args],text=True).strip()
def main():
 os.umask(0o077);parser=argparse.ArgumentParser();parser.add_argument('action',choices=['connect','open','accept','inspect']);parser.add_argument('--fresh-006a-provider-route',action='store_true');args=parser.parse_args()
 if not args.fresh_006a_provider_route:parser.error('Explicit fresh route required')
 left=rpc(18614,'observer','node_info');right=rpc(18515,'observer','node_info')
 assert left['chain_hash']==right['chain_hash']==GENESIS
 assert left['pubkey']==json.loads((ROOT/'readiness-r1.json').read_text())['nodes'][0]['info']['pubkey']
 assert right['pubkey']==next(n for n in json.loads((OLD/'readiness-r1.json').read_text())['nodes'] if n['name']=='provider')['info']['pubkey']
 path=ROOT/'provider-route-opening-r1.json'
 def channels(port,key):return [c for c in rpc(port,'observer','list_channels',[{'include_closed':True}])['channels'] if c['pubkey']==key]
 if args.action=='connect':
  if not any(p['pubkey']==right['pubkey'] for p in rpc(18614,'channel-operator','list_peers')['peers']):rpc(18614,'channel-operator','connect_peer',[{'address':right['addresses'][0]}])
  print(json.dumps({'network':'pudge-testnet','peerConnectionRequested':True,'fundingDispatched':False}));return
 if args.action in ('open','accept'):
  assert not source_git('status','--porcelain'),'Committed source required'
  commit=source_git('rev-parse','HEAD')
 if args.action=='open':
  assert not path.exists(),'Opening already claimed; inspect without replay'
  assert not channels(18614,right['pubkey']) and not channels(18515,left['pubkey'])
  assert any(p['pubkey']==right['pubkey'] for p in rpc(18614,'channel-operator','list_peers')['peers']),'Connect and verify the peer first'
  record={'network':'pudge-testnet','genesis':GENESIS,'sourceCommit':commit,'createdAt':datetime.now(timezone.utc).isoformat(),'lspKey':left['pubkey'],'providerKey':right['pubkey'],'lspContributionShannons':'50000000000','state':'opening-claimed'};save(path,record,True)
  try:record.update(state='acknowledged',result=rpc(18614,'channel-operator','open_channel',[{'pubkey':right['pubkey'],'funding_amount':'0xba43b7400','public':True}]))
  except Exception as error:record.update(state='ambiguous',error=str(error))
  save(path,record);print(json.dumps(record));return
 record=json.loads(path.read_text());assert record['state']=='acknowledged'
 if args.action=='accept':
  if channels(18515,left['pubkey']):print(json.dumps({'state':'provider-channel-already-present-no-accept-dispatched'}));return
  target=ROOT/'provider-route-acceptance-r1.json';accepted={'network':'pudge-testnet','sourceCommit':commit,'state':'acceptance-claimed','temporaryChannelId':record['result']['temporary_channel_id'],'providerContributionShannons':'20000000000'};save(target,accepted,True)
  try:accepted.update(state='acknowledged',result=rpc(18515,'channel-operator','accept_channel',[{'temporary_channel_id':accepted['temporaryChannelId'],'funding_amount':'0x4a817c800'}]))
  except Exception as error:accepted.update(state='ambiguous',error=str(error))
  save(target,accepted);print(json.dumps(accepted));return
 a,b=channels(18614,right['pubkey']),channels(18515,left['pubkey']);result={'network':'pudge-testnet','at':datetime.now(timezone.utc).isoformat(),'lsp':a,'provider':b}
 if len(a)==len(b)==1 and all(c['state']['state_name']=='ChannelReady' for c in a+b):
  assert a[0]['channel_id']==b[0]['channel_id'] and a[0]['is_public'] and b[0]['is_public'];result['state']='both-ready'
  target=ROOT/'provider-route-ready-r1.json'
  if not target.exists():save(target,result,True)
 print(json.dumps(result))
if __name__=='__main__':main()
