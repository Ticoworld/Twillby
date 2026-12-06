#!/usr/bin/env python3
"""One-shot native Fiber payment on the isolated TW-WO-003 devnet only."""
import argparse,json,os,pathlib,time,urllib.request
from datetime import datetime,timezone
ROOT=pathlib.Path(__file__).resolve().parents[1]
RECEIPT=ROOT/'.runtime/transactions/TW-WO-003-devnet-native.json'
CHAIN='0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19'
CHANNEL='0xa92db8bb006596a880892be8e80b1e8d40a9005e048e032e0744bbc7bb0d019e'
SENDER='http://127.0.0.1:18314';RECEIVER='http://127.0.0.1:18315'; AMOUNT=100_000_000

def rpc(url,method,params):
 body=json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params}).encode();q=urllib.request.Request(url,body,{'Content-Type':'application/json'})
 with urllib.request.urlopen(q,timeout=20) as response:result=json.load(response)
 if result.get('error'):raise RuntimeError(f"{method} RPC error: {result['error'].get('code')}")
 return result['result']
def channel(url):
 c=next((x for x in rpc(url,'list_channels',[{'only_pending':False}])['channels'] if x['channel_id']==CHANNEL),None)
 if not c:raise RuntimeError('expected isolated channel missing')
 return {'channel_id':c['channel_id'],'outpoint':c.get('channel_outpoint'),'state':c['state']['state_name'],'enabled':c.get('enabled'),'local_shannons':int(c['local_balance'],16),'remote_shannons':int(c['remote_balance'],16),'pending_count':len(c.get('pending_tlcs') or [])}
def save(record):
 with RECEIPT.open('w',encoding='utf8') as f:json.dump(record,f,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())
def main():
 p=argparse.ArgumentParser();p.add_argument('--execute-devnet-test-payment',action='store_true');a=p.parse_args()
 if not a.execute_devnet_test_payment:p.error('explicit devnet test flag required')
 RECEIPT.parent.mkdir(parents=True,exist_ok=True)
 fd=os.open(RECEIPT,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600);os.close(fd)
 record={'network':'isolated CKB devnet','chain_hash':CHAIN,'amount_shannons':AMOUNT,'started_at_utc':datetime.now(timezone.utc).isoformat(),'stage':'preflight','secrets_recorded':False};save(record)
 try:
  info1=rpc(SENDER,'node_info',[]);info2=rpc(RECEIVER,'node_info',[])
  if info1['chain_hash']!=CHAIN or info2['chain_hash']!=CHAIN or info1['pubkey']==info2['pubkey']:raise RuntimeError('unexpected network or identities')
  before={'sender':channel(SENDER),'receiver':channel(RECEIVER)}
  if any(c['state']!='ChannelReady' or not c['enabled'] or c['pending_count'] for c in before.values()) or before['sender']['local_shannons']<AMOUNT:raise RuntimeError('channel not clean or sufficiently funded')
  record.update({'sender_pubkey':info1['pubkey'],'receiver_pubkey':info2['pubkey'],'channels_before':before});save(record)
  inv=rpc(RECEIVER,'new_invoice',[{'amount':hex(AMOUNT),'currency':'Fibd','description':'Twillby native settlement qualification','expiry':hex(3600),'hash_algorithm':'sha256','allow_mpp':False}]); data=inv['invoice']['data'];h=data['payment_hash']
  if inv['invoice']['currency']!='Fibd' or int(inv['invoice']['amount'],16)!=AMOUNT:raise RuntimeError('invoice mismatch')
  parsed=rpc(SENDER,'parse_invoice',[{'invoice':inv['invoice_address']}])['invoice'];attrs=parsed['data']['attrs'];dest=next((x['payee_public_key'] for x in attrs if 'payee_public_key' in x),None)
  if parsed['data']['payment_hash']!=h or dest!=info2['pubkey']:raise RuntimeError('invoice destination mismatch')
  record.update({'payment_hash':h,'stage':'dispatch_started'});save(record);started=time.monotonic()
  try:
   response=rpc(SENDER,'send_payment',[{'invoice':inv['invoice_address'],'max_fee_amount':hex(1_000_000),'timeout':hex(60)}]);record['send_acknowledged']=True;record['initial_sender_status']=response.get('status')
  except Exception as e:record.update({'send_acknowledged':False,'send_error_type':type(e).__name__})
  save(record)
  for _ in range(15):
   try:
    pay=rpc(SENDER,'get_payment',[{'payment_hash':h}]);incoming=rpc(RECEIVER,'get_invoice',[{'payment_hash':h}]);after={'sender':channel(SENDER),'receiver':channel(RECEIVER)}
    record.update({'sender_status':pay.get('status'),'receiver_invoice_status':incoming.get('status'),'fee_shannons':int(pay.get('fee','0x0'),16),'channels_after':after,'elapsed_ms':int((time.monotonic()-started)*1000)})
    if pay.get('status') in ('Success','Succeeded','Failed') and not any(c['pending_count'] for c in after.values()):break
   except Exception as e:record['query_error_type']=type(e).__name__
   time.sleep(2)
  record['stage']='reconciled' if record.get('sender_status') in ('Success','Succeeded') and record.get('receiver_invoice_status')=='Paid' and not any(c['pending_count'] for c in record.get('channels_after',{}).values()) else 'unresolved';record['finished_at_utc']=datetime.now(timezone.utc).isoformat();save(record);print(json.dumps(record,indent=2));return 0 if record['stage']=='reconciled' else 2
 except Exception as e:record.update({'stage':'error','error_type':type(e).__name__,'error':str(e)});save(record);print(json.dumps(record,indent=2));return 2
if __name__=='__main__':raise SystemExit(main())
