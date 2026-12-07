"""Private relay chain-read qualification, independent of old financial recovery."""
import json,pathlib,sys,urllib.request
from datetime import datetime,timezone
URL='http://172.23.32.1:18116/'
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def rpc(method,params):
 request=urllib.request.Request(URL,json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params}).encode(),{'Content-Type':'application/json'})
 with opener.open(request,timeout=12) as response:body=json.load(response)
 if body.get('error'):raise RuntimeError('Read-only relay method rejected')
 return body['result']
genesis=rpc('get_block_hash',['0x0']);assert genesis=='0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606'
header=rpc('get_tip_header',[])
checks={}
for name,method,params in [('headerByNumber','get_header_by_number',[header['number']]),('medianTime','get_block_median_time',[header['hash']]),('indexer','get_indexer_tip',[])]:
 try:checks[name]={'ok':True,'result':rpc(method,params)}
 except Exception as error:checks[name]={'ok':False,'reason':type(error).__name__,'httpStatus':getattr(error,'code',None)}
if checks['headerByNumber']['ok']:
 verified=checks['headerByNumber']['result'];assert verified['hash']==header['hash'] and verified['number']==header['number']
 checks['headerByNumber']['result']={'hash':verified['hash'],'number':verified['number']}
record={'network':'pudge-testnet','state':'private-relay-chain-reads-verified' if all(c['ok'] for c in checks.values()) else 'partial-private-relay-transport','at':datetime.now(timezone.utc).isoformat(),'genesis':genesis,'header':{'number':header['number'],'hash':header['hash']},'checks':checks,'transport':'WSL to existing Windows private allowlist relay; local/private addresses bypass ambient HTTP proxy','newFinancialOperations':0,'nodesRestarted':0,'publicDeploymentQualified':False}
name='pudge-transport-after-relay-reload-r1.json' if '--after-relay-reload' in sys.argv else 'pudge-transport-r1.json'
path=pathlib.Path('/home/timot/twillby-work/tw-wo004-owner')/name
with path.open('x',encoding='utf-8') as output:json.dump(record,output,indent=2)
print(json.dumps(record))
