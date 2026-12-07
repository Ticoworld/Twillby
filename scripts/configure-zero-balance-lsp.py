"""Correct the fresh private LSP's spendable-vs-reserve acceptance policy only."""
import argparse,hashlib,json,os,pathlib,signal,subprocess,time,urllib.request
from datetime import datetime,timezone
ROOT=pathlib.Path('/home/timot/twillby-work/tw-wo006a-pudge')
REPO=pathlib.Path(__file__).resolve().parents[1]
GENESIS='0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606'
BINARY=REPO/'.runtime/toolchain/fiber-v0.11.0-rc2/fnn'
SHA='1e2258c2738b496866e1978adec6b2acec46f7dda48e94c160a27a53e60f47fb'
def rpc(method,params=None):
 token=(ROOT/'secrets/observer.biscuit').read_text().strip();request=urllib.request.Request('http://127.0.0.1:18614',json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params or []}).encode(),{'Content-Type':'application/json','Authorization':'Bearer '+token})
 with urllib.request.urlopen(request,timeout=10) as response:body=json.load(response)
 if body.get('error'):raise RuntimeError('Read-only LSP observation rejected')
 return body['result']
def main():
 parser=argparse.ArgumentParser();parser.add_argument('--configure-private-zero-spending-onboarding',action='store_true');args=parser.parse_args()
 if not args.configure_private_zero_spending_onboarding:parser.error('Explicit bounded zero-spending onboarding policy required')
 os.umask(0o077);output=ROOT/'zero-balance-policy-r1.json';assert not output.exists(),'Policy correction already recorded'
 gateway=json.loads((REPO/'.runtime/local/twillby-test-20261206/remote-wallet-r1/gateway.json').read_text());assert gateway['nativeRpc']=='http://127.0.0.1:18614' and gateway['provisioning']['maxMembers']==10
 configuration=ROOT/'lsp/config.yml';before=configuration.read_text();old='open_channel_auto_accept_min_ckb_funding_amount: 10000000000';assert before.count(old)==1
 assert 'listening_addr: /ip4/127.0.0.1/tcp/18644' in before and 'listening_addr: 127.0.0.1:18614' in before and 'store_sync_writes: true' in before
 assert hashlib.sha256(BINARY.read_bytes()).hexdigest()==SHA
 observed=json.loads((ROOT/'observability-r1.json').read_text());assert observed['state']=='same-identity-readiness-verified';pid=observed['pid'];assert pathlib.Path(os.readlink('/proc/'+str(pid)+'/exe'))==BINARY
 info=rpc('node_info');assert info['pubkey']==gateway['lspKey'] and info['chain_hash']==GENESIS
 channels=rpc('list_channels',[{'include_closed':True}])['channels'];pending=rpc('list_channels',[{'only_pending':True}])['channels'];assert all(not c['pending_tlcs'] for c in channels+pending)
 keys=[ROOT/'lsp/ckb/key',ROOT/'lsp/fiber/sk'];key_hashes={str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest() for p in keys}
 record={'network':'pudge-testnet','genesis':GENESIS,'at':datetime.now(timezone.utc).isoformat(),'state':'bounded-policy-correction-claimed','previousPid':pid,'beforeChannels':channels,'beforePending':pending,'keyHashesBefore':key_hashes,'binarySHA256':SHA,'changedSetting':{'name':'open_channel_auto_accept_min_ckb_funding_amount','before':10000000000,'after':0,'unit':'spendable shannons, excluding member reserve'},'memberReserveStillRequiredShannons':'10000000000','productEnrollmentLimit':10,'privateP2POnly':True,'exactFundingAndMemberExitApprovalStillRequired':True,'newIdentityCreated':False,'fundingDispatched':False}
 def save():output.write_text(json.dumps(record,indent=2))
 with output.open('x') as out:json.dump(record,out,indent=2)
 configuration.write_text(before.replace(old,'open_channel_auto_accept_min_ckb_funding_amount: 0'))
 os.kill(pid,signal.SIGTERM)
 for _ in range(80):
  try:os.kill(pid,0)
  except ProcessLookupError:break
  if pathlib.Path('/proc/'+str(pid)+'/stat').read_text().split()[2]=='Z':break
  time.sleep(.25)
 else:raise RuntimeError('Graceful stop unconfirmed; preserve existing process')
 password=(ROOT/'lsp/unlock').read_text().strip();log=ROOT/'lsp/native-zero-balance-r1.log'
 with log.open('x') as out:process=subprocess.Popen([str(BINARY),'-d',str(ROOT/'lsp'),'-c',str(configuration)],env={**os.environ,'FIBER_SECRET_KEY_PASSWORD':password,'RUST_LOG':'fnn=info,fnn::fiber::network=warn,fnn::fiber::channel=warn'},stdin=subprocess.DEVNULL,stdout=out,stderr=subprocess.STDOUT,start_new_session=True,cwd=ROOT)
 record.update(state='corrected-private-policy-process-started',pid=process.pid,log=str(log));save()
 for _ in range(60):
  try:after=rpc('node_info');break
  except Exception:
   if process.poll() is not None:raise RuntimeError('Corrected-policy process exited; preserve all files and inspect its log')
   time.sleep(.5)
 else:raise RuntimeError('Corrected-policy native readiness unconfirmed')
 assert after['pubkey']==info['pubkey'] and after['chain_hash']==GENESIS
 after_hashes={str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest() for p in keys};assert after_hashes==key_hashes
 record.update(state='corrected-policy-same-identity-ready',keyHashesAfter=after_hashes,afterChannels=rpc('list_channels',[{'include_closed':True}])['channels']);save();print(json.dumps({'network':'pudge-testnet','pid':process.pid,'sameIdentity':True,'sameKeyFiles':True,'minimumSpendableShannons':'0','requiredMemberReserveShannons':'10000000000','enrollmentLimit':10,'fundingDispatched':False}))
if __name__=='__main__':main()
