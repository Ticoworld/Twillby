import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {commerceFixture} from './commerce-fixture.mjs';
import {closeIncentiveCycle,createIncentiveCycle,listIncentiveCycles,listMerchantPasses,listMerchantProgrammePasses,merchantIncentive,sponsorIncentive} from '../build/incentive-cycles.js';
import {createSponsorIntegration,issueSponsoredSession,issueActivationInvite} from '../build/customer-activation.js';
import {exchangeSponsoredCode,getSponsoredAccess} from '../build/sponsored-session-store.js';
import {defineMilestone} from '../build/activation-outcomes.js';
import {authorizeCommerce,consentCommerce,commitCommerceUnit} from '../build/commerce-engine.js';
import {tickCommerce} from '../build/commerce-worker.js';

const skip=process.env.TWILLBY_TEST_DATABASE!=='1'||!['twillby_asset_modes_test','twillby_asset_candidate_test','twillby_wo009_activation_test'].includes(process.env.PGDATABASE);
const later=ms=>new Date(Date.now()+ms).toISOString();

test('verified activity converts a reserved slot exactly once and settles through the original commerce ledger',{skip},async()=>{
 const f=await commerceFixture('resource');
 try{
  await defineMilestone(f.pool,f.organizer,f.programme,'Complete qualifying product activity');
  const integration=await createSponsorIntegration(f.pool,f.organizer,f.programme,{
   name:'Product sponsor',spendingLimit:'200',offers:[{offerId:f.offer}],returnUrl:'https://sponsor.example/benefits',
  });
  const terms={integrationId:integration.id,activity:'invoice.reconciled',label:'Invoices reconciled',threshold:2,maxAwards:2,closesAt:later(180000),redeemBy:later(360000)};
  const published=await createIncentiveCycle(f.pool,f.organizer,f.programme,terms);
  assert.equal((await createIncentiveCycle(f.pool,f.organizer,f.programme,terms)).id,published.id);
  const promised=async()=>(await f.pool.query('SELECT activation_unreserved_permissions($1)::text AS amount',[f.programme])).rows[0].amount;
  assert.equal(await promised(),'400');
  await assert.rejects(issueActivationInvite(f.pool,f.organizer,f.programme,{
   spendingLimit:'601',expiresAt:later(20000),allowanceExpiresAt:later(60000),offers:[{offerId:f.offer}],
  }),/allocation exceeded/);
  const subject=randomUUID(),cycleId=published.id,payload={cycleId,subject};
  const event=(eventId,customer=subject)=>sponsorIncentive(f.pool,integration.secret,{cycleId,subject:customer,activity:'invoice.reconciled',eventId},'events');
  await assert.rejects(sponsorIncentive(f.pool,integration.secret,payload,'handoff'),/award required/);
  await assert.rejects(issueSponsoredSession(f.pool,integration.secret,{subject,requestKey:randomUUID(),issue:'Skip earning'},false),/award required/);
  const first=randomUUID(),last=randomUUID();
  assert.equal((await event(first)).progress,1);
  const results=await Promise.all([event(last),event(last),event(randomUUID())]);
  assert.ok(results.every(row=>row.progress===2&&row.state==='unlocked'));
  await assert.rejects(event(first,randomUUID()),/event conflict/);
  assert.equal(await promised(),'400');
  const handoff=await sponsorIncentive(f.pool,integration.secret,payload,'handoff');
  const exchanged=await exchangeSponsoredCode(f.pool,handoff.code);
  await assert.rejects(exchangeSponsoredCode(f.pool,handoff.code),/handoff unavailable/);
  const access=await getSponsoredAccess(f.pool,exchanged.token);
  const next=await sponsorIncentive(f.pool,integration.secret,payload,'handoff');
  const resumed=await getSponsoredAccess(f.pool,(await exchangeSponsoredCode(f.pool,next.code)).token);
  assert.equal(resumed.userId,access.userId);
  assert.equal(resumed.allowanceId,access.allowanceId);
  const agreement=await authorizeCommerce(f.pool,access.userId,{
   offerId:f.offer,funding:'sponsored',cap:'105',maxFee:'5',key:randomUUID(),blockerId:access.blockerId,
  },await f.treasury.capacity(),f.queue);
  assert.equal(f.metrics().sends,0);
  await consentCommerce(f.pool,access.userId,agreement.id);
  await commitCommerceUnit(f.pool,agreement.id,f.proof(),{},f.queue);
  await tickCommerce(f.pool,agreement.id,{treasury:f.treasury,provider:()=>f.provider},f.queue);
  const {rows:[account]}=await f.pool.query('SELECT spent,reserved FROM customer_allowances WHERE id=$1',[access.allowanceId]);
  assert.deepEqual(account,{spent:'102',reserved:'0'});
  assert.equal(await promised(),'298');
  const [listed]=await listIncentiveCycles(f.pool,f.organizer,f.programme);
  assert.deepEqual([listed.label,listed.unlocked,listed.redeemed,listed.reserved,listed.spent],['Invoices reconciled',1,1,'0','102']);
  const closed=await closeIncentiveCycle(f.pool,f.organizer,f.programme,cycleId);
  assert.deepEqual(await closeIncentiveCycle(f.pool,f.organizer,f.programme,cycleId),closed);
  assert.equal(await promised(),'98');
  assert.equal((await sponsorIncentive(f.pool,integration.secret,payload,'status')).state,'unlocked');
  assert.equal((await event(randomUUID(),randomUUID())).state,'expired');
  const nextCycle=await createIncentiveCycle(f.pool,f.organizer,f.programme,{...terms,closesAt:later(200000),redeemBy:later(400000)});
  assert.notEqual(nextCycle.id,cycleId);
  assert.equal(nextCycle.integrationId,integration.id);
  await assert.rejects(sponsorIncentive(f.pool,integration.secret,{cycleId:nextCycle.id,subject,eventId:first,activity:terms.activity},'events'),/event conflict/);
 }finally{await f.cleanup();}
});

test('merchant passes bind activity and funded redemption to the signed-in customer',{skip},async()=>{
 const f=await commerceFixture('resource');
 try{
  await defineMilestone(f.pool,f.organizer,f.programme,'Complete two visits');
  const cycle=await createIncentiveCycle(f.pool,f.organizer,f.programme,{
   integration:{name:'Return visits',spendingLimit:'200',offers:[{offerId:f.offer}]},
   confirmationMode:'merchant',activity:'visit.completed',threshold:2,maxAwards:1,redeemBy:later(360000),
  });
  assert.equal(cycle.secret,undefined);
  const pass=await merchantIncentive(f.pool,f.member,cycle.id,'join');
  assert.equal((await merchantIncentive(f.pool,f.member,cycle.id,'join')).passId,pass.passId);
  const [savedPass]=await listMerchantPasses(f.pool,f.member);
  assert.equal(savedPass.passId,pass.passId);
  assert.ok(savedPass.businessName);
  await assert.rejects(listMerchantProgrammePasses(f.pool,f.member,f.programme,cycle.id),/Organizer access required/);
  const listedPasses=await listMerchantProgrammePasses(f.pool,f.organizer,f.programme,cycle.id);
  assert.equal(listedPasses.items[0].passId,pass.passId);
  assert.equal(listedPasses.items[0].customerId,undefined);
  await assert.rejects(merchantIncentive(f.pool,f.host,cycle.id,'handoff'),/cycle unavailable/);
  const confirm=(reference,actor=f.organizer,passId=pass.passId)=>merchantIncentive(f.pool,actor,cycle.id,'confirm',{reference,passId});
  await assert.rejects(confirm('Receipt A',f.member),/Organizer access required/);
  assert.equal((await confirm('Receipt A')).eventStatus,'counted');
  const duplicate=await confirm(' receipt a ');
  assert.equal(duplicate.progress,1);
  assert.equal(duplicate.alreadyCounted,true);
  const another=await merchantIncentive(f.pool,f.host,cycle.id,'join');
  await assert.rejects(confirm('Receipt A',f.organizer,another.passId),/event conflict/);
  const unlocked=await Promise.all([confirm('Receipt B'),confirm('Receipt B')]);
  assert.ok(unlocked.every(r=>r.state==='unlocked'&&r.progress===2));
  const handoff=await merchantIncentive(f.pool,f.member,cycle.id,'handoff');
  const session=await exchangeSponsoredCode(f.pool,handoff.code);
  const access=await getSponsoredAccess(f.pool,session.token);
  const agreement=await authorizeCommerce(f.pool,access.userId,{
   offerId:f.offer,funding:'sponsored',cap:'105',maxFee:'5',key:randomUUID(),blockerId:access.blockerId,
  },await f.treasury.capacity(),f.queue);
  await consentCommerce(f.pool,access.userId,agreement.id);
  await commitCommerceUnit(f.pool,agreement.id,f.proof(),{},f.queue);
  await tickCommerce(f.pool,agreement.id,{treasury:f.treasury,provider:()=>f.provider},f.queue);
  const [listed]=await listIncentiveCycles(f.pool,f.organizer,f.programme);
  assert.deepEqual([listed.unlocked,listed.redeemed,listed.reserved,listed.spent],[1,1,'0','102']);
 }finally{await f.cleanup();}
});
