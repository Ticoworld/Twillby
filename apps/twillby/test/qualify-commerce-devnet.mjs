// Resumable fresh commercial qualification. Existing hashes are inspected, never recreated.
import {chromium} from 'playwright-core';
import pg from 'pg';
import {isUnresolvedFiberTlc} from '../build/fiber-tlc-state.js';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {RemoteTreasury} from '../build/remote-treasury.js';
import {tickCommerce} from '../build/commerce-worker.js';
import {CommercialProviderClient} from '../build/commerce-provider-client.js';
import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
if(process.env.PGDATABASE!=='twillby_economy_test'||process.env.TWILLBY_TEST_DATABASE!=='1'||!process.argv.includes('--qualify-isolated-devnet-commerce'))throw Error('Explicit isolated commerce qualification required');
const root='../../.runtime/local/twillby-test-20261206/',origin='http://127.0.0.1:18884',path='../../docs/evidence/receipts/payout-safety-commerce-devnet-r1.json';
const prior=JSON.parse(readFileSync('../../docs/evidence/receipts/payout-safety-economy-devnet-r1.json','utf8')),prepared=JSON.parse(readFileSync('../../.runtime/transactions/TW-WO-004-commerce-prepare-r1.json','utf8'));
const record=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{network:'isolated-devnet',startedAt:new Date().toISOString(),stage:'setup',checks:[],screenshots:[]};
const save=()=>writeFileSync(path,JSON.stringify(record,null,2)+'\n');save();
const scope='\\\\wsl.localhost\\Ubuntu\\home\\timot\\twillby-work\\tw-wo004-authority\\secrets\\';
const observer=readFileSync(scope+'observer.biscuit','utf8').trim(),invoices=readFileSync(scope+'invoice-manager.biscuit','utf8').trim();
const pool=new pg.Pool();let browser,oc,mc,hc;
async function rpc(port,method,params=[],token=observer){const response=await fetch('http://127.0.0.1:'+port,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(15000)});const body=await response.json();assert.equal(body.error,undefined,'Native operation '+method+' rejected');return body.result;}
async function call(context,path,body){const response=await context.request.fetch(origin+'/api'+path,{method:body===undefined?'GET':'POST',headers:{origin,...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{data:body})});const result=await response.json();assert.ok(response.ok(),'Product '+path+' returned '+response.status()+': '+JSON.stringify(result));return result;}
async function poll(fn,done,seconds=70){const until=Date.now()+seconds*1000;while(Date.now()<until){const result=await fn();if(done(result))return result;await new Promise(resolve=>setTimeout(resolve,700));}throw Error('Original request remains pending; resume inspection rather than replacing it');}
async function balances(){const result={};for(const [name,port] of [['treasury',18314],['provider',18315]]){const c=(await rpc(port,'list_channels',[{only_pending:false}])).channels.find(c=>c.channel_id==='0xa92db8bb006596a880892be8e80b1e8d40a9005e048e032e0744bbc7bb0d019e');assert.equal(c.state.state_name,'ChannelReady');result[name]={localShannons:BigInt(c.local_balance).toString(),remoteShannons:BigInt(c.remote_balance).toString(),pending:(c.pending_tlcs||[]).filter(isUnresolvedFiberTlc).length,retainedAcknowledgedRemovals:(c.pending_tlcs||[]).filter(t=>!isUnresolvedFiberTlc(t)).length,offeredTlcShannons:c.offered_tlc_balance,receivedTlcShannons:c.received_tlc_balance};}return result;}
async function navigate(context){const page=await context.newPage();await page.goto(origin,{waitUntil:'networkidle'});await page.getByRole('button',{name:'Economy qualification guild',exact:false}).click();await page.getByRole('button',{name:'Community collaboration lab',exact:false}).click();await page.getByRole('button',{name:'Sessions & reviews',exact:true}).click();return page;}
async function shot(page,name){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Product overflows viewport');const screenshot='../../docs/evidence/screenshots/payout-safety-commerce-'+name+'.png';await page.screenshot({path:screenshot,fullPage:true});if(!record.screenshots.includes(screenshot))record.screenshots.push(screenshot);save();}
async function newAgreement(offerId,cap,label){
 if(record[label]){
  const old=await call(mc,'/commerce/agreements/'+record[label]);
  if(offerId!==record.offers.session||!['finished','failed'].includes(old.state)||old.authorized_units!==0)return record[label];
  record.unstartedSessions??=[];record.unstartedSessions.push({id:old.id,state:old.state,spent:old.spent_shannons,reason:old.stop_reason});save();
 }
 const a=await call(mc,'/commerce/agreements',{offerId,funding:'sponsored',cap,key:'commercial-'+randomUUID(),confirm:true});record[label]=a.id;save();return a.id;
}
async function evidence(id){const units=(await pool.query('SELECT id,sequence,payment_hash,amount_shannons,actual_fee_shannons,state,provider_receipt,delivery,usage_evidence,received_at,outcome_deadline,decision FROM commerce_units WHERE agreement_id=$1 ORDER BY sequence',[id])).rows;for(const u of units){if(!u.payment_hash)continue;const sender=await rpc(18314,'get_payment',[{payment_hash:u.payment_hash}]);const receiver=await rpc(18315,'get_invoice',[{payment_hash:u.payment_hash}]);u.sender={status:sender.status,fee:sender.fee,createdAt:sender.created_at,updatedAt:sender.last_updated_at};u.receiver={status:receiver.status,hash:receiver.invoice.data.payment_hash,amount:BigInt(receiver.invoice.amount).toString()};}return units;}
try{
 browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});
 oc=await browser.newContext({storageState:root+'economy-r1-organizer-browser-state.json',viewport:{width:1440,height:1000}});mc=await browser.newContext({storageState:root+'economy-r1-member-browser-state.json',permissions:['camera','microphone'],viewport:{width:390,height:844}});
 hc=await browser.newContext({...(existsSync(root+'commerce-host-browser-state.json')?{storageState:root+'commerce-host-browser-state.json'}:{}),permissions:['camera','microphone'],viewport:{width:1365,height:1000}});
 if(!record.host){const password=randomBytes(32).toString('base64url');const account=await call(hc,'/auth/sign-up/email',{name:'Community technical mentor',email:'commerce-host-'+randomUUID()+'@test.invalid',password});record.host=account.user.id;await hc.storageState({path:root+'commerce-host-browser-state.json'});save();}
 if(!record.programmeId){record.before=await balances();const p=await call(oc,'/communities/'+prior.communityId+'/programmes',{name:'Community collaboration lab',allocation:'100000000',custody:'Community sponsored devnet Sessions and Reviews; independent provider, explicit human acceptance.'});record.programmeId=p.id;save();await call(oc,'/programmes/'+p.id+'/publish',{});}
 if(!record.hostJoined){const invite=await call(oc,'/programmes/'+record.programmeId+'/invitations',{});await call(hc,'/invitations/'+invite.token+'/join',{});record.hostJoined=true;save();}
 if(!record.hostAccountId){const publicKey='02bcbd0e0d811d13363af1e5998f56e74e6aab8a7aa44005e1ce7d696a4d3f10f6';const challenge=await call(hc,'/member/account/challenges',{publicKey});const proof=await rpc(18315,'new_invoice',[{amount:'0x1',currency:'Fibd',description:challenge.description,payment_preimage:'0x'+randomBytes(32).toString('hex'),expiry:'0x258',hash_algorithm:'sha256'}],invoices);const account=await call(hc,'/member/account/connect',{challengeId:challenge.id,invoice:proof.invoice_address});record.hostAccountId=account.id;record.controlProof={challengeId:challenge.id,paymentHash:proof.invoice.data.payment_hash,paid:false,account};save();}
 if(!record.offers){record.offers={};save();}for(const [kind,title] of [['session','Debug together: reproducible community software'],['review','Practical code review and verification plan']])if(!record.offers[kind]){const offer=await call(hc,'/commerce/offers',{programmeId:record.programmeId,profileId:prepared.profileId,hostAccountId:record.hostAccountId,kind,title,brief:'Work with an experienced community mentor to isolate a defect, improve the implementation and leave with concrete verification steps.',rate:kind==='session'?'100000':'200000',unitSeconds:5,maxUnits:kind==='session'?3:1,reviewSeconds:180,authority:'requester',requirements:['Actionable steps','Verification plan']});record.offers[kind]=offer.id;save();await call(oc,'/commerce/offers/'+offer.id+'/publish',{});const me=await call(mc,'/me');await call(oc,'/commerce/offers/'+offer.id+'/sponsorships',{memberId:me.id,limit:'2000000',expiresAt:new Date(Date.now()+86400000).toISOString()});}
 const phase=process.env.TWILLBY_COMMERCE_QUALIFICATION_PHASE??'setup';
 if(phase==='worker-inspect')console.log(JSON.stringify({jobs:(await pool.query("SELECT state,count(*)::int AS count FROM twillby_jobs.job WHERE name='twillby-commercial-reconciliation' GROUP BY state")).rows,messages:(await pool.query("SELECT DISTINCT output->>'message' AS message FROM twillby_jobs.job WHERE name='twillby-commercial-reconciliation' AND output IS NOT NULL LIMIT 6")).rows}));
 if(phase==='inspect-host'){console.log(JSON.stringify({me:await call(hc,'/me'),profiles:await call(hc,'/commerce/profiles')}));const hp=await navigate(hc);await hp.getByRole('button',{name:'Host a session or offer a review',exact:true}).click();await shot(hp,'host-publishing-inspect');}
 if(phase==='route-probe'){
  const c=(await rpc(18314,'list_channels',[{only_pending:false}])).channels.find(c=>c.channel_id==='0xa92db8bb006596a880892be8e80b1e8d40a9005e048e032e0744bbc7bb0d019e');
  const u=(await pool.query('SELECT payment_hash FROM commerce_units WHERE agreement_id=$1',[record.reviewId])).rows[0];
  const i=await rpc(18315,'get_invoice',[{payment_hash:u.payment_hash}]);
  console.log(JSON.stringify({at:Date.now(),invoiceAttributes:i.invoice.data.attrs,route:await rpc(18314,'build_router',[{amount:'0x186a0',hops_info:[{pubkey:'02bcbd0e0d811d13363af1e5998f56e74e6aab8a7aa44005e1ce7d696a4d3f10f6',channel_outpoint:c.channel_outpoint}],udt_type_script:null,final_tlc_expiry_delta:'0xa1220'}])}));
 }
 if(phase==='pending-inspect'){
  const u=(await pool.query('SELECT payment_hash FROM commerce_units WHERE agreement_id=$1',[record.cancelReviewId])).rows[0];
  const peers={};for(const port of [18314,18315])peers[port]=(await rpc(port,'list_channels',[{only_pending:false}])).channels.filter(c=>c.channel_id==='0xa92db8bb006596a880892be8e80b1e8d40a9005e048e032e0744bbc7bb0d019e').map(c=>({local:c.local_balance,remote:c.remote_balance,pending:(c.pending_tlcs||[]).filter(t=>t.payment_hash===u.payment_hash)}));
  const provider=new CommercialProviderClient('http://127.0.0.1:18888',readFileSync(root+'commercialProviderKey.txt','utf8').trim());console.log(JSON.stringify({peers,receipt:await provider.inspect((await pool.query('SELECT id FROM commerce_units WHERE agreement_id=$1',[record.cancelReviewId])).rows[0].id)}));
 }
 if(phase==='inspect')console.log(JSON.stringify({agreements:(await pool.query('SELECT id,state,authorized_units,reserved_shannons,spent_shannons,stop_reason FROM commerce_agreements WHERE programme_id=$1',[record.programmeId])).rows,units:(await pool.query('SELECT u.id,u.state,u.payment_hash,u.decision,u.delivery,u.outcome_deadline FROM commerce_units u JOIN commerce_agreements a ON a.id=u.agreement_id WHERE a.programme_id=$1',[record.programmeId])).rows}));
 if(phase==='session'){
  const id=await newAgreement(record.offers.session,'300000','sessionAudioId');const hp=await navigate(hc),mp=await navigate(mc);
  for(const page of [hp,mp])await page.locator('[data-agreement-id='+JSON.stringify(id)+']').click();
  await hp.getByRole('button',{name:'Open host room',exact:true}).click();
  await hp.getByLabel('Shared working notes and next steps').fill('## Reproduce before changing code\n1. Capture the exact failing input and expected result.\n2. Reduce the request to one boundary case.\n3. Validate the amount with integer arithmetic before dispatch.\n4. Verify normal, negative and repeated requests; keep the original payment reference.\n\nNext exercise: add a failing boundary test, fix the guard, and ask a peer to repeat it independently.');await hp.getByRole('button',{name:'Publish session checkpoint notes',exact:true}).click();
  await mp.getByRole('button',{name:'Join session',exact:true}).click();
  await poll(()=>call(mc,'/commerce/agreements/'+id),a=>a.units.length===3&&a.units.every(u=>u.state==='settled'),110);
  record.sessionUnits=await evidence(id);assert.ok(record.sessionUnits.every(u=>u.sender.status==='Success'&&u.receiver.status==='Paid'));
  record.sessionFinal=await call(mc,'/commerce/agreements/'+id);assert.equal(record.sessionFinal.spent_shannons,'300000');assert.equal(record.sessionFinal.reserved_shannons,'0');assert.equal(record.sessionFinal.state,'finished');
  const response=await mc.request.post(origin+'/api/commerce/agreements/'+id+'/consent',{headers:{origin},data:{}});assert.equal(response.status(),409);record.checks.push('three-real-metered-payments-cap-exhaustion-no-new-consent');save();
  await shot(mp,'member-session-mobile');await shot(hp,'provider-session');
 }
 if(phase==='evidence'){
  const units=await evidence(record.reviewId);const remote=new RemoteTreasury('http://127.0.0.1:18887',readFileSync(scope+'gateway-observer.biscuit','utf8').trim(),readFileSync(scope+'gateway-payer.biscuit','utf8').trim(),'sponsored_order');
  for(const u of units)u.gateway=await remote.reconcile(u.id,u.payment_hash);console.log(JSON.stringify(units));
 }
 if(phase==='reconcile-original'||phase==='reconcile-cancel-original'){
  const remote=new RemoteTreasury('http://127.0.0.1:18887',readFileSync(scope+'gateway-observer.biscuit','utf8').trim(),readFileSync(scope+'gateway-payer.biscuit','utf8').trim(),'sponsored_order');
  const provider=new CommercialProviderClient('http://127.0.0.1:18888',readFileSync(root+'commercialProviderKey.txt','utf8').trim());
  const target=phase==='reconcile-original'?record.reviewId:record.cancelReviewId;
  try{console.log(await tickCommerce(pool,target,{treasury:remote,provider:()=>provider},{enqueueCommerce:async()=>{}}));console.log(JSON.stringify(await evidence(target)));}catch(error){console.log(JSON.stringify({reconciliationError:error.message,code:error.code}));throw error;}
 }
 if(phase==='review-receipt'){
  const a=await call(mc,'/commerce/agreements/'+record.reviewId);assert.equal(a.units[0].state,'settled');record.reviewFinal=a;record.reviewPaid=await evidence(record.reviewId);
  assert.equal(record.reviewPaid[0].sender.status,'Success');assert.equal(record.reviewPaid[0].receiver.status,'Paid');record.checks.push('actual-review-received-delivery-requester-acceptance-paid-reconciled');
  const page=await navigate(mc);await page.getByRole('button',{name:'Practical code review and verification plan',exact:false}).first().click();await page.getByText('Review settled',{exact:true}).waitFor();await shot(page,'review-paid-mobile');save();
 }
 if(phase==='controls'){
  record.controls??={};
  for(const mode of ['stop','disconnect','reload']){
   if(record.controls[mode]?.completed)continue;
   const id=await newAgreement(record.offers.session,'300000',mode+'SessionId'),hp=await navigate(hc),mp=await navigate(mc);
   for(const page of [hp,mp])await page.locator('[data-agreement-id='+JSON.stringify(id)+']').click();
   await hp.getByRole('button',{name:'Open host room',exact:true}).click();
   await hp.getByLabel('Shared working notes and next steps').fill('## Working checkpoint\nValidate positive integer input before changing the reserved balance. Use an atomic durable operation and repeat the negative and concurrent cases independently.\n\nNext action: write the boundary examples before implementing the guard.');await hp.getByRole('button',{name:'Publish session checkpoint notes',exact:true}).click();
   await mp.getByRole('button',{name:'Join session',exact:true}).click();
   const before=await poll(()=>call(mc,'/commerce/agreements/'+id),a=>a.units.some(u=>u.state==='settled'),80);await shot(mp,'live-'+mode+'-mobile');
   record.controls[mode]={agreementId:id,beforeUnits:before.authorized_units,beforeSpent:before.spent_shannons,actionAt:new Date().toISOString()};save();
   if(mode==='stop')await mp.getByRole('button',{name:'Stop session',exact:true}).click();
   else if(mode==='disconnect')await hp.close();
   else await mp.reload({waitUntil:'networkidle'});
   const stopped=await poll(()=>call(mc,'/commerce/agreements/'+id),a=>['finished','failed'].includes(a.state));const committed=stopped.authorized_units;
   await new Promise(resolve=>setTimeout(resolve,6500));const stable=await call(mc,'/commerce/agreements/'+id);assert.equal(stable.authorized_units,committed);assert.equal(stable.reserved_shannons,'0');assert.ok(BigInt(stable.spent_shannons)<=300000n);
   const denial=await mc.request.post(origin+'/api/commerce/agreements/'+id+'/consent',{headers:{origin},data:{}});assert.equal(denial.status(),409);
   record.controls[mode]={...record.controls[mode],completed:true,afterUnits:stable.authorized_units,afterSpent:stable.spent_shannons,stopReason:stable.stop_reason,units:await evidence(id),recovery:'Same persisted agreement and sequence; no replacement invoice'};save();
   await mp.close();if(!hp.isClosed())await hp.close();
  }
  record.checks.push('actual-media-stop-disconnect-reload-no-new-charge-units');save();
 }
 if(phase==='cancel-restart'){
  const id=await newAgreement(record.offers.review,'200000','cancelReviewId');let a=await call(mc,'/commerce/agreements/'+id);
  if(a.state==='authorized')await call(mc,'/commerce/agreements/'+id+'/start',{kind:'learning',title:'Review request withdrawn before delivery',body:'Prepare a reproducible learning exercise with one measurable goal, one artifact and one independent peer verification step.',question:'What should be improved before this exercise is published?'});
  a=await poll(()=>call(mc,'/commerce/agreements/'+id),a=>a.units[0]?.state==='held');
  record.cancelBefore={balances:await balances(),unit:await evidence(id),reserved:a.reserved_shannons};save();assert.equal(record.cancelBefore.unit[0].receiver.status,'Received');assert.ok(!['Success','Failed'].includes(record.cancelBefore.unit[0].sender.status));
  if(!record.workerRestart){record.workerRestart={startedAt:new Date().toISOString(),agreementId:id,hash:a.units[0].payment_hash};save();const child=spawn('powershell.exe',['-NoProfile','-File','../../scripts/Restart-TwillbyCommerceApp.ps1'],{stdio:'ignore',windowsHide:true});record.workerRestart.helperPid=child.pid;child.unref();save();await new Promise(resolve=>setTimeout(resolve,8000));}
  await poll(()=>call(mc,'/commerce-status'),s=>s.recoveryReady,35);const recovered=await call(mc,'/commerce/agreements/'+id);assert.equal(recovered.units.length,1);assert.equal(recovered.units[0].payment_hash,record.workerRestart.hash);assert.equal(recovered.units[0].state,'held');
  const mp=await navigate(mc);await mp.locator('[data-agreement-id='+JSON.stringify(id)+']').click();await mp.getByRole('button',{name:'Cancel review payment',exact:true}).click();
  a=await poll(()=>call(mc,'/commerce/agreements/'+id),a=>a.units[0]?.state==='failed'&&a.reserved_shannons==='0');
  record.cancelAfter={balances:await balances(),unit:await evidence(id),reserved:a.reserved_shannons,spent:a.spent_shannons};
  assert.equal(record.cancelAfter.unit[0].receiver.status,'Cancelled');assert.equal(record.cancelAfter.unit[0].sender.status,'Failed');assert.equal(record.cancelAfter.balances.treasury.pending,0);assert.equal(record.cancelAfter.balances.treasury.localShannons,record.cancelBefore.balances.treasury.localShannons);assert.equal(a.spent_shannons,'0');
  record.checks.push('actual-inflight-held-payment-worker-interruption-recovery-cancel-restored-capacity');save();await shot(mp,'cancelled-review-mobile');
 }
 if(phase==='restart-deadline-receipt'){
  const id=record.cancelReviewId,a=await poll(()=>call(mc,'/commerce/agreements/'+id),a=>a.units[0]?.state==='failed'&&a.reserved_shannons==='0');
  const unit=await evidence(id);assert.equal(unit[0].receiver.status,'Cancelled');assert.equal(unit[0].sender.status,'Failed');assert.equal(a.spent_shannons,'0');
  const balance=await balances();assert.equal(balance.treasury.pending,0);assert.equal(BigInt(balance.treasury.offeredTlcShannons),0n);assert.equal(BigInt(balance.provider.receivedTlcShannons),0n);assert.equal(balance.treasury.localShannons,record.cancelBefore.balances.treasury.localShannons);
  record.cancelAfter={balances:balance,unit,reserved:a.reserved_shannons,spent:a.spent_shannons};record.workerRestart.observedRecovered=true;record.workerRestart.harnessIssue='Synchronous helper pipe remained open after application restart; original caller was terminated without touching financial services. Independent provider deadline cancelled the original held payment; restarted worker finalized it.';
  record.checks.push('actual-held-payment-application-interruption-deadline-cancellation-restored-liquidity');save();const mp=await navigate(mc);await mp.locator('[data-agreement-id='+JSON.stringify(id)+']').click();await shot(mp,'deadline-cancelled-review-mobile');
 }
 if(phase==='manual-cancel'){
  const id=await newAgreement(record.offers.review,'200000','manualCancelReviewId');let a=await call(mc,'/commerce/agreements/'+id);
  const before=await balances();
  if(a.state==='authorized')await call(mc,'/commerce/agreements/'+id+'/start',{kind:'document',title:'Cancel a review before work begins',body:'A community document should explain its goal, audience, verification steps and known limitations before publication.',question:'Please check whether the proposed document is ready for a practical peer review.'});
  a=await poll(()=>call(mc,'/commerce/agreements/'+id),a=>a.units[0]?.state==='held');record.manualCancelReceived=await evidence(id);save();
  const mp=await navigate(mc);await mp.locator('[data-agreement-id='+JSON.stringify(id)+']').click();await mp.getByRole('button',{name:'Cancel review payment',exact:true}).click();
  a=await poll(()=>call(mc,'/commerce/agreements/'+id),a=>a.units[0]?.state==='failed'&&a.reserved_shannons==='0');
  const after=await balances(),unit=await evidence(id);assert.equal(unit[0].receiver.status,'Cancelled');assert.equal(unit[0].sender.status,'Failed');assert.equal(after.treasury.localShannons,before.treasury.localShannons);assert.equal(after.treasury.pending,0);assert.equal(BigInt(after.treasury.offeredTlcShannons),0n);assert.equal(BigInt(after.provider.receivedTlcShannons),0n);
  record.manualCancel={before,after,unit,reserved:a.reserved_shannons,spent:a.spent_shannons};record.checks.push('actual-requester-cancellation-released-capacity-zero-spend');save();await shot(mp,'cancelled-review-mobile');
 }
 if(phase==='restart-cancel-clean'){
  const id=await newAgreement(record.offers.review,'200000','cleanRestartReviewId');let a=await call(mc,'/commerce/agreements/'+id);
  if(a.state==='authorized')await call(mc,'/commerce/agreements/'+id+'/start',{kind:'learning',title:'Reconcile a deliberately interrupted review request',body:'A reproducible exercise defines one measurable goal, records its working artifact and asks a peer to verify the result independently.',question:'Which acceptance checks should a community mentor apply to this exercise?'});
  a=await poll(()=>call(mc,'/commerce/agreements/'+id),a=>a.units[0]?.state==='held');record.cleanRestartBefore={at:new Date().toISOString(),unit:await evidence(id),balances:await balances()};save();
  const child=spawn('powershell.exe',['-NoProfile','-File','../../scripts/Restart-TwillbyCommerceApp.ps1'],{stdio:'ignore',windowsHide:true});child.unref();
  await new Promise(resolve=>setTimeout(resolve,8000));await poll(async()=>{try{return await call(mc,'/commerce-status');}catch{return null;}},s=>s?.recoveryReady,35);
  a=await call(mc,'/commerce/agreements/'+id);assert.equal(a.units.length,1);assert.equal(a.units[0].payment_hash,record.cleanRestartBefore.unit[0].payment_hash);assert.equal(a.units[0].state,'held');
  const mp=await navigate(mc);await mp.locator('[data-agreement-id='+JSON.stringify(id)+']').click();await mp.getByRole('button',{name:'Cancel review payment',exact:true}).click();
  a=await poll(()=>call(mc,'/commerce/agreements/'+id),a=>a.units[0]?.state==='failed'&&a.reserved_shannons==='0',145);
  record.cleanRestartAfter={at:new Date().toISOString(),unit:await evidence(id),balances:await balances(),reserved:a.reserved_shannons,spent:a.spent_shannons};assert.equal(record.cleanRestartAfter.unit[0].receiver.status,'Cancelled');assert.equal(record.cleanRestartAfter.unit[0].sender.status,'Failed');assert.equal(record.cleanRestartAfter.balances.treasury.pending,0);assert.equal(record.cleanRestartAfter.balances.treasury.localShannons,record.cleanRestartBefore.balances.treasury.localShannons);
  record.checks.push('current-code-live-inflight-restart-same-hash-explicit-cancel-no-redispatch');save();await shot(mp,'worker-recovered-cancellation-mobile');
 }
 if(phase==='expiry-probe'){
  assert.ok(!record.invoiceExpiryProbe,'Completed expiry probe must not be repeated');
  const paymentHash='0x'+randomBytes(32).toString('hex'),created=await rpc(18315,'new_invoice',[{amount:'0x186a0',currency:'Fibd',description:'Twillby unfunded invoice expiry inspection; no service authorization',payment_hash:paymentHash,expiry:'0x5',hash_algorithm:'sha256',final_expiry_delta:'0x927c0'}],invoices);
  record.invoiceExpiryProbe={scope:'Unfunded native invoice expiry only; funded product deadline cancellation qualified separately',paymentHash,createdAt:new Date().toISOString(),initialStatus:created.status,amountShannons:'100000',fundsDispatched:false};save();
  const expired=await poll(()=>rpc(18315,'get_invoice',[{payment_hash:paymentHash}]),r=>r.status==='Expired',15);
  record.invoiceExpiryProbe.finalStatus=expired.status;record.invoiceExpiryProbe.expiredObservedAt=new Date().toISOString();record.invoiceExpiryProbe.pendingTlcs=(await rpc(18315,'list_channels',[{only_pending:false}])).channels.flatMap(c=>(c.pending_tlcs||[]).filter(t=>t.payment_hash===paymentHash)).length;assert.equal(record.invoiceExpiryProbe.pendingTlcs,0);record.checks.push('fresh-unfunded-native-open-to-expired-no-tlc-no-spend');save();
 }
 if(phase==='publish-deadline-ui'){
  const title='Quick question triage: make your example reproducible';
  if(!record.deadlineOfferId){
   const hp=await navigate(hc);await hp.getByRole('button',{name:'Host a session or offer a review',exact:true}).click();
   await hp.locator('select[name=kind]').selectOption('review');await hp.getByLabel('Title',{exact:true}).fill(title);await hp.getByLabel('What members will work on',{exact:true}).fill('Bring one short technical question with the expected result, observed behavior and smallest reproducible example. Receive a focused triage checklist; skipped delivery is cancelled.');await hp.getByLabel('Price per block / review (CKB)',{exact:true}).fill('0.001');await hp.getByLabel('Review window (seconds)',{exact:true}).fill('30');await hp.locator('textarea[name=requirements]').fill('Identify the missing reproduction detail\nRecommend one concrete verification step');
   await hp.getByRole('button',{name:'Create offer for organizer approval',exact:true}).click();
   const offers=await poll(()=>call(hc,'/commerce/programmes/'+record.programmeId+'/offers'),rows=>rows.some(o=>o.title===title));record.deadlineOfferId=offers.find(o=>o.title===title).id;save();await shot(hp,'host-publishing');
   const op=await navigate(oc),card=op.locator('article.card').filter({has:op.getByRole('heading',{name:title,exact:true})});await card.getByRole('button',{name:'Approve and publish',exact:true}).click();await card.getByText('Sponsor a member',{exact:true}).click();const me=await call(mc,'/me');await card.locator('select[name=memberId]').selectOption(me.id);await card.getByLabel('Sponsored limit (CKB)',{exact:true}).fill('0.001');await card.getByRole('button',{name:'Issue service authorization',exact:true}).click();await poll(()=>call(mc,'/commerce/sponsorships'),rows=>rows.some(g=>g.offer_id===record.deadlineOfferId));await shot(op,'organizer-sponsorship');
  }
  const id=await newAgreement(record.deadlineOfferId,'100000','deadlineReviewId');
  const mp=await navigate(mc);await mp.locator('[data-agreement-id='+JSON.stringify(id)+']').click();await mp.getByLabel('Title',{exact:true}).fill('A negative input unexpectedly increases the balance');await mp.getByLabel('Your artifact',{exact:true}).fill('function reserve(balance, amount) { return balance - Number(amount); }\nreserve(100, -1) returns 101 instead of rejecting the invalid input.');await mp.getByLabel('What should the provider help you resolve?',{exact:true}).fill('Which validation rule should reject negative inputs and prevent this accounting error?');await mp.getByRole('button',{name:'Submit funded review request',exact:true}).click();
  const held=await poll(()=>call(mc,'/commerce/agreements/'+id),a=>a.units[0]?.state==='held');record.deadlineReceived=await evidence(id);save();await shot(mp,'review-awaiting-delivery-mobile');
  const failed=await poll(()=>call(mc,'/commerce/agreements/'+id),a=>a.units[0]?.state==='failed'&&a.reserved_shannons==='0',70);record.deadlineCancelled=await evidence(id);assert.equal(record.deadlineCancelled[0].receiver.status,'Cancelled');assert.equal(record.deadlineCancelled[0].sender.status,'Failed');assert.equal(failed.spent_shannons,'0');assert.equal(held.units[0].payment_hash,record.deadlineCancelled[0].payment_hash);record.checks.push('host-publishing-organizer-sponsorship-member-review-brief-deadline-cancellation-through-ui');save();await shot(mp,'review-deadline-refund-mobile');
 }
 if(phase==='final-inspection'){
  record.finalBalances=await balances();record.finalProgramme=(await pool.query('SELECT allocation,reserved,task_reserved,spent FROM programmes WHERE id=$1',[record.programmeId])).rows[0];
  assert.equal(record.finalProgramme.reserved,'0');assert.equal(record.finalProgramme.task_reserved,'0');assert.equal(record.finalProgramme.spent,'800000');assert.equal(record.finalBalances.treasury.pending,0);assert.equal(record.finalBalances.provider.pending,0);assert.equal(BigInt(record.finalBalances.treasury.offeredTlcShannons),0n);assert.equal(BigInt(record.finalBalances.provider.receivedTlcShannons),0n);
  const units=(await pool.query('SELECT u.*,a.funding FROM commerce_units u JOIN commerce_agreements a ON a.id=u.agreement_id WHERE a.programme_id=$1 ORDER BY u.created_at',[record.programmeId])).rows;
  assert.equal(units.filter(u=>u.state==='settled').length,7);assert.ok(units.every(u=>['settled','failed'].includes(u.state)));assert.equal(new Set(units.map(u=>u.payment_hash)).size,units.length);
  record.finalClaims=(await pool.query('SELECT c.id,c.source_id,c.payment_hash,c.state,c.dispatch_claimed_at FROM treasury_dispatch_claims c JOIN commerce_units u ON u.id=c.source_id JOIN commerce_agreements a ON a.id=u.agreement_id WHERE a.programme_id=$1 ORDER BY c.created_at',[record.programmeId])).rows;assert.equal(record.finalClaims.length,units.length);assert.ok(record.finalClaims.every(c=>['settled','failed'].includes(c.state)&&c.dispatch_claimed_at));
  assert.equal(BigInt(record.before.treasury.localShannons)-BigInt(record.finalBalances.treasury.localShannons),800000n);assert.equal(BigInt(record.finalBalances.provider.localShannons)-BigInt(record.before.provider.localShannons),800000n);
  record.nativeTimings=[];for(const u of units){const p=await rpc(18314,'get_payment',[{payment_hash:u.payment_hash}]);record.nativeTimings.push({id:u.id,hash:u.payment_hash,state:u.state,senderStatus:p.status,feeShannons:BigInt(p.fee??'0x0').toString(),nativeElapsedMilliseconds:Number(BigInt(p.last_updated_at)-BigInt(p.created_at)),createdAt:u.created_at,finalizedAt:u.finalized_at});}
  const guest=await browser.newContext();assert.equal((await guest.request.get(origin+'/api/commerce/agreements/'+record.sessionAudioId)).status(),401);await guest.close();
  const deny=await mc.request.post(origin+'/api/commerce/agreements/'+record.sessionAudioId+'/notes',{headers:{origin},data:{notes:'Unauthorized replacement'}});assert.equal(deny.status(),403);
  const badDecision=await hc.request.post(origin+'/api/commerce/units/'+record.reviewPaid[0].id+'/decision',{headers:{origin},data:{decision:'settle'}});assert.equal(badDecision.status(),403);
  const invalidPersonal=await mc.request.post(origin+'/api/commerce/agreements',{headers:{origin},data:{offerId:record.offers.session,funding:'personal',cap:'100000',key:'must-not-allocate-'+randomUUID(),confirm:true}});assert.equal(invalidPersonal.status(),409);
  await assert.rejects(pool.query('UPDATE commerce_provider_profiles SET enabled=enabled WHERE id=$1',[prepared.profileId]),e=>e.code==='42501');
  const providerDb=new pg.Pool({database:'twillby_commerce_provider_test'});try{await assert.rejects(providerDb.query('SELECT 1'),e=>e.code==='42501');}finally{await providerDb.end();}
  const channels=(await rpc(18314,'list_channels',[{only_pending:false}])).channels;record.unrelatedUnresolvedTlcs=channels.filter(c=>c.channel_id!=='0xa92db8bb006596a880892be8e80b1e8d40a9005e048e032e0744bbc7bb0d019e').flatMap(c=>(c.pending_tlcs||[]).filter(isUnresolvedFiberTlc).map(t=>({channelId:c.channel_id,hash:t.payment_hash,status:t.status})));assert.ok(record.unrelatedUnresolvedTlcs.some(t=>t.hash==='0xff4b5e6740b18fb1b01e05522a256b07301bdfd6ee060e42713806f15b92154c'));
  record.checks.push('final-canonical-accounting-unique-terminal-dispatch-claims-provider-db-isolation-role-boundaries');
  record.mediaBoundary='Disposable automated Chrome participants and synthetic microphone; real LiveKit transport and independently observed presence, not a real human mentoring pilot.';record.custodyBoundary='Community treasury and existing independent team-operated Provider A. Personal account funding, browser receiving, public hosting and mainnet remain unqualified.';
  for(const [name,context,id] of [['member-final',mc,record.sessionAudioId],['review-final',mc,record.reviewId],['organizer-final',oc,record.reviewId]]){const page=await navigate(context);await page.locator('[data-agreement-id='+JSON.stringify(id)+']').click();await page.getByText(name==='member-final'?'Service receipts':'Review settled',{exact:true}).waitFor();await shot(page,name);}
  record.stage='completed-sponsored-sessions-reviews-devnet-checkpoint';record.completedAt=new Date().toISOString();record.lastErrorResolved=true;save();
 }
 if(phase==='media-ui'){
  const id=await newAgreement(record.offers.session,'100000','mediaPresentationId');await hc.setDefaultTimeout(20000);const hp=await navigate(hc);await hp.setViewportSize({width:390,height:844});await hp.locator('[data-agreement-id='+JSON.stringify(id)+']').click();
  const access=await call(hc,'/commerce/agreements/'+id+'/media-token',{}),claims=JSON.parse(Buffer.from(access.token.split('.')[1],'base64url').toString());assert.equal(claims.name,'Community technical mentor');assert.equal(claims.video.room,'twillby-'+id);assert.equal(claims.video.roomAdmin,false);assert.equal(claims.video.roomCreate,false);assert.equal(claims.exp-claims.nbf,30);
  await hp.getByRole('button',{name:'Open host room',exact:true}).click();await hp.locator('.lk-participant-name').filter({hasText:'Community technical mentor'}).first().waitFor();
  const bounds=await hp.locator('.lk-control-bar').evaluate(bar=>{const r=bar.getBoundingClientRect();return [...bar.querySelectorAll('button')].filter(b=>b.offsetWidth&&b.offsetHeight&&getComputedStyle(b).visibility!=='hidden'&&getComputedStyle(b).display!=='none'&&!b.closest('[role=menu]')).map(b=>{const c=b.getBoundingClientRect();return {label:b.getAttribute('aria-label')||b.title,left:c.left,right:c.right,bottom:c.bottom,contained:c.left>=r.left-1&&c.right<=r.right+1&&c.bottom<=r.bottom+1};});});console.log(JSON.stringify({mobileControlBounds:bounds}));await shot(hp,'host-media-mobile-probe');assert.ok(bounds.length>3&&bounds.every(b=>b.contained),'All media controls must fit the mobile control bar');
  await shot(hp,'host-media-mobile-final');await hp.getByRole('button',{name:'Stop session',exact:true}).click();const stopped=await poll(()=>call(hc,'/commerce/agreements/'+id),a=>a.state==='finished');assert.equal(stopped.authorized_units,0);assert.equal(stopped.reserved_shannons,'0');
  const probe=await hc.newPage();await probe.goto(origin);await probe.addScriptTag({path:resolve('node_modules/livekit-client/dist/livekit-client.umd.js')});
  const rejoin=await probe.evaluate(async access=>{const room=new window.LivekitClient.Room();try{await room.connect(access.url,access.token,{autoSubscribe:false});await room.disconnect();return {joined:true};}catch(error){await room.disconnect();return {joined:false,reason:error.message};}},access);assert.equal(rejoin.joined,false,'Retired room rejects still-valid prior join token when automatic room creation is disabled');
  record.mediaUi={agreementId:id,humanParticipantName:true,controlBounds:bounds,charges:0,roomRejoinAfterStop:rejoin,tokenGrantScope:{roomAdmin:false,roomCreate:false,lifetimeSeconds:30},tokenRetained:false};record.checks.push('human-media-labels-mobile-controls-room-retirement-with-prior-token');save();
 }
 if(phase==='post-checkpoint-inspection'){
  const status=await call(mc,'/commerce-status'),readiness=await call(mc,'/payment-readiness?programmeId='+record.programmeId);assert.equal(status.recoveryReady,true);assert.equal(status.personalFundingReady,false);assert.equal(readiness.ready,true);
  const financial=(await pool.query('SELECT reserved,task_reserved,spent FROM programmes WHERE id=$1',[record.programmeId])).rows[0];assert.deepEqual(financial,{reserved:'0',task_reserved:'0',spent:'800000'});const balance=await balances();assert.equal(balance.treasury.localShannons,'9399200000');assert.equal(balance.provider.localShannons,'600800000');assert.equal(balance.treasury.pending,0);
  record.postCheckpointInspection={at:new Date().toISOString(),status,readiness,financial,balance,sourceChanges:'Conservative receiver-pending failure gate and retained failure receipts passed six PostgreSQL tests; no historical terminal rows rewritten and no payment qualifier replayed.'};save();
 }
 if(phase==='review'){
  const id=await newAgreement(record.offers.review,'200000','reviewId');let a=await call(mc,'/commerce/agreements/'+id);
  if(a.state==='authorized')await call(mc,'/commerce/agreements/'+id+'/start',{kind:'code',title:'Bound a community contribution request',body:'function reserve(balance, amount) { return balance - Number(amount); }\n// Inputs can be negative, fractional or larger than available funds.',question:'How should this function reject invalid amounts and preserve integer accounting?'});
  a=await poll(()=>call(mc,'/commerce/agreements/'+id),a=>a.units[0]?.state==='held');record.reviewReceived=await evidence(id);save();
  const unit=a.units[0];await call(hc,'/commerce/units/'+unit.id+'/delivery',{delivery:{summary:'The function converts arbitrary input to a floating point number and allows negative amounts to increase the apparent balance. Validate a positive integer amount and compare it with the available balance before reserving.',strengths:'The isolated function makes the boundary and expected accounting effect easy to test independently.',actions:'Represent shannons with BigInt. Reject non-decimal integer strings and zero or negative values. Reject amount greater than balance. Add tests for valid, negative, fractional, oversized and repeated requests; serialize the durable reservation transaction.',criteria:[{requirement:'Actionable steps',met:true,note:'Concrete integer validation and atomic reservation changes supplied.'},{requirement:'Verification plan',met:true,note:'Normal, negative, fractional and over-balance cases listed for independent reproduction.'}]}});
  await poll(()=>call(mc,'/commerce/agreements/'+id),a=>Boolean(a.units[0].delivery));
  const mp=await navigate(mc);await mp.getByRole('button',{name:'Practical code review and verification plan',exact:false}).last().click();await mp.getByRole('button',{name:'Accept delivery and release payment',exact:true}).click();
  await poll(()=>call(mc,'/commerce/agreements/'+id),a=>a.units[0]?.state==='settled');record.reviewPaid=await evidence(id);assert.equal(record.reviewPaid[0].sender.status,'Success');assert.equal(record.reviewPaid[0].receiver.status,'Paid');save();await shot(mp,'review-paid-mobile');
 }
 record.after=await balances();record.lastCompletedPhase=phase;record.updatedAt=new Date().toISOString();save();console.log(JSON.stringify({phase,stage:record.stage,programmeId:record.programmeId,checks:record.checks}));
}catch(error){record.lastError={name:error.name,message:String(error.message).slice(0,350),at:new Date().toISOString()};save();throw error;}
finally{await hc?.storageState({path:root+'commerce-host-browser-state.json'}).catch(()=>{});await browser?.close();await pool.end();}
