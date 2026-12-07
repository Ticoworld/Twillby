"""Controlled observability restart of ONLY the fresh 006A LSP; no state reset."""
import argparse,hashlib,json,os,pathlib,signal,subprocess,time,urllib.request
from datetime import datetime,timezone
ROOT=pathlib.Path('/home/timot/twillby-work/tw-wo006a-pudge')
GENESIS='0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606'
BINARY=pathlib.Path('/mnt/c/Users/timot/Desktop/2026/CKB/Twillby/.runtime/toolchain/fiber-v0.11.0-rc2/fnn')
SHA='1e2258c2738b496866e1978adec6b2acec46f7dda48e94c160a27a53e60f47fb'
def rpc(method,params=None):
 token=(ROOT/'secrets/observer.biscuit').read_text().strip();request=urllib.request.Request('http://127.0.0.1:18614',json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params or []}).encode(),{'Content-Type':'application/json','Authorization':'Bearer '+token})
 with urllib.request.urlopen(request,timeout=10) as response:body=json.load(response)
 if body.get('error'):raise RuntimeError('Read-only LSP observation rejected')
 return body['result']
def main():
 parser=argparse.ArgumentParser();parser.add_argument('--enable-fresh-lsp-diagnostics',action='store_true');args=parser.parse_args()
 if not args.enable_fresh_lsp_diagnostics:parser.error('Explicit controlled fresh-LSP observability action required')
 os.umask(0o077);output=ROOT/'observability-r1.json'
 if output.exists():raise RuntimeError('Observability restart already recorded; preserve current process')
 assert hashlib.sha256(BINARY.read_bytes()).hexdigest()==SHA
 pid=json.loads((ROOT/'prepare-r1.json').read_text())['nodes'][0]['pid'];assert pathlib.Path(os.readlink('/proc/'+str(pid)+'/exe'))==BINARY
 command=pathlib.Path('/proc/'+str(pid)+'/cmdline').read_bytes().split(b'\0');assert str(ROOT/'lsp/config.yml').encode() in command
 info=rpc('node_info');expected=json.loads((ROOT/'readiness-r1.json').read_text())['nodes'][0]['info'];assert info['pubkey']==expected['pubkey'] and info['chain_hash']==GENESIS
 channels=rpc('list_channels',[{'include_closed':True}])['channels'];pending=rpc('list_channels',[{'only_pending':True}])['channels'];assert all(not c['pending_tlcs'] for c in channels+pending),'Do not interrupt TLCs'
 assert 'store_sync_writes: true' in (ROOT/'lsp/config.yml').read_text()
 key_paths=[ROOT/'lsp/ckb/key',ROOT/'lsp/fiber/sk'];assert all(p.is_file() for p in key_paths)
 key_hashes={str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest() for p in key_paths}
 record={'network':'pudge-testnet','genesis':GENESIS,'at':datetime.now(timezone.utc).isoformat(),'previousPid':pid,'state':'controlled-stop-claimed','beforeChannels':channels,'beforePending':pending,'binarySHA256':SHA,'keyHashesBefore':key_hashes,'nodeRecreated':False,'signerReplaced':False,'historicalStateRestored':False,'scope':'Only fresh 006A LSP; diagnostics before any member funding or payment'}
 def save():output.write_text(json.dumps(record,indent=2))
 with output.open('x') as out:json.dump(record,out,indent=2)
 os.kill(pid,signal.SIGTERM)
 for _ in range(80):
  try:os.kill(pid,0)
  except ProcessLookupError:break
  if pathlib.Path('/proc/'+str(pid)+'/stat').read_text().split()[2]=='Z':break
  time.sleep(.25)
 else:raise RuntimeError('Graceful stop not confirmed; do not force kill or start another native process')
 password=(ROOT/'lsp/unlock').read_text().strip();log=ROOT/'lsp/native-observability-r1.log'
 with log.open('x') as out:process=subprocess.Popen([str(BINARY),'-d',str(ROOT/'lsp'),'-c',str(ROOT/'lsp/config.yml')],env={**os.environ,'FIBER_SECRET_KEY_PASSWORD':password,'RUST_LOG':'fnn=info,fnn::lsp=debug,fnn::fiber::network=debug,fnn::fiber::channel=debug'},stdin=subprocess.DEVNULL,stdout=out,stderr=subprocess.STDOUT,start_new_session=True,cwd=ROOT)
 record.update(state='same-state-diagnostic-process-started',pid=process.pid,log=str(log));save()
 for _ in range(60):
  try:after=rpc('node_info');break
  except Exception:
   if process.poll() is not None:raise RuntimeError('Diagnostic process exited; preserve its log and all retained state')
   time.sleep(.5)
 else:raise RuntimeError('Diagnostic native readiness unconfirmed; preserve state')
 assert after['chain_hash']==GENESIS and after['pubkey']==info['pubkey']
 after_hashes={str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest() for p in key_paths};assert after_hashes==key_hashes
 record.update(state='same-identity-readiness-verified',keyHashesAfter=after_hashes,afterChannels=rpc('list_channels',[{'include_closed':True}])['channels']);save();print(json.dumps({'network':'pudge-testnet','pid':process.pid,'sameIdentity':True,'sameKeyFiles':True,'existingFundedRouteRetained':True,'nodeRecreated':False,'fundingDispatched':False}))
if __name__=='__main__':main()
