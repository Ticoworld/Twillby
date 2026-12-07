// Fresh 005A product workflows; private credentials/state are never written to evidence.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync,openSync,closeSync} from 'node:fs';
import {randomBytes,createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {isUnresolvedFiberTlc} from '../build/fiber-tlc-state.js';
if(!process.argv.includes('--qualify-fresh-005a-devnet'))throw Error('Explicit devnet qualification required');
const origin='http://127.0.0.1:18884',privateRoot='../../.runtime/local/twillby-test-20261206/',statePath=privateRoot+'005a-qualification-r1.private.json',recordPath='../../.runtime/transactions/TW-WO-005A-journey-r1.json';
const state=existsSync(statePath)?JSON.parse(readFileSync(statePath,'utf8')):{users:{}};
const record=existsSync(recordPath)?JSON.parse(readFileSync(recordPath,'utf8')):{network:'isolated-devnet',sourceCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),startedAt:new Date().toISOString(),checks:[],payments:[]};
const save=()=>{writeFileSync(statePath,JSON.stringify(state,null,2)+'\n');writeFileSync(recordPath,JSON.stringify(record,null,2)+'\n');};save();
const nativeRoot='//wsl.localhost/Ubuntu/home/timot/twillby-work/tw-wo004-authority/secrets/',observer=readFileSync(nativeRoot+'observer.biscuit','utf8').trim(),invoiceToken=readFileSync(nativeRoot+'invoice-manager.biscuit','utf8').trim();
async function rpc(port,method,params=[],invoice=false){const r=await fetch('http://127.0.0.1:'+port,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+(invoice?invoiceToken:observer)},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(15000)});const b=await r.json();assert.equal(b.error,undefined,'Native '+method+' rejected');return b.result;}
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const contexts={};
async function call(context,path,body,expected){const r=await context.request.fetch(origin+'/api'+path,{method:body===undefined?'GET':'POST',headers:{origin,...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{data:body})});const b=await r.json();if(expected){assert.equal(r.status(),expected,'Product '+path);return b;}assert.ok(r.ok(),'Product '+path+' returned '+r.status()+': '+JSON.stringify(b));return b;}
async function user(name){
 if(name==='provider-a'){const context=await browser.newContext({storageState:privateRoot+'commerce-host-browser-state.json'});contexts[name]=context;const me=await call(context,'/me');record.retainedProviderA={id:me.id,reason:'Native destination retains its already verified owner; fresh duplicate account claim rejected'};state.users[name]??={};state.users[name].id=me.id;save();return context;}
 if(!state.users[name]){state.users[name]={email:name+'-005a-20261207-r1@test.invalid',password:randomBytes(24).toString('base64url')};save();}
 const u=state.users[name],sessionPath=privateRoot+'005a-'+name+'-browser.private.json',context=await browser.newContext(existsSync(sessionPath)?{storageState:sessionPath}:{});contexts[name]=context;
 if(existsSync(sessionPath)){const current=await context.request.get(origin+'/api/me');if(current.ok()){u.id=(await current.json()).id;save();return context;}}
 const signed=await context.request.post(origin+'/api/auth/sign-in/email',{headers:{origin},data:{email:u.email,password:u.password}});
 if(!signed.ok()&&signed.status()!==401&&signed.status()!==400)throw Error('Sign-in unavailable for '+name+': '+signed.status());
 if(!signed.ok())await call(context,'/auth/sign-up/email',{name:name.replaceAll('-',' '),email:u.email,password:u.password});
 const me=await call(context,'/me');u.id=me.id;await context.storageState({path:sessionPath});save();return context;
}
async function poll(fn,done,seconds=60){const end=Date.now()+seconds*1000;while(Date.now()<end){const r=await fn();if(done(r))return r;await new Promise(r=>setTimeout(r,500));}throw Error('Original operation unresolved; preserve its ID and inspect, never replay');}
async function channel(port,peer){const c=(await rpc(port,'list_channels',[{only_pending:false}])).channels.find(c=>c.pubkey===peer);assert.equal(c?.state.state_name,'ChannelReady');return {channelId:c.channel_id,channelOutpoint:c.channel_outpoint,local:BigInt(c.local_balance).toString(),remote:BigInt(c.remote_balance).toString(),offered:BigInt(c.offered_tlc_balance).toString(),received:BigInt(c.received_tlc_balance).toString(),unresolved:(c.pending_tlcs??[]).filter(isUnresolvedFiberTlc).length};}
const providerKeys=['02bcbd0e0d811d13363af1e5998f56e74e6aab8a7aa44005e1ce7d696a4d3f10f6','021ecc0d2931f381c57229a9004c3654fb0549f203ef62bd1e088b17c45607bc61'],treasuryKeys=['02a64b8993f33b2ebd37a4de1c9441f491291a4e779da8e519bcfb7c1f3f56c9c0','03032b99943822e721a651c5a5b9621043017daa9dc3ec81d83215fd2e25121187'];
try{
 for(const name of ['organizer-one','organizer-two','provider-a','provider-b','member'])await user(name);
 const member=contexts.member;
 for(let i=0;i<2;i++){
  const n=i===0?'one':'two',organizer=contexts['organizer-'+n],provider=contexts[i===0?'provider-a':'provider-b'];record.communities??=[];let c=record.communities[i];
  if(!c){c=await call(organizer,'/communities',{name:'005A '+n+' independent community'});record.communities[i]=c;save();}
  if(!c.enrollment){const code=readFileSync(privateRoot+(i===0?'generalizedOrganizerOneEnrollment.txt':'generalizedOrganizerTwoEnrollment.txt'),'utf8').trim();c.enrollment=await call(organizer,'/communities/'+c.id+'/treasury-enrollments',{routeId:'organizer-'+n,code});save();}
  if(!c.programme){c.programme=await call(organizer,'/communities/'+c.id+'/programmes',{treasuryId:c.enrollment.treasury_id,name:'Practical learning '+n,allocation:'100000000'});save();await call(organizer,'/programmes/'+c.programme.id+'/publish',{});}
  c.joined??=[];for(const [name,context]of [['member',member],[i===0?'provider-a':'provider-b',provider]])if(!c.joined.includes(name+':'+state.users[name].id)){const invitation=await call(organizer,'/programmes/'+c.programme.id+'/invitations',{});await call(context,'/invitations/'+invitation.token+'/join',{});c.joined.push(name+':'+state.users[name].id);save();}
  record.providers??=[];let p=record.providers[i];if(!p){p={};record.providers[i]=p;save();}
  if(!p.account&&i===0){const accounts=await call(provider,'/commerce/provider-accounts');p.account=accounts.find(a=>a.fiber_public_key===providerKeys[i]);assert.ok(p.account);save();}
  if(!p.account){const challenge=await call(provider,'/member/account/challenges',{publicKey:providerKeys[i]});const proof=await rpc(i===0?18315:18415,'new_invoice',[{amount:'0x1',currency:'Fibd',description:challenge.description,expiry:'0x258',hash_algorithm:'sha256',allow_mpp:false}],true);p.account=await call(provider,'/member/account/connect',{challengeId:challenge.id,invoice:proof.invoice_address});save();}
  if(!p.profile){p.profile=await call(provider,'/commerce/provider-enrollments',{transportId:i===0?'provider-a':'provider-b',accountId:p.account.id,name:i===0?'Practical debugging resources':'Learning evidence workshop'});save();}
  if(!p.resource){p.resource=await call(provider,'/commerce/resources',{profileId:p.profile.id,title:i===0?'A reproducible debugging field guide':'An evidence-based learning project checklist',markdown:i===0?'# Reproducible debugging field guide\n\n1. Record the exact input, runtime version and observed output.\n2. Reduce the failure to a minimal example with one dependency boundary.\n3. Write a failing behavior test before changing the implementation.\n4. Change one cause, rerun the reproduction and the negative-input case.\n5. Share the fix with its remaining limitations and verification commands.':'# Evidence-based learning project checklist\n\nChoose one useful skill and a small artifact someone else can inspect. State the intended user and the task it helps complete. Record an initial attempt before studying solutions. Practice a narrow improvement, ask a peer to try the artifact, and record where they get stuck. Revise once from observed behavior. Publish the artifact, reproduction steps, lessons learned and an honest list of unresolved weaknesses.'});save();}
  if(!p.offer){p.rate=i===0?'110000':'170000';p.offer=await call(provider,'/commerce/offers',{programmeId:c.programme.id,profileId:p.profile.id,hostAccountId:p.account.id,kind:'resource',resourceId:p.resource.id,title:p.resource.title,brief:'A practical, reusable digital field guide with concrete steps and independent provider delivery after payment.',rate:p.rate,unitSeconds:30,maxUnits:1,reviewSeconds:90,authority:'requester',requirements:[]});save();await call(organizer,'/commerce/offers/'+p.offer.id+'/publish',{});}
  if(!p.sponsorship){p.sponsorship=await call(organizer,'/commerce/offers/'+p.offer.id+'/sponsorships',{memberId:state.users.member.id,limit:'100000000',expiresAt:new Date(Date.now()+86400000).toISOString()});save();}
 }
 if(!record.setup){record.memberWithoutAccount=await call(member,'/commerce/owner-connections');assert.equal(record.memberWithoutAccount.length,0);record.setup=true;record.checks.push('two-fresh-organizers-enroll-distinct-physical-treasuries-and-create-programmes-through-product','retained-provider-a-and-fresh-provider-b-enroll-and-publish-own-resources-with-distinct-prices','same-new-member-joins-both-communities-without-personal-account');save();}
 if(process.env.TWILLBY_005A_PHASE==='setup')process.exitCode=0;
 else{
  for(let i=0;i<2;i++){
   const c=record.communities[i],p=record.providers[i];record.sponsored??=[];let journey=record.sponsored[i];
   if(!journey){journey={key:randomUUID(),beforeSender:await channel(i===0?18314:18316,providerKeys[i]),beforeReceiver:await channel(i===0?18315:18415,treasuryKeys[i]),beforeBudget:await call(member,'/commerce/programmes/'+c.programme.id+'/budget')};record.sponsored[i]=journey;save();}
   if(!journey.agreement){const request={offerId:p.offer.id,funding:'sponsored',cap:p.rate,key:journey.key,confirm:true};const pair=await Promise.all([call(member,'/commerce/agreements',request),call(member,'/commerce/agreements',request)]);assert.equal(pair[0].id,pair[1].id);journey.agreement=pair[0].id;save();}
   if(!journey.completed){await call(member,'/commerce/agreements/'+journey.agreement+'/start',{});const a=await poll(()=>call(member,'/commerce/agreements/'+journey.agreement),a=>a.state==='finished');assert.equal(a.units.length,1);assert.equal(a.units[0].state,'settled');assert.equal(a.units[0].amount_shannons,p.rate);assert.equal(a.units[0].actual_fee_shannons,'0');assert.equal(a.units[0].delivery.resourceId,p.resource.id);assert.equal(a.units[0].provider_receipt.state,'Paid');journey.afterSender=await channel(i===0?18314:18316,providerKeys[i]);journey.afterReceiver=await channel(i===0?18315:18415,treasuryKeys[i]);journey.afterBudget=await call(member,'/commerce/programmes/'+c.programme.id+'/budget');assert.equal(BigInt(journey.beforeSender.local)-BigInt(journey.afterSender.local),BigInt(p.rate));assert.equal(BigInt(journey.afterReceiver.local)-BigInt(journey.beforeReceiver.local),BigInt(p.rate));assert.equal(journey.afterBudget.reserved,'0');journey.unit=a.units[0];journey.senderStatus=await rpc(i===0?18314:18316,'get_payment',[{payment_hash:a.units[0].payment_hash}]);journey.receiverStatus=await rpc(i===0?18315:18415,'get_invoice',[{payment_hash:a.units[0].payment_hash}]);assert.equal(journey.senderStatus.status,'Success');assert.equal(journey.receiverStatus.status,'Paid');journey.completed=true;save();}
  }
  record.checks.push('two-real-sponsored-resource-settlements-from-distinct-enrolled-treasuries-to-distinct-provider-nodes','idempotent-concurrent-agreement-authorization-returns-one-agreement','new-member-consumes-without-personal-payment-channel');save();
 }

 if(process.env.TWILLBY_005A_PHASE==='personal'){
  const context=await browser.newContext({storageState:privateRoot+'economy-r1-member-browser-state.json',viewport:{width:390,height:844}}),me=await call(context,'/me');
  record.personal??={memberId:me.id,key:randomUUID()};const personal=record.personal;assert.equal(personal.memberId,me.id);
  personal.joined??=[];
  for(let i=0;i<2;i++)if(!personal.joined.includes(i)){const c=record.communities[i],invite=await call(contexts[i===0?'organizer-one':'organizer-two'],'/programmes/'+c.programme.id+'/invitations',{});await call(context,'/invitations/'+invite.token+'/join',{});personal.joined.push(i);save();}
  const connections=await call(context,'/commerce/owner-connections');assert.equal(connections.length,1);personal.accountId??=connections[0].account_id;assert.equal(personal.accountId,connections[0].account_id);save();
  const c=record.communities[0],p=record.providers[0],ownerKey='03102a92c2376eff7e9c9bfef6ce25c2a62b1f673604d6caf4b2ad07af2d2940bc';
  if(!personal.before){personal.before={sender:await channel(18418,providerKeys[0]),receiver:await channel(18315,ownerKey),budgets:await Promise.all(record.communities.map(c=>call(context,'/commerce/programmes/'+c.programme.id+'/budget')))};save();}
  if(!personal.agreement){const a=await call(context,'/commerce/agreements',{offerId:p.offer.id,funding:'personal',cap:p.rate,key:personal.key,confirm:true});personal.agreement=a.id;save();}
  if(!personal.completed){
   const page=await context.newPage();await page.goto(origin);await page.evaluate(({programme,id})=>sessionStorage.setItem('twillby:commerce:'+programme,id),{programme:c.programme.id,id:personal.agreement});
   await page.getByRole('button',{name:new RegExp(c.name)}).click();await page.getByRole('button',{name:new RegExp(c.programme.name)}).click();await page.getByRole('button',{name:'Sessions & reviews',exact:true}).click();
   const pending=context.waitForEvent('page');await page.getByRole('button',{name:'Confirm purchase and receive resource',exact:true}).click();const wallet=await pending;
   await wallet.waitForFunction(()=>!document.getElementById('approve').disabled);const terms=await wallet.locator('#terms').innerText();assert.ok(terms.includes(personal.agreement));assert.ok(terms.includes(providerKeys[0]));assert.match(terms,/0.00110000 CKB/);assert.equal(new URL(wallet.url()).origin,'http://127.0.0.1:18419');
   assert.equal(await page.evaluate(()=>Object.keys(sessionStorage).some(k=>k.startsWith('twillby:owner-permission:'))),false);
   await wallet.fill('#permission',readFileSync(privateRoot+'ownerAuthorityMaster.txt','utf8').trim());await wallet.click('#approve');
   const a=await poll(()=>call(context,'/commerce/agreements/'+personal.agreement),a=>a.state==='finished');assert.equal(a.units.length,1);assert.equal(a.units[0].state,'settled');assert.equal(a.units[0].actual_fee_shannons,'0');
   personal.after={sender:await channel(18418,providerKeys[0]),receiver:await channel(18315,ownerKey),budgets:await Promise.all(record.communities.map(c=>call(context,'/commerce/programmes/'+c.programme.id+'/budget')))};
   for(let i=0;i<2;i++)for(const field of ['spent','reserved','task_reserved'])assert.equal(personal.before.budgets[i][field],personal.after.budgets[i][field]);
   assert.equal(BigInt(personal.before.sender.local)-BigInt(personal.after.sender.local),BigInt(p.rate));assert.equal(BigInt(personal.after.receiver.local)-BigInt(personal.before.receiver.local),BigInt(p.rate));
   personal.unit=a.units[0];personal.senderStatus=await rpc(18418,'get_payment',[{payment_hash:a.units[0].payment_hash}]);personal.receiverStatus=await rpc(18315,'get_invoice',[{payment_hash:a.units[0].payment_hash}]);assert.equal(personal.senderStatus.status,'Success');assert.equal(personal.receiverStatus.status,'Paid');personal.completed=true;record.checks.push('retained-member-native-account-approves-exact-terms-in-independent-owner-origin','personal-purchase-settles-with-both-community-budgets-unchanged','same-member-account-continues-across-both-new-communities');save();
  }
 }

 if(process.env.TWILLBY_005A_PHASE==='negative'&&!record.negativeCompleted){
  const c=record.communities[0],p=record.providers[0],organizer=contexts['organizer-one'];record.negative??={};const n=record.negative;
  if(!n.concurrency){
   const responses=await Promise.allSettled([0,1].map(()=>call(member,'/commerce/agreements',{offerId:p.offer.id,funding:'sponsored',cap:'60000000',key:randomUUID(),confirm:true})));
   const allowed=responses.filter(r=>r.status==='fulfilled');assert.equal(allowed.length,1);assert.equal(responses.filter(r=>r.status==='rejected').length,1);
   n.concurrency={acceptedAgreement:allowed[0].value.id,accepted:1,rejected:1};save();await call(member,'/commerce/agreements/'+allowed[0].value.id+'/stop',{});assert.equal((await call(member,'/commerce/agreements/'+allowed[0].value.id)).units.length,0);
  }
  if(!n.revoked){
   n.revocationAgreement??=(await call(member,'/commerce/agreements',{offerId:p.offer.id,funding:'sponsored',cap:p.rate,key:randomUUID(),confirm:true})).id;save();
   await call(organizer,'/commerce/sponsorships/'+p.sponsorship.id+'/revoke',{});
   await call(member,'/commerce/agreements/'+n.revocationAgreement+'/start',{},409);
   await call(member,'/commerce/agreements',{offerId:p.offer.id,funding:'sponsored',cap:p.rate,key:randomUUID(),confirm:true},409);
   const a=await poll(()=>call(member,'/commerce/agreements/'+n.revocationAgreement),a=>a.state==='finished');assert.equal(a.units.length,0);n.revoked=true;save();
  }
  if(!n.expired){
   const grant=await call(organizer,'/commerce/offers/'+p.offer.id+'/sponsorships',{memberId:state.users.member.id,limit:p.rate,expiresAt:new Date(Date.now()+5000).toISOString()});
   const a=await call(member,'/commerce/agreements',{offerId:p.offer.id,funding:'sponsored',cap:p.rate,key:randomUUID(),confirm:true});n.expiryAgreement=a.id;n.expiryGrant=grant.id;save();
   await new Promise(r=>setTimeout(r,5500));await call(member,'/commerce/agreements/'+a.id+'/start',{},409);
   const stopped=await poll(()=>call(member,'/commerce/agreements/'+a.id),a=>a.state==='finished');assert.equal(stopped.units.length,0);n.expired=true;save();
  }
  await call(contexts['provider-a'],'/commerce/offers',{programmeId:c.programme.id,profileId:record.providers[1].profile.id,hostAccountId:p.account.id,kind:'review',title:'Rejected destination substitution',brief:'This request must not substitute another provider destination.',rate:p.rate,unitSeconds:30,maxUnits:1,reviewSeconds:90,authority:'requester',requirements:[]},409);
  const budget=await call(member,'/commerce/programmes/'+c.programme.id+'/budget');assert.equal(budget.reserved,'0');assert.equal(budget.spent,p.rate);n.finalBudget=budget;record.negativeCompleted=true;record.checks.push('concurrent-distinct-requests-cannot-overspend-programme-or-sponsorship','revocation-rejects-active-agreement-start-and-new-authorization-with-zero-new-units','expired-active-sponsorship-rejects-start-with-zero-new-units','provider-account-and-destination-substitution-rejected');save();
 }
 console.log(JSON.stringify({network:record.network,setup:record.setup,sponsored:record.sponsored?.map(j=>({completed:j.completed,hash:j.unit?.payment_hash})),checks:record.checks}));
}catch(error){record.lastFailure={at:new Date().toISOString(),name:error.name,message:error.message};save();throw error;}finally{await browser.close();}
