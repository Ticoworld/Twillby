import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import express from 'express';
import {commerceFixture} from './commerce-fixture.mjs';
import {activationAccess,activationInvitePreview,addCustomerAllowanceOffer,adjustCustomerAllowance,createSponsorIntegration,issueActivationInvite,redeemActivationInvite,revokeActivationInvite,revokeCustomerAllowance,revokeSponsorIntegration,rotateSponsorIntegration,recordSponsorMilestone,sponsorHandoff} from '../build/customer-activation.js';
import {activationMetrics,createBlocker,defineMilestone,linkActivationAgreement,programmeBlockers,recordActivationOutcome} from '../build/activation-outcomes.js';
import {authorizeCommerce,commitCommerceUnit,consentCommerce,decideReview,expireCommerceSponsorship,getCommerceAgreement,revokeCommerceSponsorship,stopCommerce} from '../build/commerce-engine.js';
import {startCommerceWorker,tickCommerce} from '../build/commerce-worker.js';
import {commerceRoutes} from '../build/commerce-routes.js';
import {NativeFiberTreasury} from '../build/native-treasury.js';
import {issueSponsoredSession} from '../build/customer-activation.js';
import {exchangeSponsoredCode,getSponsoredAccess,sponsoredCustomerReceipt} from '../build/sponsored-session-store.js';
import {verifyRepair,repairEvidence} from '../../../examples/sponsor-relay/repair.mjs';

process.env.TWILLBY_HANDOFF_SIGNING_KEY ??= randomUUID();
const skip=process.env.TWILLBY_TEST_DATABASE!=='1'||!['twillby_activation_test','twillby_wo009_activation_test'].includes(process.env.PGDATABASE);
const time=ms=>new Date(Date.now()+ms).toISOString();
const terms=(offers,spendingLimit='330')=>({spendingLimit,expiresAt:time(60000),allowanceExpiresAt:time(120000),offers});
const issue=(f,input)=>issueActivationInvite(f.pool,f.organizer,f.programme,input);
const define=f=>defineMilestone(f.pool,f.organizer,f.programme,'Verify a successful first API request in the test environment.');
const authorize=async(f,offerId,cap='105',extra={})=>authorizeCommerce(f.pool,f.member,
 {verificationReviewEnabled:true,offerId,cap,maxFee:'5',key:randomUUID(),funding:'sponsored',...extra},await f.treasury.capacity(),f.queue);
const tick=(f,id)=>tickCommerce(f.pool,id,{verifierKey:f.verifierKey,treasury:f.treasury,provider:()=>f.provider},f.queue);
const allowance=async f=>(await activationAccess(f.pool,f.member,f.programme)).allowances[0];
const addOffer=async(f,kind)=>{
 const id=randomUUID();
 await f.pool.query(`INSERT INTO commerce_offers(id,programme_id,profile_id,host_id,host_account_id,kind,title,brief,
  rate_shannons,unit_seconds,max_units,review_seconds,outcome_authority,requirements,state)
  VALUES($1,$2,$3,$4,$5,$6,'Activation assistance','Investigate and document the technical issue.',
  100,5,1,90,'requester','["Actionable steps","Verification plan"]','published')`,
  [id,f.programme,f.profile,f.host,f.account,kind]);
 return id;
};
// Native mode is restricted to the isolated WO-014A loopback nodes and disposable ledger.
const qualifyNative=process.env.TWILLBY_WO014A_NATIVE==='1';
const fixtureRpc=port=>async(method,params)=>{
 const response=await fetch('http://127.0.0.1:'+port,{method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(10000)});
 const result=await response.json();
 assert.ok(response.ok&&!result.error,result.error?.message??method);
 return result.result;
};
async function nativeReviewRoute(){
 assert.equal(process.env.PGPORT,'55449');
 const payerRpc=fixtureRpc(19443),providerRpc=fixtureRpc(19444);
 const genesis=await fixtureRpc(19441)('get_block_hash',['0x0']);
 assert.equal(genesis,'0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19');
 const {channels}=await payerRpc('list_channels',[{only_pending:false}]);
 assert.equal(channels.length,1);
 const [channel]=channels;
 assert.equal(channel.channel_id,'0xb785449b7fea02c23653a39f41aa24ba16c511c0b3e99f9a0e99e64bfa7e2f38');
 const destination=channel.pubkey.replace(/^0x/,'');
 const treasury=new NativeFiberTreasury(payerRpc,channel.channel_id,destination,async()=>'0','Fibd');
 await treasury.capacity();
 return {destination,treasury,providerRpc,payerRpc};
}
async function observeReview(f,id,done){
 for(let attempt=0;attempt<50;attempt++){
  await tick(f,id);
  const agreement=await getCommerceAgreement(f.pool,f.member,id);
  if(done(agreement.units[0]))return agreement;
  await new Promise(resolve=>setTimeout(resolve,250));
 }
 throw Error('The original review payment is still pending');
}
test('a review cancelled before delivery, with nothing paid, frees the case for one new review',{skip},async()=>{
 const f=await commerceFixture('review','isolated-devnet',{authority:'product_verifier',rate:'100',capacity:'1000'});
 try{
  await define(f);
  const integration=await createSponsorIntegration(f.pool,f.organizer,f.programme,{name:'Retry after cancel',spendingLimit:'600',offers:[{offerId:f.offer}]});
  const first=await issueSponsoredSession(f.pool,integration.secret,{requestKey:randomUUID(),subject:randomUUID(),issue:'Repair inventory replay.'});
  const scope=await getSponsoredAccess(f.pool,(await exchangeSponsoredCode(f.pool,first.code)).token);
  const guest={...f,member:scope.userId},cap='105';
  const agreement=await authorize(guest,f.offer,cap,{blockerId:scope.blockerId});
  const unit=await start(guest,agreement,reviewInput);
  await observeReview(guest,agreement.id,u=>u.state==='held');
  await decideReview(f.pool,scope.userId,unit.id,'cancel',f.queue);
  const ended=await observeReview(guest,agreement.id,u=>u.state==='failed');
  assert.equal(ended.spent_shannons,'0');
  const again=await authorize(guest,f.offer,cap,{blockerId:scope.blockerId});
  assert.notEqual(again.id,agreement.id);
  await assert.rejects(authorize(guest,f.offer,cap,{blockerId:scope.blockerId}),/already exists for this case/);
 }finally{
  await f.pool.query('DELETE FROM product_verified_reviews WHERE case_id IN (SELECT c.id FROM sponsor_activation_cases c JOIN sponsor_integrations i ON i.id=c.integration_id WHERE i.programme_id=$1)',[f.programme]);
  await f.cleanup();
 }
});

for(const outcome of ['settle','cancel']){
 test('product verification review '+outcome+' reconciles once', {skip}, async()=>{
  const nativeRoute=qualifyNative?await nativeReviewRoute():undefined;
  const rate=qualifyNative?'100000':'100', cap=(BigInt(rate)+5n).toString();
  const f=await commerceFixture('review','isolated-devnet',{authority:'product_verifier',nativeRoute,rate,capacity:qualifyNative?'1000000':'1000'});
  try{
   await define(f);
   const terms={name:'Inventory replay',spendingLimit:qualifyNative?'600000':'600',offers:[{offerId:f.offer}]};
   const integration=await createSponsorIntegration(f.pool,f.organizer,f.programme,terms);
   const outsider=await createSponsorIntegration(f.pool,f.organizer,f.programme,{...terms,name:'Other product'});
   const requestKey=randomUUID();
   const first=await issueSponsoredSession(f.pool,integration.secret,{requestKey,subject:randomUUID(),issue:'Repair inventory replay.'});
   const guest=await exchangeSponsoredCode(f.pool,first.code);
   const scope=await getSponsoredAccess(f.pool,guest.token);
   assert.equal(scope.caseId,first.caseId);
   const {blockerId,userId}=scope;
   const guestFixture={...f,member:userId};
   assert.equal((await f.pool.query('SELECT 1 FROM member_payment_accounts WHERE member_id=$1',[userId])).rowCount,0);
   const policy={inventoryKey:['shop','warehouse','sku'],receiptKey:['shop','warehouse','id'],eventTypes:['inventory.snapshot'],revision:'increasing'};
   assert.ok(verifyRepair(JSON.stringify(policy)).passed);
   const event={purpose:'product_review',requestKey,caseId:first.caseId,eventId:randomUUID(),evidence:repairEvidence};
   const report=()=>recordSponsorMilestone(f.pool,integration.secret,event,f.queue);
   await assert.rejects(report(),/awaiting delivery/);
   await assert.rejects(authorize(guestFixture,f.offer,cap),/requires a sponsored product case/);
   const agreement=await authorize(guestFixture,f.offer,cap,{blockerId});
   await assert.rejects(authorize(guestFixture,f.offer,cap,{blockerId}),/already exists for this case/);
   const unit=await start(guestFixture,agreement,reviewInput);
   await observeReview(guestFixture,agreement.id,unit=>unit.state==='held');
   await assert.rejects(report(),/awaiting delivery/);
   await assert.rejects(f.service.deliver(unit.id,f.host,reviewDelivery),/Accept the outcome payment terms/);
   await f.service.deliver(unit.id,f.host,{...reviewDelivery,acceptsOutcomeTerms:true});
   await tick(f,agreement.id);
   await assert.rejects(decideReview(f.pool,userId,unit.id,'settle',f.queue),/configured verifier/);
   await assert.rejects(recordSponsorMilestone(f.pool,outsider.secret,event,f.queue),/handoff unavailable/);
   if(outcome==='cancel')await decideReview(f.pool,userId,unit.id,'cancel',f.queue);
   else await assert.rejects(recordSponsorMilestone(f.pool,integration.secret,event),/reconciliation unavailable/);
   const [verification,replay]=await Promise.all([report(),report()]);
   assert.deepEqual(verification,replay);
   const final=await observeReview(guestFixture,agreement.id,unit=>['settled','failed'].includes(unit.state));
   assert.equal(final.reserved_shannons,'0');
   assert.equal(final.spent_shannons,outcome==='settle'?(qualifyNative?rate:'102'):'0');
   assert.equal(final.units[0].state,outcome==='settle'?'settled':'failed');
   const receipt=await sponsoredCustomerReceipt(f.pool,scope);
   assert.equal(receipt.sponsorExpenditureUnits,final.spent_shannons);
   assert.equal(receipt.productOutcome.status,'verified');
   const status=await sponsorHandoff(f.pool,integration.secret,requestKey,true);
   assert.equal(status.product_review_status,outcome==='settle'?'settled':'unpaid');
   if(nativeRoute){
    const paymentHash=final.units[0].payment_hash;
    const sender=await nativeRoute.payerRpc('get_payment',[{payment_hash:paymentHash}]);
    const receiver=await nativeRoute.providerRpc('get_invoice',[{payment_hash:paymentHash}]);
    assert.equal(sender.status,outcome==='settle'?'Success':'Failed');
    assert.equal(receiver.status,outcome==='settle'?'Paid':'Cancelled');
    console.log(JSON.stringify({network:'isolated-devnet',caseId:first.caseId,agreementId:agreement.id,paymentHash,
     sender:sender.status,receiver:receiver.status,spent:final.spent_shannons,reserved:final.reserved_shannons}));
   }else assert.deepEqual(f.metrics(),{sends:1,settlements:outcome==='settle'?1:0,cancellations:outcome==='cancel'?1:0});
  }finally{
   await f.pool.query('DELETE FROM product_verified_reviews WHERE case_id IN (SELECT c.id FROM sponsor_activation_cases c JOIN sponsor_integrations i ON i.id=c.integration_id WHERE i.programme_id=$1)',[f.programme]);
   await f.cleanup();
  }
 });
}
test('an unstarted review times out and leaves the customer free to request that review again',{skip},async(t)=>{
 const f=await commerceFixture('review','isolated-devnet',{authority:'product_verifier'});try{
  await define(f);
  const integration=await createSponsorIntegration(f.pool,f.organizer,f.programme,{name:'Review retry',spendingLimit:'315',offers:[{offerId:f.offer}]});
  const link=await issueSponsoredSession(f.pool,integration.secret,{requestKey:randomUUID(),subject:randomUUID(),issue:'Check why inventory falls out of sync.'});
  const session=await exchangeSponsoredCode(f.pool,link.code);
  const {userId,blockerId}=await getSponsoredAccess(f.pool,session.token);
  const guest={...f,member:userId};
  const first=await authorize(guest,f.offer,'105',{blockerId});
  const future=Date.now()+15*60_000+1000;
  const clock=t.mock.method(Date,'now',()=>future);
  try{await tick(f,first.id);}finally{clock.mock.restore();}
  const expired=await getCommerceAgreement(f.pool,userId,first.id);
  assert.equal(expired.spent_shannons,'0');
  assert.equal(expired.reserved_shannons,'0');
  assert.equal(expired.units.length,0);
  const next=await authorize(guest,f.offer,'105',{blockerId});
  assert.notEqual(next.id,first.id);
  assert.equal(next.state,'authorized');
  assert.equal(f.metrics().sends,0);
 }finally{
  await f.pool.query('DELETE FROM product_verified_reviews WHERE case_id IN (SELECT c.id FROM sponsor_activation_cases c JOIN sponsor_integrations i ON i.id=c.integration_id WHERE i.programme_id=$1)',[f.programme]);
  await f.cleanup();
 }
});

const reviewInput={title:'Check the first request',body:'Reproduce the failed first HTTP request and identify the misconfigured header.'};
const reviewDelivery={
 summary:'The request failed because the header selected the wrong test environment.',
 strengths:'The reproduction included a complete sanitized request and response.',
 actions:'Use the test environment header, then repeat the first request.',
 criteria:[{requirement:'Actionable steps',met:true,note:'Change the test header.'},
  {requirement:'Verification plan',met:true,note:'Repeat the request.'}],
};
async function start(f,a,input={}){
 await consentCommerce(f.pool,f.member,a.id);
 return commitCommerceUnit(f.pool,a.id,f.proof(),input,f.queue);
}

test('a sponsor backend issues an idempotent handoff under fixed campaign limits', {skip}, async()=>{
 const f=await commerceFixture();
 try {
  await define(f);
  const terms={name:'Example support',spendingLimit:'600',offers:[{offerId:f.offer}],returnUrl:'https://relay.example/resume'};
  await assert.rejects(createSponsorIntegration(f.pool,f.member,f.programme,terms),/Organizer/);
  const integration=await createSponsorIntegration(f.pool,f.organizer,f.programme,terms);
  const requestKey=randomUUID();
  const [first,retry]=await Promise.all([
   sponsorHandoff(f.pool,integration.secret,requestKey),
   sponsorHandoff(f.pool,integration.secret,requestKey),
  ]);
  assert.deepEqual(first,retry);
  assert.equal((await sponsorHandoff(f.pool,integration.secret,requestKey,true)).accepted,false);
  await assert.rejects(sponsorHandoff(f.pool,integration.secret,randomUUID(),true),/handoff unavailable/);
  assert.equal((await activationInvitePreview(f.pool,first.token)).spending_limit,'600');
  await assert.rejects(sponsorHandoff(f.pool,integration.secret,randomUUID()),/allocation/);
  await redeemActivationInvite(f.pool,f.member,first.token);
  assert.equal((await allowance(f)).remaining,'600');
  assert.equal((await allowance(f)).return_url,terms.returnUrl);
  assert.equal((await activationAccess(f.pool,f.organizer,f.programme)).allowances[0].return_url,null);
  assert.deepEqual(await sponsorHandoff(f.pool,integration.secret,requestKey,true),{
   accepted:true,closed:false,spent_shannons:'0',paid_agreements:0,confirmed_resolution:false,
   settlement_asset:{id:'CKB',symbol:'CKB',decimals:8},
  });
  await revokeSponsorIntegration(f.pool,f.organizer,f.programme,integration.id);
  await assert.rejects(sponsorHandoff(f.pool,integration.secret,requestKey),/credential/);
 }finally{await f.cleanup();}
});

test('product evidence binds to a redeemed case and survives replay, key rotation and repeat requests', {skip}, async()=>{
 const f=await commerceFixture();
 try {
  await define(f);
  const terms={name:'Inventory demo',spendingLimit:'600',offers:[{offerId:f.offer}]};
  const integration=await createSponsorIntegration(f.pool,f.organizer,f.programme,terms);
  const outsider=await createSponsorIntegration(f.pool,f.organizer,f.programme,{...terms,name:'Other product'});
  const requestKey=randomUUID();
  const issue='Deduplicate and order stock events.';
  const first=await sponsorHandoff(f.pool,integration.secret,requestKey,false,issue);
  const event={requestKey,caseId:first.caseId,eventId:randomUUID(),evidence:'Inventory replay passed.'};
  await assert.rejects(recordSponsorMilestone(f.pool,outsider.secret,event),/handoff unavailable/);
  await assert.rejects(recordSponsorMilestone(f.pool,integration.secret,event),/not been accepted/);
  const joined=await redeemActivationInvite(f.pool,f.member,first.token);
  const [result,replay]=await Promise.all([recordSponsorMilestone(f.pool,integration.secret,event),recordSponsorMilestone(f.pool,integration.secret,event)]);
  assert.deepEqual(result,replay);
  await assert.rejects(recordSponsorMilestone(f.pool,integration.secret,{...event,evidence:'Changed evidence'}),/already recorded/);
  const status=await sponsorHandoff(f.pool,integration.secret,requestKey,true);
  assert.equal(status.blocker_id,joined.blockerId);
  assert.equal(status.customer_reported_resolution,false);
  assert.equal(status.confirmed_resolution,false);
  assert.equal(status.cost_per_verified_milestone_shannons,'0');
  assert.ok(status.time_to_milestone_seconds>=0);
  const metrics=await activationMetrics(f.pool,f.organizer,f.programme);
  assert.equal(metrics.verified_milestones,'1');
  assert.equal(metrics.confirmed_resolved_blockers,'0');
  assert.equal(metrics.blockers_with_achieved_milestone,'0');
  const rotated=await rotateSponsorIntegration(f.pool,f.organizer,f.programme,integration.id);
  assert.equal((await activationAccess(f.pool,f.organizer,f.programme)).integrations.some(x=>Object.hasOwn(x,'secret_hash')),false);
  await assert.rejects(sponsorHandoff(f.pool,integration.secret,requestKey,true),/credential/);
  assert.deepEqual(await sponsorHandoff(f.pool,rotated.secret,requestKey,false,issue),first);
  const repeatKey=randomUUID();
  const repeat=await sponsorHandoff(f.pool,rotated.secret,repeatKey,false,'Handle a new inventory feed.',requestKey);
  assert.equal(await activationInvitePreview(f.pool,repeat.token,f.host),undefined);
  await assert.rejects(redeemActivationInvite(f.pool,f.host,repeat.token),/invalid or used/);
  const repeatJoined=await redeemActivationInvite(f.pool,f.member,repeat.token);
  assert.equal(repeatJoined.allowanceId,joined.allowanceId);
  assert.notEqual(repeatJoined.blockerId,joined.blockerId);
  await assert.rejects(recordSponsorMilestone(f.pool,rotated.secret,{...event,requestKey:repeatKey,caseId:repeat.caseId}),/event ID reused/);
 }finally{await f.cleanup();}
});

test('restricted invite redemption is atomic, single-use and walletless', {skip}, async()=>{
 const f=await commerceFixture();
 try{
  await define(f);
  const input=terms([{offerId:f.offer}],'600');
  await assert.rejects(issueActivationInvite(f.pool,f.member,f.programme,input),/Organizer/);
  await assert.rejects(issue(f,{...input,offers:[{offerId:randomUUID()}]}),/offers unavailable/);
  const competing=await Promise.allSettled([issue(f,input),issue(f,input)]);
  assert.equal(competing.filter(x=>x.status==='fulfilled').length,1);
  assert.match(competing.find(x=>x.status==='rejected').reason.message,/allocation/);
  const unused=competing.find(x=>x.status==='fulfilled').value;
  const preview=await activationInvitePreview(f.pool,unused.token);
  assert.deepEqual(Object.keys(preview).sort(),['allowance_expires_at','expires_at','milestone_definition','programme_name','settlementAssetId','spending_limit','sponsor_name']);
  assert.equal(preview.spending_limit,'600');
  await assert.rejects(f.pool.query('UPDATE programmes SET allocation=599 WHERE id=$1',[f.programme]),/allocation/);
  await revokeActivationInvite(f.pool,f.organizer,unused.invitationId);
  assert.equal(await activationInvitePreview(f.pool,unused.token),undefined);
  await assert.rejects(redeemActivationInvite(f.pool,f.member,unused.token),/invalid or used/);
  await f.pool.query('DELETE FROM memberships WHERE community_id=$1 AND user_id=$2',[f.community,f.member]);
  const invite=await issue(f,{...input,recipientId:f.member});
  assert.equal(await activationInvitePreview(f.pool,invite.token),undefined);
  assert.equal(await activationInvitePreview(f.pool,invite.token,f.host),undefined);
  assert.equal((await activationInvitePreview(f.pool,invite.token,f.member)).spending_limit,'600');
  await assert.rejects(redeemActivationInvite(f.pool,f.host,invite.token),/invalid or used/);
  const results=await Promise.all([redeemActivationInvite(f.pool,f.member,invite.token),redeemActivationInvite(f.pool,f.member,invite.token)]);
  assert.deepEqual(results[0],results[1]);
  assert.equal(await activationInvitePreview(f.pool,invite.token,f.member),undefined);
  assert.equal((await allowance(f)).remaining,'600');
  assert.equal((await f.pool.query('SELECT count(*) FROM member_payment_accounts WHERE member_id=$1',[f.member])).rows[0].count,'0');
  const another=await issue(f,terms([{offerId:f.offer}],'100'));
  await assert.rejects(redeemActivationInvite(f.pool,f.member,another.token),/already has/);
  await f.pool.query("UPDATE invitations SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",[another.invitationId]);
  assert.equal(await activationInvitePreview(f.pool,another.token),undefined);
  await assert.rejects(redeemActivationInvite(f.pool,f.member,another.token),/invalid or used/);
  assert.equal((await authorize(f,f.offer)).allowance_id,results[0].allowanceId);
 }finally{await f.cleanup();}
});

test('a service approved later can be added to an existing customer allowance', {skip}, async()=>{
 const f=await commerceFixture('resource');
 try{
  await define(f);
  const invite=await issue(f,terms([{offerId:f.offer}],'210'));
  const {allowanceId}=await redeemActivationInvite(f.pool,f.member,invite.token);
  const later=await addOffer(f,'session');
  await assert.rejects(authorize(f,later),/sponsor|allowance|unavailable|limit/i);
  await assert.rejects(addCustomerAllowanceOffer(f.pool,f.member,allowanceId,{offerId:later}),/organizer|Organizer|not/i);
  const [one,two]=await Promise.all([addCustomerAllowanceOffer(f.pool,f.organizer,allowanceId,{offerId:later}),addCustomerAllowanceOffer(f.pool,f.organizer,allowanceId,{offerId:later})]);
  assert.equal(one.sponsorshipId,two.sponsorshipId);
  assert.equal([one.added,two.added].filter(Boolean).length,1);
  const entry=(await allowance(f)).offers.find(o=>o.offer_id===later);
  assert.ok(entry?.eligible);
  const a=await authorize(f,later);
  assert.equal(a.allowance_id,allowanceId);
  await assert.rejects(addCustomerAllowanceOffer(f.pool,f.organizer,allowanceId,{offerId:randomUUID()}),/unavailable/);
  await revokeCustomerAllowance(f.pool,f.organizer,allowanceId,f.queue);
  await assert.rejects(addCustomerAllowanceOffer(f.pool,f.organizer,allowanceId,{offerId:await addOffer(f,'session')}),/cannot be adjusted/);
 }finally{await f.cleanup();}
});

test('top-up reserves campaign headroom and expired renewal preserves earlier terms', {skip}, async()=>{
 const f=await commerceFixture('resource');
 try{
  await define(f);
  const invite=await issue(f,terms([{offerId:f.offer}],'105'));
  const {allowanceId}=await redeemActivationInvite(f.pool,f.member,invite.token);
  const adjust=input=>adjustCustomerAllowance(f.pool,f.organizer,allowanceId,input);
  const key=randomUUID(),topUp={kind:'top_up',amount:'105',key};
  const [one,two]=await Promise.all([adjust(topUp),adjust(topUp)]);
  assert.deepEqual(one,two);
  await assert.rejects(adjust({...topUp,amount:'106'}),/key reused/);
  await assert.rejects(adjust({...topUp,amount:'900',key:randomUUID()}),/allocation/);
  const a=await authorize(f,f.offer,'210');
  await start(f,a);
  await tick(f,a.id);
  const expired=time(-1000);
  await f.pool.query('UPDATE commerce_sponsorships SET expires_at=$2 WHERE allowance_id=$1',[allowanceId,expired]);
  await f.pool.query('UPDATE customer_allowances SET expires_at=$2 WHERE id=$1',[allowanceId,expired]);
  const renewal=await adjust({kind:'renew',amount:'105',expiresAt:time(86400000),key:randomUUID()});
  assert.equal(renewal.spent,'102');
  assert.equal(renewal.spending_limit,'207');
  const next=await authorize(f,f.offer);
  assert.notEqual(next.sponsorship_id,a.sponsorship_id);
  assert.equal((await allowance(f)).offers.length,1);
  await revokeCustomerAllowance(f.pool,f.organizer,allowanceId,f.queue);
  await assert.rejects(adjust({kind:'top_up',amount:'1',key:randomUUID()}),/cannot be adjusted/);
 }finally{await f.cleanup();}
});

test('concurrent cross-offer caps, definitive fees and outcome attribution', {skip}, async()=>{
 const f=await commerceFixture('resource');
 try{
  const session=await addOffer(f,'session'),review=await addOffer(f,'review'),excluded=await addOffer(f,'review');
  const historical=await authorize(f,f.offer);
  assert.equal(historical.allowance_id,null);
  await stopCommerce(f.pool,f.member,historical.id);
  await define(f);
  const invite=await issue(f,terms([{offerId:session},{offerId:review,spendingLimit:'105'},{offerId:f.offer}],'315'));
  await redeemActivationInvite(f.pool,f.member,invite.token);
  await assert.rejects(authorize(f,excluded),/authorization required/);
  await assert.rejects(authorize(f,review,'106'),/authorization required/);
  const blocker=await createBlocker(f.pool,f.member,f.programme,{issue:'The first request fails.',ticketReference:'SUP-101'});
  const key=randomUUID();
  const pair=await Promise.all([authorize(f,session,'210',{blockerId:blocker.id,key}),authorize(f,session,'210',{blockerId:blocker.id,key})]);
  assert.equal(pair[0].id,pair[1].id);
  const race=await Promise.allSettled([authorize(f,review,'105',{blockerId:blocker.id}),authorize(f,f.offer,'105',{blockerId:blocker.id})]);
  assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
  assert.match(race.find(x=>x.status==='rejected').reason.message,/exhausted/);
  await stopCommerce(f.pool,f.member,race.find(x=>x.status==='fulfilled').value.id);
  await start(f,pair[0]);
  await tick(f,pair[0].id);
  await stopCommerce(f.pool,f.member,pair[0].id);
  const reviewAgreement=await authorize(f,review,'105',{blockerId:blocker.id});
  const reviewUnit=await start(f,reviewAgreement,reviewInput);
  await tick(f,reviewAgreement.id);
  await f.service.deliver(reviewUnit.id,f.host,reviewDelivery);
  await tick(f,reviewAgreement.id);
  await decideReview(f.pool,f.member,reviewUnit.id,'settle',f.queue);
  await tick(f,reviewAgreement.id);
  await tick(f,reviewAgreement.id);
  const resource=await authorize(f,f.offer,'105',{blockerId:blocker.id});
  await start(f,resource);
  await tick(f,resource.id);
  const access=await allowance(f);
  assert.deepEqual([access.reserved,access.spent,access.remaining],['0','306','9']);
  assert.equal((await getCommerceAgreement(f.pool,f.host,resource.id)).units[0].delivery.resourceId,f.resource);
  await assert.rejects(authorize(f,f.offer),/exhausted/);
  assert.equal((await getCommerceAgreement(f.pool,f.host,resource.id)).blocker.ticket_reference,'SUP-101');
  assert.equal((await programmeBlockers(f.pool,f.host,f.programme)).length,0);
  await assert.rejects(activationMetrics(f.pool,f.member,f.programme),/Organizer/);
  await assert.rejects(linkActivationAgreement(f.pool,f.host,blocker.id,resource.id),/unavailable/);
  const other=await createBlocker(f.pool,f.member,f.programme,{issue:'Independent issue remains open.'});
  await assert.rejects(linkActivationAgreement(f.pool,f.member,other.id,resource.id),/unavailable/);
  await assert.rejects(recordActivationOutcome(f.pool,f.member,blocker.id,{kind:'resolution',status:'resolved',evidence:'Self-attestation'}),/authority/);
  await recordActivationOutcome(f.pool,f.member,blocker.id,{kind:'customer_report',status:'resolved',evidence:'The original test now passes.'});
  const {sponsoredSpendByService,...metrics}=await activationMetrics(f.pool,f.organizer,f.programme);
  assert.equal(sponsoredSpendByService.reduce((sum,row)=>sum+BigInt(row.spentUnits),0n),306n);
  assert.deepEqual(metrics,{
   settlementAssetId:'CKB',
   programme_spent_shannons:'306',sponsored_commerce_spent_shannons:'306',blocker_linked_spent_shannons:'306',
   confirmed_resolved_blockers:'0',blockers_with_achieved_milestone:'0',cost_per_confirmed_resolution_shannons:null,verified_milestones:'0',verified_milestone_spend_shannons:'0',cost_per_verified_milestone_shannons:null,
  });
  await recordActivationOutcome(f.pool,f.organizer,blocker.id,{kind:'resolution',status:'resolved',evidence:'Reproduced the before and after result.'});
  assert.equal((await activationMetrics(f.pool,f.organizer,f.programme)).cost_per_confirmed_resolution_shannons,'306.00');
  assert.equal((await activationMetrics(f.pool,f.organizer,f.programme)).blockers_with_achieved_milestone,'0');
  await recordActivationOutcome(f.pool,f.organizer,blocker.id,{kind:'milestone',status:'achieved',evidence:'Observed the first authenticated request.'});
  await recordActivationOutcome(f.pool,f.organizer,blocker.id,{kind:'resolution',status:'unresolved',evidence:'Original regression recurred.'});
  const final=await activationMetrics(f.pool,f.organizer,f.programme);
  assert.equal(final.confirmed_resolved_blockers,'0');
  assert.equal(final.blockers_with_achieved_milestone,'1');
 }finally{await f.cleanup();}
});

test('offer revocation and allowance expiry stop new dispatch; unresolved holds stay reserved', {skip}, async()=>{
 const f=await commerceFixture('review');
 try{
  const session=await addOffer(f,'session');
  await define(f);
  const invite=await issue(f,terms([{offerId:f.offer},{offerId:session}],'400'));
  const {allowanceId}=await redeemActivationInvite(f.pool,f.member,invite.token);
  const pending=await authorize(f,f.offer,'210');
  const unit=await start(f,pending,reviewInput);
  await tick(f,pending.id);
  const native=[...f.native.values()][0];
  assert.equal(native.status,'Received');
  assert.equal((await allowance(f)).reserved,'210');
  const grant=(await allowance(f)).offers.find(x=>x.offer_id===session);
  const sessionGrant=(await f.pool.query('SELECT id FROM commerce_sponsorships WHERE allowance_id=$1 AND offer_id=$2',[allowanceId,grant.offer_id])).rows[0].id;
  await revokeCommerceSponsorship(f.pool,f.organizer,sessionGrant,f.queue);
  await assert.rejects(authorize(f,session),/authorization required/);
  await revokeCustomerAllowance(f.pool,f.organizer,allowanceId,f.queue);
  await assert.rejects(authorize(f,f.offer),/exhausted/);
  assert.equal(await expireCommerceSponsorship(f.pool,pending.id),true);
  assert.equal((await allowance(f)).reserved,'105');
  assert.equal((await getCommerceAgreement(f.pool,f.member,pending.id)).units[0].state,'held');
  const reconcile=f.treasury.reconcile.bind(f.treasury);
  f.treasury.reconcile=async()=>({state:'ambiguous'});
  await tick(f,pending.id);
  assert.equal((await allowance(f)).reserved,'105');
  assert.equal(f.metrics().sends,1);
  f.treasury.reconcile=reconcile;
  await tick(f,pending.id);
  assert.equal((await allowance(f)).reserved,'0');
  assert.equal((await getCommerceAgreement(f.pool,f.member,pending.id)).units.find(x=>x.id===unit.id).state,'failed');
  assert.equal(f.metrics().sends,1);
 }finally{await f.cleanup();}
});

test('HTTP routes expose effective grants and enforce member and organizer boundaries', {skip}, async()=>{
 const f=await commerceFixture('resource');
 const app=express();
 let observedAt=new Date().toISOString();
 app.use(express.json());
 app.use('/api/commerce',(req,_res,next)=>{req.userId=req.get('x-fixture-member');next();},commerceRoutes(f.pool,{
  capacity:()=>f.treasury.capacity(),fee:'5',queue:()=>f.queue,
  programmeCapacity:async()=>({available:'900',reserved:'105',observedAt}),
  provider:()=>({request:async()=>({destination:f.destination,network:'isolated-devnet',publicMediaReady:false})}),
 }));
 const server=app.listen(0,'127.0.0.1');
 try{
  await new Promise(resolve=>server.once('listening',resolve));
  const base='http://127.0.0.1:'+server.address().port+'/api/commerce';
  const call=async(path,user,body)=>{
   const response=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{
    'content-type':'application/json',...(user?{'x-fixture-member':user}:{}),
   },body:body===undefined?undefined:JSON.stringify(body)});
   return {status:response.status,body:await response.json()};
  };
  const root='/programmes/'+f.programme+'/activation';
  assert.equal((await call(root)).status,401);
  assert.equal((await call(root+'/milestone',f.organizer,{definition:'First authenticated call succeeds.'})).status,201);
  const issued=await call(root+'/invitations',f.organizer,terms([{offerId:f.offer}],'205'));
  assert.equal(issued.status,201);
  const replacementPath='/activation/invitations/'+issued.body.invitationId+'/replace';
  const replacementTerms={key:randomUUID(),expiresAt:time(60000)};
  assert.equal((await call(replacementPath,f.member,replacementTerms)).status,403);
  const replacement=await call(replacementPath,f.organizer,replacementTerms);
  assert.equal(replacement.status,201);
  assert.deepEqual(await call(replacementPath,f.organizer,replacementTerms),replacement);
  assert.equal((await call(replacementPath,f.organizer,{...replacementTerms,key:randomUUID()})).status,409);
  await assert.rejects(redeemActivationInvite(f.pool,f.member,issued.body.token),/invalid or used/);
  await redeemActivationInvite(f.pool,f.member,replacement.body.token);
  assert.equal((await call(root,f.host)).body.allowances.length,0);
  const blocker=await call(root+'/blockers',f.member,{issue:'The first request fails.'});
  assert.equal(blocker.status,201);
  assert.equal((await call(root+'/blockers',f.organizer)).body[0].member_display_name,'Commerce learner');
  assert.equal((await call(root+'/blockers',f.member)).body[0].member_display_name,null);
  assert.equal((await call(root,f.organizer)).body.allowances[0].member_display_name,'Commerce learner');
  const agreement=await call('/agreements',f.member,{offerId:f.offer,funding:'sponsored',cap:'105',
   key:randomUUID(),confirm:true,blockerId:blocker.body.id});
  assert.equal(agreement.status,201);
  const grants=await call('/sponsorships',f.member);
  assert.equal(grants.body.length,1);
  assert.equal(grants.body[0].spending_limit,'205');
  assert.equal(grants.body[0].reserved,'105');
  assert.equal((await call(root+'/metrics',f.member)).status,403);
  assert.equal((await call(root+'/metrics',f.organizer)).body.blocker_linked_spent_shannons,'0');
  const budgetPath='/programmes/'+f.programme+'/budget';
  const {body:budget}=await call(budgetPath,f.organizer);
  assert.deepEqual([budget.allocated,budget.funded_liquidity,budget.reserved_total,budget.settled,budget.unreserved_permissions],
   ['1000','900','105','0','100']);
  assert.equal((await call(budgetPath,f.member)).body.funded_liquidity,null);
  observedAt=new Date(Date.now()-16000).toISOString();
  assert.equal((await call(budgetPath,f.organizer)).body.funded_liquidity,null);
  const {body:offers}=await call('/programmes/'+f.programme+'/offers',f.member);
  assert.equal(offers[0].provider_availability.availability,'reachable');
  assert.equal(offers[0].provider_availability.public_media_ready,false);
  const {body:profiles}=await call('/profiles',f.host);
  assert.equal(profiles[0].availability,'reachable');
 } finally {
  await new Promise(resolve=>server.close(resolve));
  await f.cleanup();
 }
});

test('expired allowance prevents a committed but unsent unit from reaching the payer', {skip}, async()=>{
 const f=await commerceFixture('resource');
 try{
  await define(f);
  const invite=await issue(f,terms([{offerId:f.offer}]));
  const {allowanceId}=await redeemActivationInvite(f.pool,f.member,invite.token);
  const agreement=await authorize(f,f.offer);
  await start(f,agreement);
  await f.pool.query("UPDATE customer_allowances SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",[allowanceId]);
  await assert.rejects(authorize(f,f.offer),/exhausted/);
  await tick(f,agreement.id);
  assert.equal(f.metrics().sends,0);
  assert.equal((await allowance(f)).reserved,'0');
 }finally{await f.cleanup();}
});

test('worker restart reconciles the original shared-allowance payment exactly once', {skip}, async()=>{
 const f=await commerceFixture('resource');
 let worker;
 const dependencies={treasury:f.treasury,provider:()=>f.provider};
 const waitFor=async check=>{
  for(let attempt=0;attempt<50;attempt++){
   if(await check())return;
   await new Promise(resolve=>setTimeout(resolve,200));
  }
  assert.fail('Reconciliation did not reach the expected state');
 };
 try{
  await define(f);
  const invite=await issue(f,terms([{offerId:f.offer}]));
  await redeemActivationInvite(f.pool,f.member,invite.token);
  const a=await authorize(f,f.offer);
  const unit=await start(f,a);
  const reconcile=f.treasury.reconcile.bind(f.treasury);
  f.treasury.reconcile=async()=>({state:'ambiguous'});
  worker=await startCommerceWorker(f.pool,dependencies);
  await waitFor(async()=>f.metrics().sends===1);
  await worker.stop();
  await waitFor(async()=> (await getCommerceAgreement(f.pool,f.member,a.id)).units[0].state==='ambiguous');
  assert.equal((await allowance(f)).reserved,'105');
  f.treasury.reconcile=reconcile;
  worker=await startCommerceWorker(f.pool,dependencies);
  await waitFor(async()=> (await getCommerceAgreement(f.pool,f.member,a.id)).state==='finished');
  const result=await getCommerceAgreement(f.pool,f.member,a.id);
  assert.equal(result.units[0].id,unit.id);
  assert.equal(result.units[0].state,'settled');
  assert.deepEqual([(await allowance(f)).reserved,(await allowance(f)).spent],['0','102']);
  assert.equal(f.metrics().sends,1);
 }finally{
  await worker?.stop();
  await f.cleanup();
 }
});

test('service expenditure groups every sponsored agreement by programme and asset', {skip}, async()=>{
 const f=await commerceFixture('resource','pudge-testnet');
 const [physical,treasury,programme,offer]=Array.from({length:4},()=>randomUUID());
 try{
  const asset='udt:'+'43'.repeat(32);
  await f.pool.query("INSERT INTO settlement_assets(id,symbol,name,decimals,kind,network_genesis,type_script) VALUES($1,'TEST','Test token',8,'udt',$2,$3) ON CONFLICT DO NOTHING",[asset,'0x'+'43'.repeat(32),{args:'0x43'}]);
  await f.pool.query(`INSERT INTO physical_treasury_accounts(id,network_genesis,node_public_key,asset,observed_available,observed_at,enabled)
   SELECT $1,network_genesis,node_public_key,$2,observed_available,clock_timestamp(),true FROM physical_treasury_accounts WHERE id=$3`,[physical,asset,f.physical]);
  await f.pool.query(`INSERT INTO treasury_accounts(id,community_id,custody_description,adapter_reference,physical_account_id,settlement_asset_id)
   VALUES($1::uuid,$2,'Disposable fixture',$1::uuid::text,$3,$4)`,[treasury,f.community,physical,asset]);
  await f.pool.query(`INSERT INTO programmes(id,community_id,treasury_id,name,status,allocation,settlement_asset_id)
   VALUES($1,$2,$3,'Token programme','published',1000,$4)`,[programme,f.community,treasury,asset]);
  await f.pool.query(`INSERT INTO commerce_offers(id,programme_id,profile_id,host_id,host_account_id,kind,title,brief,
   rate_shannons,unit_seconds,max_units,review_seconds,outcome_authority,requirements,state,resource_id)
   SELECT $1,$2,profile_id,host_id,host_account_id,kind,title,brief,
   rate_shannons,unit_seconds,max_units,review_seconds,outcome_authority,requirements,state,resource_id FROM commerce_offers WHERE id=$3`,[offer,programme,f.offer]);
  for(const [target,service,payer,denomination,amount] of [[f.programme,f.offer,f.physical,'CKB',3],[programme,offer,physical,asset,7]]){
   await f.pool.query(`INSERT INTO commerce_agreements(id,offer_id,programme_id,member_id,funding,physical_account_id,
    idempotency_key,cap_shannons,max_fee_shannons,rate_shannons,unit_seconds,max_units,reserved_shannons,spent_shannons,state,settlement_asset_id)
    SELECT gen_random_uuid(),$1,$2,$3,'sponsored',$4,'history-'||$2::uuid::text||'-'||sequence,100,0,100,5,1,0,$5,'finished',$6
    FROM generate_series(1,130) sequence`,[service,target,f.member,payer,amount,denomination]);
   const report=await activationMetrics(f.pool,f.organizer,target);
   const expected=String(130*amount);
   assert.equal(report.settlementAssetId,denomination);
   assert.equal(report.sponsored_commerce_spent_shannons,expected);
   assert.equal(report.sponsoredSpendByService.length,1);
   assert.equal(report.sponsoredSpendByService[0].offerId,service);
   assert.equal(report.sponsoredSpendByService[0].runs,'130');
   assert.equal(report.sponsoredSpendByService[0].spentUnits,expected);
   await assert.rejects(activationMetrics(f.pool,f.member,target),/Organizer access required/);
  }
 }finally{
  try{
   await f.pool.query('DELETE FROM commerce_agreements WHERE programme_id=$1',[programme]);
   await f.pool.query('DELETE FROM commerce_offers WHERE id=$1',[offer]);
   await f.pool.query('DELETE FROM programmes WHERE id=$1',[programme]);
   await f.pool.query('DELETE FROM treasury_accounts WHERE id=$1',[treasury]);
   await f.pool.query('DELETE FROM physical_treasury_accounts WHERE id=$1',[physical]);
  }finally{await f.cleanup();}
 }
});
