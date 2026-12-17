// Fresh qualification of the new authority path, not a replay of the accepted journey.
import {chromium} from 'playwright-core';
import pg from 'pg';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {readFileSync,writeFileSync,openSync,closeSync} from 'node:fs';
import {RemoteTreasury} from '../build/remote-treasury.js';
if(!process.argv.includes('--qualify-isolated-devnet-authority')||process.env.TWILLBY_TEST_DATABASE!=='1'||process.env.PGDATABASE!=='twillby_economy_test')throw Error('Explicit isolated authority qualification required');
const root='../../.runtime/local/twillby-test-20261206/',origin='http://127.0.0.1:18884';
const prior=JSON.parse(readFileSync('../../docs/evidence/receipts/payout-safety-economy-devnet-r1.json','utf8'));
const prepared=JSON.parse(readFileSync('../../.runtime/transactions/payout-safety-authority-prepare-r2.json','utf8'));
const scopeRoot='\\\\wsl.localhost\\Ubuntu\\home\\timot\\twillby-work\\tw-wo004-authority\\secrets\\';
const observer=readFileSync(scopeRoot+'observer.biscuit','utf8').trim(),payer=readFileSync(scopeRoot+'payer.biscuit','utf8').trim();
const providerCredential=readFileSync(root+'economyProviderAKey.txt','utf8').trim();
const receiptPath='../../docs/evidence/receipts/payout-safety-authority-commerce-devnet-r1.json';closeSync(openSync(receiptPath,'wx'));
const record={network:'isolated-devnet',startedAt:new Date().toISOString(),scope:'New authority path: two fresh concurrent sponsored requests, canonical accounting, native scopes and independent provider receipts. Not browser receiving or a repeat of earn/spend/withdraw.',stage:'preflight',requests:[],screenshots:[]};
const save=()=>writeFileSync(receiptPath,JSON.stringify(record,null,2)+'\n');save();
const pool=new pg.Pool();let browser;
const rpc=async(port,method,params=[])=>{const response=await fetch('http://127.0.0.1:'+port,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+observer},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(15000)});const body=await response.json();assert.equal(body.error,undefined);return body.result;};
const channel=async port=>{const channels=(await rpc(port,'list_channels',[{only_pending:false}])).channels;const route=channels.find(item=>item.channel_id==='0xa92db8bb006596a880892be8e80b1e8d40a9005e048e032e0744bbc7bb0d019e');assert.equal(route.state.state_name,'ChannelReady');return {localShannons:BigInt(route.local_balance).toString(),remoteShannons:BigInt(route.remote_balance).toString(),pending:(route.pending_tlcs||[]).length,otherPending:channels.filter(item=>item.channel_id!==route.channel_id).reduce((sum,item)=>sum+(item.pending_tlcs||[]).length,0)};};
const totals=async()=> (await pool.query('SELECT allocation,reserved,task_reserved,spent FROM programmes WHERE id=$1',[prior.programmeId])).rows[0];
async function call(context,path,body){const response=await context.request.fetch(origin+'/api'+path,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{origin,'content-type':'application/json'},...(body===undefined?{}:{data:body})});return {status:response.status(),body:await response.json()};}
async function accepted(context,path,body){const response=await call(context,path,body);assert.ok(response.status>=200&&response.status<300,'Product request rejected at '+path+': '+JSON.stringify(response.body));return response.body;}
try{
 record.before={treasury:await channel(18314),provider:await channel(18315),programme:await totals()};assert.equal(record.before.treasury.pending,0);assert.equal(record.before.programme.reserved,'0');assert.equal(record.before.programme.task_reserved,'0');save();
 const profileResponse=await fetch('http://127.0.0.1:18886/profile',{headers:{authorization:'Bearer '+providerCredential}});assert.equal(profileResponse.status,200);record.providerProfile=await profileResponse.json();assert.equal(record.providerProfile.destination,'02bcbd0e0d811d13363af1e5998f56e74e6aab8a7aa44005e1ce7d696a4d3f10f6');
 browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
 const organizer=await browser.newContext({storageState:root+'economy-r1-organizer-browser-state.json',viewport:{width:1440,height:1000}}),member=await browser.newContext({storageState:root+'economy-r1-member-browser-state.json',viewport:{width:430,height:932}});
 const me=await accepted(member,'/me'),readiness=await accepted(member,'/payment-readiness?programmeId='+prior.programmeId);assert.equal(readiness.ready,true,'Live product must have both authority and durable reconciliation readiness');record.readinessBefore=readiness;
 const services=await accepted(member,'/programmes/'+prior.programmeId+'/services'),service=services.find(item=>item.payment_enabled&&item.price===record.providerProfile.priceShannons);assert.ok(service);
 assert.ok(BigInt(record.before.programme.allocation)-BigInt(record.before.programme.spent)>=2n*BigInt(service.price));
 for(let index=0;index<2;index++){
  const pass=await accepted(organizer,'/programmes/'+prior.programmeId+'/passes',{memberId:me.id,offeringId:service.id,limit:service.price,expiresAt:new Date(Date.now()+86400000).toISOString()});
  record.requests.push({passId:pass.id,body:{passId:pass.id,offeringId:service.id,idempotencyKey:'authority-'+randomUUID(),confirm:true}});
 }
 record.stage='dispatching-two-fresh-requests';save();const started=performance.now();
 const replies=await Promise.all(record.requests.map(request=>call(member,'/orders',request.body)));
 for(let index=0;index<record.requests.length;index++){
  const request=record.requests[index];request.httpStatus=replies[index].status;request.initial=replies[index].body;
  const found=(await pool.query('SELECT id,state FROM orders WHERE member_id=$1 AND idempotency_key=$2',[me.id,request.body.idempotencyKey])).rows[0];
  if(found){request.orderId=found.id;request.state=found.state;}else request.state='rejected-before-reservation';
 }
 save();
 for(let iteration=0;iteration<80;iteration++){
  for(const request of record.requests.filter(item=>item.orderId&&!['delivered','failed'].includes(item.state))){
   const result=await call(member,'/orders/'+request.orderId+'/reconcile',{});request.lastReconciliation=result.body;
   request.state=(await pool.query('SELECT state FROM orders WHERE id=$1',[request.orderId])).rows[0].state;
  }
  save();if(record.requests.every(request=>['delivered','failed','rejected-before-reservation'].includes(request.state)))break;
  await new Promise(resolve=>setTimeout(resolve,250));
 }
 record.elapsedMilliseconds=Math.round(performance.now()-started);assert.ok(record.requests.every(request=>['delivered','failed','rejected-before-reservation'].includes(request.state)),'Do not replay interrupted or ambiguous requests');
 const delivered=record.requests.filter(request=>request.state==='delivered');assert.ok(delivered.length>=1,'At least one real new-authority settlement is required');
 const remote=new RemoteTreasury('http://127.0.0.1:18887',observer,payer,'sponsored_order');
 for(const request of record.requests.filter(item=>item.orderId)){
  const claim=(await pool.query('SELECT * FROM treasury_dispatch_claims WHERE source_kind=$1 AND source_id=$2',['sponsored_order',request.orderId])).rows[0];
  if(!claim){assert.equal(request.state,'failed');continue;}
  request.claim={id:claim.id,paymentHash:claim.payment_hash,state:claim.state,claimedAt:claim.dispatch_claimed_at,invoiceSha256:createHash('sha256').update(claim.invoice).digest('hex')};
  if(request.state==='delivered'){
   const sender=await rpc(18314,'get_payment',[{payment_hash:claim.payment_hash}]);request.sender={payment_hash:sender.payment_hash,status:sender.status,created_at:sender.created_at,last_updated_at:sender.last_updated_at,fee:sender.fee};
   const provider=await rpc(18315,'get_invoice',[{payment_hash:claim.payment_hash}]);
   assert.equal(request.sender.status,'Success');assert.equal(provider.status,'Paid');assert.equal(provider.invoice.data.payment_hash,claim.payment_hash);assert.equal(BigInt(provider.invoice.amount).toString(),service.price);
   request.independentReceipt={status:provider.status,paymentHash:provider.invoice.data.payment_hash,amountShannons:BigInt(provider.invoice.amount).toString(),currency:provider.invoice.currency};
   assert.equal(claim.state,'settled');
   const replay=await accepted(member,'/orders',request.body);assert.equal(replay.id,request.orderId);assert.equal(replay.state,'delivered');
   request.duplicateGatewayResult=await remote.payAuthorized({invoice:claim.invoice,paymentHash:claim.payment_hash,reference:claim.reference,destination:claim.destination,asset:'CKB',amount:claim.amount,maxFee:claim.max_fee,expiresAt:new Date(claim.authorization_expires_at).toISOString()});
   assert.equal(request.duplicateGatewayResult.state,'ambiguous');
  }
 }
 const freshHashes=record.requests.filter(item=>item.claim).map(item=>item.claim.paymentHash);assert.equal(new Set(freshHashes).size,freshHashes.length);
 record.after={treasury:await channel(18314),provider:await channel(18315),programme:await totals(),capacity:await remote.capacity()};
 const subsidy=BigInt(service.price)*BigInt(delivered.length);
 assert.equal(record.after.treasury.localShannons,(BigInt(record.before.treasury.localShannons)-subsidy).toString());assert.equal(record.after.provider.localShannons,(BigInt(record.before.provider.localShannons)+subsidy).toString());
 assert.equal(record.after.programme.spent,(BigInt(record.before.programme.spent)+subsidy).toString());assert.equal(record.after.programme.reserved,'0');assert.equal(record.after.programme.task_reserved,'0');assert.equal(record.after.treasury.pending,0);assert.equal(record.after.treasury.otherPending,record.before.treasury.otherPending);
 record.accounting={settledRequests:delivered.length,subsidyShannons:subsidy.toString(),routingFeeShannons:'0',canonicalPhysicalId:prepared.physicalId,personalChannelsRequired:0};
 for(const [role,context] of [['member',member],['organizer',organizer]]){
  const page=await context.newPage();await page.goto(origin,{waitUntil:'networkidle'});await page.getByRole('button',{name:'Economy qualification guild',exact:false}).click();await page.getByRole('button',{name:'Community learning programme',exact:false}).click();
  if(role==='organizer')await page.getByRole('button',{name:'Overview',exact:true}).click();
  await page.getByText('Sponsored access is ready',{exact:true}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Live product must not overflow');
  const screenshot='../../docs/evidence/screenshots/payout-safety-authority-'+role+'-live.png';await page.screenshot({path:screenshot,fullPage:true});record.screenshots.push(screenshot);
 }
 record.stage='completed-authority-commerce-checkpoint';record.finishedAt=new Date().toISOString();save();console.log(JSON.stringify({stage:record.stage,accounting:record.accounting,elapsedMilliseconds:record.elapsedMilliseconds}));
}catch(error){record.stage='stopped-preserving-any-inflight-payment';record.errorName=error?.name??'Error';save();throw error;}
finally{await browser?.close();await pool.end();}
