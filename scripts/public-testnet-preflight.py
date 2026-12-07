"""Read-only public-testnet preparation; no credentials, registration or payment."""
import concurrent.futures,json,os,pathlib,re,subprocess,urllib.request
from datetime import datetime,timezone
EXPECTED='0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606'
def query(url,method,params):
 try:
  request=urllib.request.Request(url,json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params}).encode(),{'Content-Type':'application/json'})
  with urllib.request.urlopen(request,timeout=8) as response:body=json.load(response)
  return {'ok':not bool(body.get('error')),'result':body.get('result'),'errorCode':body.get('error',{}).get('code')}
 except Exception as error:return {'ok':False,'reason':type(error).__name__}
jobs={'publicGenesis':('https://testnet.ckbapp.dev/','get_block_hash',['0x0']),'publicTip':('https://testnet.ckbapp.dev/','get_tip_header',[]),'publicIndexer':('https://testnet.ckbapp.dev/','get_indexer_tip',[]),'hostedLsp':('http://127.0.0.1:18227','node_info',[]),'sponsor':('http://127.0.0.1:18228','node_info',[])}
with concurrent.futures.ThreadPoolExecutor(max_workers=5) as executor:results=dict(zip(jobs,executor.map(lambda job:query(*job),jobs.values())))
# Only public chain identity/tip and native authorization outcome leave the host.
checks={}
for name,result in results.items():
 if name in ['hostedLsp','sponsor']:
  value=result.get('result') or {};checks[name]={'reachable':result['ok'],'errorCode':result.get('errorCode'),'reason':result.get('reason'),'chainMatches':value.get('chain_hash')==EXPECTED if result['ok'] else None}
 else:checks[name]=result
listeners=subprocess.run(['ss','-ltnp'],capture_output=True,text=True,check=True).stdout
resources=[]
for port in [18227,18228,18230,18231,18314,18315,18316,18418,55433]:
 lines=[line for line in listeners.splitlines() if re.search(r':'+str(port)+r'\s',line)]
 pids={int(pid) for line in lines for pid in re.findall(r'pid=(\d+)',line)}
 for pid in pids:
  status=pathlib.Path(f'/proc/{pid}/status').read_text(encoding='utf-8');rss=re.search(r'^VmRSS:\s+(\d+) kB',status,re.M)
  resources.append({'port':port,'pid':pid,'residentKiB':int(rss.group(1)) if rss else None})
record={'at':datetime.now(timezone.utc).isoformat(),'state':'read-only-preflight','network':'pudge-testnet' if results['publicGenesis'].get('result')==EXPECTED else 'unverified','checks':checks,'resources':resources,'deploymentQualified':False,'paymentsAttempted':0,'purchases':0,'publicListenersCreated':0,'historicalFinancialStateChanged':False}
path=pathlib.Path('/home/timot/twillby-work/tw-wo004-owner/public-testnet-preflight-r1.json')
with path.open('x',encoding='utf-8') as output:json.dump(record,output,indent=2)
os.chmod(path,0o600);print(json.dumps(record))
