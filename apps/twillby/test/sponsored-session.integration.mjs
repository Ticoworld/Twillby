import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import express from 'express';
import {commerceFixture} from './commerce-fixture.mjs';
import {createSponsorIntegration,issueSponsoredSession,recordSponsorMilestone,sponsorHandoff} from '../build/customer-activation.js';
import {defineMilestone} from '../build/activation-outcomes.js';
import {expireSessionConsent} from '../build/commerce-engine.js';
import {commerceRoutes} from '../build/commerce-routes.js';
import {sponsoredSessionRoutes} from '../build/sponsored-session-routes.js';

const skip=process.env.TWILLBY_TEST_DATABASE!=='1'||!['twillby_frontend_review_test','twillby_integration_test'].includes(process.env.PGDATABASE);
process.env.TWILLBY_HANDOFF_SIGNING_KEY ??= randomUUID();

test('scoped handoff, concurrent reservations, consent, renewal and revocation', {skip}, async()=>{
 const f=await commerceFixture('session');
 const app=express();
 app.use(express.json());
 const commerce=commerceRoutes(f.pool,{fee:'5',queue:()=>f.queue,capacity:()=>f.treasury.capacity(),provider:()=>f.provider});
 app.use('/api/sponsored',sponsoredSessionRoutes(f.pool,commerce,commerce.programmeOffers));
 const listener=app.listen(0,'127.0.0.1');
 await new Promise(resolve=>listener.once('listening',resolve));
 const origin='http://127.0.0.1:'+listener.address().port;
 const call=(path,body,cookie)=>fetch(origin+'/api/sponsored'+path,{
  method:body===undefined?'GET':'POST',
  headers:{'content-type':'application/json',...(cookie?{cookie}:{})},
  body:JSON.stringify(body),
 });
 const cookieFrom=result=>result.headers.getSetCookie()[0].split(';')[0];
 try{
  await defineMilestone(f.pool,f.organizer,f.programme,'Check stable inventory totals');
  const integration=await createSponsorIntegration(f.pool,f.organizer,f.programme,{
   name:'Relay',spendingLimit:'105',offers:[{offerId:f.offer}],returnUrl:'https://relay.example/resume',
  });
  const terms={requestKey:randomUUID(),subject:randomUUID(),issue:'Duplicate delivery changed stock'};
  const old=await issueSponsoredSession(f.pool,integration.secret,terms,false);
  await defineMilestone(f.pool,f.organizer,f.programme,'Updated success definition');
  await assert.rejects(issueSponsoredSession(f.pool,integration.secret,{...terms,subject:randomUUID()},false),/key unavailable/);
  const next=await issueSponsoredSession(f.pool,integration.secret,terms,false);
  assert.equal(next.caseId,old.caseId);
  assert.equal((await call('/exchange',{code:old.code})).status,404);
  const responses=await Promise.all([call('/exchange',{code:next.code}),call('/exchange',{code:next.code})]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,404]);
  const cookie=cookieFrom(responses.find(r=>r.ok));
  assert.equal((await call('/receipt')).status,401);
  const receipt=await (await call('/receipt',undefined,cookie)).json();
  assert.equal(receipt.caseId,next.caseId);
  assert.equal(receipt.sponsorExpenditureUnits,'0');
  assert.equal(receipt.payoutStatus,'not_started');
  assert.deepEqual(receipt.productOutcome,{status:'pending',verifiedAt:null});
  const view=await (await call('/case',undefined,cookie)).json();
  assert.equal(view.returnUrl,'https://relay.example/resume');
  assert.equal(view.blocker.milestone_definition,'Check stable inventory totals');
  assert.equal(view.allowance.remaining,'105');
  assert.deepEqual(view.offers.map(o=>o.id),[f.offer]);
  assert.equal((await call('/commerce/owner-connections',undefined,cookie)).status,404);
  const request={offerId:f.offer,cap:'105',confirm:true,funding:'sponsored',blockerId:view.blocker.id};
  const order=data=>call('/commerce/agreements',{...request,key:randomUUID(),...data},cookie);
  assert.equal((await order({funding:'personal'})).status,404);
  assert.equal((await order({blockerId:randomUUID()})).status,404);
  const orders=await Promise.all([order(),order()]);
  assert.deepEqual(orders.map(r=>r.status).sort(),[201,409]);
  const agreement=await orders.find(r=>r.ok).json();
  assert.equal(f.metrics().sends,0);
  assert.equal((await call('/commerce/agreements/'+agreement.id+'/consent',{},cookie)).status,409);
  const entered=await call('/commerce/agreements/'+agreement.id+'/start',{},cookie);
  assert.equal(entered.status,200);
  const firstEntry=(await entered.json()).sessionEnteredAt;
  assert.ok(firstEntry);
  assert.equal((await order()).status,409);
  await f.pool.query("UPDATE commerce_agreements SET lease_until=now()-interval '10 seconds' WHERE id=$1",[agreement.id]);
  assert.equal(await expireSessionConsent(f.pool,agreement.id),undefined);
  const milestone=await recordSponsorMilestone(f.pool,integration.secret,{
   ...terms,caseId:old.caseId,eventId:randomUUID(),evidence:'Inventory replay passed',
  });
  const status=await sponsorHandoff(f.pool,integration.secret,terms.requestKey,true);
  assert.equal(status.sponsored_session,true);
  assert.equal(status.verified_at.toISOString(),milestone.observed_at.toISOString());
  assert.equal(status.spent_shannons,'0');
  const verifiedReceipt=await (await call('/receipt',undefined,cookie)).json();
  assert.equal(verifiedReceipt.sponsorExpenditureUnits,'0');
  assert.deepEqual(verifiedReceipt.productOutcome,{status:'verified',verifiedAt:milestone.observed_at.toISOString()});
  const restore=await issueSponsoredSession(f.pool,integration.secret,terms,false);
  const recovered=await call('/exchange',{code:restore.code});
  assert.equal(recovered.status,200);
  assert.equal((await call('/case',undefined,cookie)).status,401);
  const restoredCookie=cookieFrom(recovered);
  const restoredCase=await (await call('/case',undefined,restoredCookie)).json();
  assert.equal(restoredCase.activeAgreement.id,agreement.id);
  assert.equal(restoredCase.activeAgreement.state,'active');
  assert.equal(restoredCase.activeAgreement.sessionEnteredAt,firstEntry);
  assert.equal((await call('/commerce/agreements/'+agreement.id+'/consent',{},restoredCookie)).status,409);
  const rejoined=await call('/commerce/agreements/'+agreement.id+'/start',{},restoredCookie);
  assert.equal(rejoined.status,200);
  assert.equal((await rejoined.json()).sessionEnteredAt,firstEntry);
  assert.equal(f.metrics().sends,0);
  assert.equal((await f.pool.query('SELECT count(*)::int AS total FROM commerce_agreements WHERE allowance_id=$1',
   [view.allowance.id])).rows[0].total,1);
  assert.equal((await call('/commerce/agreements/'+agreement.id,undefined,restoredCookie)).status,200);
  await f.pool.query("UPDATE commerce_agreements SET lease_until=now()-interval '91 seconds' WHERE id=$1",[agreement.id]);
  const expired=await expireSessionConsent(f.pool,agreement.id);
  assert.equal(expired.state,'finished');
  assert.equal(expired.session_entered_at.toISOString(),firstEntry);
  assert.equal((await call('/commerce/agreements/'+agreement.id+'/start',{},restoredCookie)).status,409);
  assert.equal((await (await call('/case',undefined,restoredCookie)).json()).activeAgreement,null);
  await issueSponsoredSession(f.pool,integration.secret,terms,true);
  assert.equal((await call('/case',undefined,restoredCookie)).status,401);
  await assert.rejects(issueSponsoredSession(f.pool,integration.secret,terms,false),/handoff unavailable/);
  const returning=await issueSponsoredSession(f.pool,integration.secret,{
   requestKey:randomUUID(),subject:randomUUID(),issue:'A second customer needs help with stock delivery',
  },false);
  assert.notEqual(returning.caseId,old.caseId);
  const second=await call('/exchange',{code:returning.code});
  assert.equal(second.status,200);
  const newCookie=cookieFrom(second);
  const nextView=await (await call('/case',undefined,newCookie)).json();
  assert.notEqual(nextView.allowance.id,view.allowance.id);
  assert.equal(nextView.activeAgreement,null);
  assert.equal((await call('/commerce/agreements/'+agreement.id,undefined,newCookie)).status,404);
 }finally{
  await new Promise(resolve=>listener.close(resolve));
  await f.cleanup();
 }
});
