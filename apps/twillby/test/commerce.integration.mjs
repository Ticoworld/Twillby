import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {AccessToken} from 'livekit-server-sdk';
import {commerceFixture} from './commerce-fixture.mjs';
import {retireCommerceOffer,expireSessionConsent,revokeCommerceSponsorship,expireCommerceSponsorship,authorizeCommerce,consentCommerce,commitCommerceUnit,bindCommerceInvoice,dispatchCommerceUnit,finalizeCommerceUnit,stopCommerce,decideReview} from '../build/commerce-engine.js';
import {tickCommerce} from '../build/commerce-worker.js';
import {LiveSessionMedia} from '../build/live-session-media.js';
const eligible=process.env.TWILLBY_TEST_DATABASE==='1'&&['twillby_asset_modes_test','twillby_asset_candidate_test','twillby_integration_test','twillby_activation_test','twillby_wo009_activation_test'].includes(process.env.PGDATABASE);
// Await the proof before crossing the engine boundary, like the HTTP caller.
async function authorize(f,key=randomUUID(),cap='315'){return authorizeCommerce(f.pool,f.member,{offerId:f.offer,funding:'sponsored',cap,maxFee:'5',key},await f.treasury.capacity(),f.queue);}
const deps=f=>({treasury:f.treasury,provider:()=>f.provider});
async function prepared(f,a){const u=await commitCommerceUnit(f.pool,a.id,f.proof(),{title:'Useful review brief',body:'An independently inspectable reproduction with clear expected behavior and a concrete verification method.'},f.queue);const invoice=await f.provider.prepare(a,u,{});return bindCommerceInvoice(f.pool,f.treasury,u.id,invoice.invoice,invoice.paymentHash);}

test('commercial cap, shared physical reservation, exact claims and repeated independently fulfilled units',{skip:!eligible},async()=>{
 const f=await commerceFixture();try{
  const key=randomUUID(),pair=await Promise.all([authorize(f,key),authorize(f,key)]);assert.equal(pair[0].id,pair[1].id);const a=pair[0];
  assert.equal((await f.pool.query('SELECT reserved FROM programmes WHERE id=$1',[f.programme])).rows[0].reserved,'315');
  await assert.rejects(f.pool.query("UPDATE commerce_offers SET state='draft' WHERE id=$1",[f.offer]),/immutable/);
  await assert.rejects(f.pool.query("UPDATE commerce_offers SET rate_shannons=1 WHERE id=$1",[f.offer]),/immutable/);
  await assert.rejects(f.pool.query("UPDATE commerce_agreements SET idempotency_key='replacement' WHERE id=$1",[a.id]),/immutable/);
  await assert.rejects(authorize(f,randomUUID(),'800'),/allocation|capacity|limit/i);
  await assert.rejects(authorizeCommerce(f.pool,f.host,{offerId:f.offer,funding:'sponsored',cap:'315',maxFee:'5',key:randomUUID()},await f.treasury.capacity(),f.queue),/another member/);
  await consentCommerce(f.pool,f.member,a.id);
  for(let index=0;index<3;index++){
   const unit=await prepared(f,a);
   await assert.rejects(f.pool.query("UPDATE commerce_units SET input='{}' WHERE id=$1",[unit.id]),/immutable/);
   await assert.rejects(f.pool.query('UPDATE programmes SET reserved=0 WHERE id=$1',[f.programme]),/do not cover/);
   await f.providerDb.query('UPDATE provider_commerce_agreements SET notes=$2 WHERE id=$1',[a.id,'Reproduced the reported behavior, compared expected and observed output, and recorded an independent verification checklist.']);
   await dispatchCommerceUnit(f.pool,f.treasury,unit.id,f.queue);
   assert.equal((await f.pool.query('SELECT state FROM treasury_dispatch_claims WHERE source_id=$1',[unit.id])).rows[0].state,'claimed');
   await tickCommerce(f.pool,a.id,deps(f),f.queue);
   await finalizeCommerceUnit(f.pool,unit.id,{state:'failed'}); // terminal replay cannot reverse settlement
   await assert.rejects(dispatchCommerceUnit(f.pool,f.treasury,unit.id,f.queue),/not dispatchable/);
  }
  assert.deepEqual((await f.pool.query('SELECT state,reserved_shannons,spent_shannons,authorized_units FROM commerce_agreements WHERE id=$1',[a.id])).rows[0],{state:'finished',reserved_shannons:'0',spent_shannons:'306',authorized_units:3});
  assert.deepEqual((await f.pool.query('SELECT reserved,spent FROM programmes WHERE id=$1',[f.programme])).rows[0],{reserved:'0',spent:'306'});
  await assert.rejects(commitCommerceUnit(f.pool,a.id,f.proof(),{},f.queue),/stopped|cap/);
  assert.equal(f.metrics().sends,3);assert.equal((await f.pool.query("SELECT count(*) FROM commerce_units WHERE agreement_id=$1 AND state='settled'",[a.id])).rows[0].count,'3');
 }finally{await f.cleanup();}
});

test('Stop serializes against new units and retains only already committed payments',{skip:!eligible},async()=>{
 const f=await commerceFixture();try{
  const a=await authorize(f);await consentCommerce(f.pool,f.member,a.id);const unit=await prepared(f,a);
  const stopped=await stopCommerce(f.pool,f.member,a.id);assert.equal(stopped.reserved_shannons,'105');assert.equal(stopped.state,'stopping');
  await assert.rejects(consentCommerce(f.pool,f.member,a.id),/stopped/);await assert.rejects(commitCommerceUnit(f.pool,a.id,f.proof(),{},f.queue),/stopped/);
  await tickCommerce(f.pool,a.id,deps(f),f.queue);await tickCommerce(f.pool,a.id,deps(f),f.queue);
  assert.equal(f.metrics().sends,1);assert.equal((await f.pool.query('SELECT state FROM commerce_units WHERE id=$1',[unit.id])).rows[0].state,'settled');
  assert.deepEqual((await f.pool.query('SELECT reserved,spent FROM programmes WHERE id=$1',[f.programme])).rows[0],{reserved:'0',spent:'102'});
 }finally{await f.cleanup();}
});

test('review requires independent Received, useful delivery and its named outcome authority; release is once',{skip:!eligible},async()=>{
 const f=await commerceFixture('review');try{
  const a=await authorize(f);await consentCommerce(f.pool,f.member,a.id);const unit=await prepared(f,a);
  const delivery={summary:'The core problem is missing boundary validation; reject malformed requests before starting the asynchronous operation.',strengths:'The reproduction is small and separates expected behavior from observed behavior.',actions:'Add a boundary test, cover the negative input case, and rerun the exact reproduction independently.',criteria:[{requirement:'Actionable steps',met:true,note:'Concrete boundary test and input-validation change provided.'},{requirement:'Verification plan',met:true,note:'Repeat both the original case and a negative-path check.'}]};
  await assert.rejects(f.service.deliver(unit.id,f.host,delivery),/not held/);
  await dispatchCommerceUnit(f.pool,f.treasury,unit.id,f.queue);await tickCommerce(f.pool,a.id,deps(f),f.queue);
  assert.equal((await f.pool.query('SELECT state FROM commerce_units WHERE id=$1',[unit.id])).rows[0].state,'held');
  await assert.rejects(f.service.decide(unit.id,undefined,'requester:'+f.member),/Invalid provider outcome/);
  await assert.rejects(f.service.decide(unit.id,'approve','requester:'+f.member),/Invalid provider outcome/);
  assert.equal(f.metrics().settlements,0);
  await assert.rejects(decideReview(f.pool,f.host,unit.id,'settle',f.queue),/authority/);
  await assert.rejects(decideReview(f.pool,f.member,unit.id,'settle',f.queue),/not eligible/);
  await f.service.deliver(unit.id,f.host,delivery);await tickCommerce(f.pool,a.id,deps(f),f.queue);
  await Promise.all([decideReview(f.pool,f.member,unit.id,'settle',f.queue),decideReview(f.pool,f.member,unit.id,'settle',f.queue)]);
  await assert.rejects(decideReview(f.pool,f.member,unit.id,'cancel',f.queue),/already decided/);
  await tickCommerce(f.pool,a.id,deps(f),f.queue);await tickCommerce(f.pool,a.id,deps(f),f.queue);await tickCommerce(f.pool,a.id,deps(f),f.queue);
  assert.equal(f.metrics().settlements,1);assert.equal(f.metrics().cancellations,0);assert.equal(f.metrics().sends,1);
  assert.equal((await f.pool.query('SELECT state FROM commerce_units WHERE id=$1',[unit.id])).rows[0].state,'settled');
 }finally{await f.cleanup();}
});

test('failed or expired review outcome cancels without preimage release and restores its reservation',{skip:!eligible},async()=>{
 const f=await commerceFixture('review');try{
  const a=await authorize(f);await consentCommerce(f.pool,f.member,a.id);const unit=await prepared(f,a);await dispatchCommerceUnit(f.pool,f.treasury,unit.id,f.queue);await tickCommerce(f.pool,a.id,deps(f),f.queue);
  await f.providerDb.query("UPDATE provider_commerce_units SET outcome_deadline=now()-interval '1 second' WHERE id=$1",[unit.id]);
  await f.service.expireReviews();await tickCommerce(f.pool,a.id,deps(f),f.queue);
  assert.equal(f.metrics().settlements,0);assert.equal(f.metrics().cancellations,1);
  assert.equal((await f.pool.query('SELECT state FROM commerce_units WHERE id=$1',[unit.id])).rows[0].state,'failed');
  assert.equal((await f.pool.query('SELECT provider_receipt FROM commerce_units WHERE id=$1',[unit.id])).rows[0].provider_receipt.state,'Cancelled');
  assert.deepEqual((await f.pool.query('SELECT reserved,spent FROM programmes WHERE id=$1',[f.programme])).rows[0],{reserved:'0',spent:'0'});
 }finally{await f.cleanup();}
});

test('cancelling a held review before delivery releases the budget and pays nothing',{skip:!eligible},async()=>{
 const f=await commerceFixture('review');try{
  const agreement=await authorize(f,randomUUID(),'105');
  await consentCommerce(f.pool,f.member,agreement.id);
  const unit=await prepared(f,agreement);
  await dispatchCommerceUnit(f.pool,f.treasury,unit.id,f.queue);
  await tickCommerce(f.pool,agreement.id,deps(f),f.queue);
  assert.equal((await f.provider.inspect(unit.id)).state,'Received');
  await decideReview(f.pool,f.member,unit.id,'cancel',f.queue);
  for(let attempt=0;attempt<3;attempt++)await tickCommerce(f.pool,agreement.id,deps(f),f.queue);
  assert.equal((await f.provider.inspect(unit.id)).state,'Cancelled');
  assert.deepEqual((await f.pool.query('SELECT reserved,spent FROM programmes WHERE id=$1',[f.programme])).rows[0],{reserved:'0',spent:'0'});
  assert.deepEqual(f.metrics(),{sends:1,settlements:0,cancellations:1});
 }finally{await f.cleanup();}
});

test('a paid guide waits for delivery and recovers without another send',{skip:!eligible},async()=>{
 const f=await commerceFixture('resource');try{
  const agreement=await authorize(f,randomUUID(),'105');
  await consentCommerce(f.pool,f.member,agreement.id);
  const unit=await prepared(f,agreement);
  await dispatchCommerceUnit(f.pool,f.treasury,unit.id,f.queue);
  const withoutDelivery={...f.provider,inspect:async id=>{
   const receipt=await f.provider.inspect(id);
   assert.equal(receipt.state,'Paid');
   return {...receipt,delivery:undefined};
  }};
  await tickCommerce(f.pool,agreement.id,{treasury:f.treasury,provider:()=>withoutDelivery},f.queue);
  assert.notEqual((await f.pool.query('SELECT state FROM commerce_units WHERE id=$1',[unit.id])).rows[0].state,'settled');
  assert.equal(f.metrics().sends,1);
  await tickCommerce(f.pool,agreement.id,deps(f),f.queue);
  assert.equal((await f.pool.query('SELECT state FROM commerce_units WHERE id=$1',[unit.id])).rows[0].state,'settled');
  assert.equal(f.metrics().sends,1);
 }finally{await f.cleanup();}
});

test('a dropped live session can be rejoined within 90 seconds, charges nothing while lapsed, then ends',{skip:!eligible},async()=>{
 const f=await commerceFixture('session','isolated-devnet',{capacity:'210'});try{
  const agreement=await authorize(f,randomUUID(),'210');
  await consentCommerce(f.pool,f.member,agreement.id);
  await f.pool.query("UPDATE commerce_agreements SET lease_until=now()-interval '10 seconds' WHERE id=$1",[agreement.id]);
  assert.equal(await expireSessionConsent(f.pool,agreement.id),undefined);
  await assert.rejects(commitCommerceUnit(f.pool,agreement.id,f.proof(),{},f.queue),/stopped/);
  const back=await consentCommerce(f.pool,f.member,agreement.id);
  assert.equal(back.state,'active');
  await f.pool.query("UPDATE commerce_agreements SET lease_until=now()-interval '91 seconds' WHERE id=$1",[agreement.id]);
  const ended=await expireSessionConsent(f.pool,agreement.id);
  assert.equal(ended.state,'finished');
  assert.equal(ended.stop_reason,'Session disconnected');
  await assert.rejects(consentCommerce(f.pool,f.member,agreement.id),/stopped/);
  assert.equal((await f.pool.query('SELECT reserved FROM programmes WHERE id=$1',[f.programme])).rows[0].reserved,'0');
 }finally{await f.cleanup();}
});

test('a service can be retired only by its expert or organizer, not while work is in progress, and keeps its history',{skip:!eligible},async()=>{
 const f=await commerceFixture('session','isolated-devnet',{capacity:'210'});try{
  const agreement=await authorize(f,randomUUID(),'210');
  await assert.rejects(retireCommerceOffer(f.pool,f.member,f.offer),/not authorized|organizer|Organizer|permission/i);
  await assert.rejects(retireCommerceOffer(f.pool,f.host,f.offer),/work in progress/);
  await stopCommerce(f.pool,f.member,agreement.id);
  assert.equal((await retireCommerceOffer(f.pool,f.host,f.offer)).state,'closed');
  assert.equal((await retireCommerceOffer(f.pool,f.host,f.offer)).state,'closed');
  await assert.rejects(authorize(f),/unavailable|published|not found|offer/i);
  assert.equal((await f.pool.query('SELECT count(*)::int AS n FROM commerce_agreements WHERE id=$1',[agreement.id])).rows[0].n,1);
 }finally{await f.cleanup();}
});

test('a session with budget for two intervals stops before a third charge',{skip:!eligible},async()=>{
 const f=await commerceFixture('session','isolated-devnet',{capacity:'210'});try{
  const agreement=await authorize(f,randomUUID(),'210');
  await consentCommerce(f.pool,f.member,agreement.id);
  for(let interval=0;interval<2;interval++){
   const unit=await prepared(f,agreement);
   await dispatchCommerceUnit(f.pool,f.treasury,unit.id,f.queue);
   await tickCommerce(f.pool,agreement.id,deps(f),f.queue);
  }
  await assert.rejects(commitCommerceUnit(f.pool,agreement.id,f.proof(),{},f.queue),/stopped|cap/);
  assert.deepEqual((await f.pool.query('SELECT reserved,spent FROM programmes WHERE id=$1',[f.programme])).rows[0],{reserved:'0',spent:'204'});
  assert.equal(f.metrics().sends,2);
 }finally{await f.cleanup();}
});

test('authenticated webhooks deduplicate, reject altered bodies, and never replace authoritative media measurement',{skip:!eligible},async(t)=>{
 const f=await commerceFixture();let eventId;
 try{
  const a=await authorize(f);await consentCommerce(f.pool,f.member,a.id);await prepared(f,a);
  const key='fixture-api-key',secret=randomBytes(32).toString('base64url'),media=new LiveSessionMedia(f.providerDb,'ws://127.0.0.1:19999',key,secret);
  await f.providerDb.query('UPDATE provider_commerce_agreements SET active_milliseconds=0 WHERE id=$1',[a.id]);eventId=randomUUID();const raw=JSON.stringify({id:eventId,event:'participant_left',createdAt:String(Math.floor(Date.now()/1000)),room:{sid:'RM_fixture',name:'twillby-'+a.id},participant:{sid:'PA_fixture',identity:f.member}});
  const token=new AccessToken(key,secret,{ttl:30});token.sha256=createHash('sha256').update(raw).digest('base64');const encoded=await token.toJwt();
  assert.deepEqual(await media.webhook(raw,encoded),{duplicate:false});assert.deepEqual(await media.webhook(raw,encoded),{duplicate:true});
  await assert.rejects(media.webhook(raw.replace('participant_left','participant_joined'),encoded));await assert.rejects(media.webhook(raw,'invalid'));
  assert.equal((await f.providerDb.query('SELECT active_milliseconds FROM provider_commerce_agreements WHERE id=$1',[a.id])).rows[0].active_milliseconds,'0');
  const first=await f.service.usage(a.id);assert.equal(first.activeMilliseconds,0);
  const sampleTime=Date.now();
  t.mock.method(Date,'now',()=>sampleTime);
  await f.providerDb.query('UPDATE provider_commerce_agreements SET last_observed_at=$2,last_connected=true WHERE id=$1',[a.id,new Date(sampleTime-1000)]);
  const second=await f.service.usage(a.id);assert.equal(second.activeMilliseconds,1000);
  await f.providerDb.query('UPDATE provider_commerce_agreements SET last_observed_at=$2 WHERE id=$1',[a.id,new Date(sampleTime-10000)]);
  const gap=await f.service.usage(a.id);assert.equal(gap.activeMilliseconds,second.activeMilliseconds,'missed snapshot intervals cannot fabricate service consumption');
  f.media.participants=async()=>[];const disconnected=await f.service.usage(a.id);assert.equal(disconnected.connected,false);
 }finally{if(eventId)await f.providerDb.query('DELETE FROM provider_media_events WHERE id=$1',[eventId]);await f.cleanup();}
});

test('lost cancellation acknowledgement preserves one outcome and retries only cancellation for the same hash',{skip:!eligible},async()=>{
 const f=await commerceFixture('review');try{
  const a=await authorize(f);await consentCommerce(f.pool,f.member,a.id);const unit=await prepared(f,a);await dispatchCommerceUnit(f.pool,f.treasury,unit.id,f.queue);await tickCommerce(f.pool,a.id,deps(f),f.queue);
  const original=f.service.rpc;let first=true;
  f.service.rpc=async(method,params)=>{if(method==='cancel_invoice'&&first){first=false;throw Error('Connection lost before cancellation');}return original(method,params);};
  await assert.rejects(f.service.decide(unit.id,'cancel','requester:'+f.member),/Connection lost/);
  assert.equal((await f.providerDb.query('SELECT decision FROM provider_commerce_units WHERE id=$1',[unit.id])).rows[0].decision,'cancel');
  await assert.rejects(f.service.decide(unit.id,'settle','requester:'+f.member),/already decided/);
  await f.service.decide(unit.id,'cancel','requester:'+f.member);await f.service.decide(unit.id,'cancel','requester:'+f.member);
  assert.equal(f.metrics().cancellations,1);assert.equal(f.metrics().settlements,0);
  const inspect=f.provider.inspect;f.provider.inspect=async id=>{const actual=await inspect(id);return {...actual,evidence:{...actual.evidence,pendingCount:1}};};
  await tickCommerce(f.pool,a.id,deps(f),f.queue);assert.equal((await f.pool.query('SELECT state FROM commerce_units WHERE id=$1',[unit.id])).rows[0].state,'held','receiver pending state prevents premature release even when payer is Failed');
  assert.equal((await f.pool.query('SELECT reserved FROM programmes WHERE id=$1',[f.programme])).rows[0].reserved,'315');f.provider.inspect=inspect;
  await tickCommerce(f.pool,a.id,deps(f),f.queue);assert.equal((await f.pool.query('SELECT reserved FROM programmes WHERE id=$1',[f.programme])).rows[0].reserved,'0');
 }finally{await f.cleanup();}
});

for(const mode of ['expired','revoked'])test(`sponsorship ${mode} rejects consent, commitment and unclaimed dispatch`,{skip:!eligible},async()=>{
 const f=await commerceFixture();try{
  const a=await authorize(f);await consentCommerce(f.pool,f.member,a.id);const unit=await prepared(f,a);
  if(mode==='expired')await f.pool.query("UPDATE commerce_sponsorships SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",[f.grant]);
  else {
   await assert.rejects(revokeCommerceSponsorship(f.pool,f.member,f.grant,f.queue),/Organizer/);
   await revokeCommerceSponsorship(f.pool,f.organizer,f.grant,f.queue);
  }
  await assert.rejects(consentCommerce(f.pool,f.member,a.id),/Sponsored service authorization/);
  await assert.rejects(commitCommerceUnit(f.pool,a.id,f.proof(),{},f.queue),/Sponsored service authorization/);
  const result=await dispatchCommerceUnit(f.pool,f.treasury,unit.id,f.queue);assert.equal(result.state,'failed');
  assert.equal(f.metrics().sends,0);
  assert.equal((await f.pool.query('SELECT count(*) FROM treasury_dispatch_claims WHERE source_id=$1',[unit.id])).rows[0].count,'0');
  assert.deepEqual((await f.pool.query('SELECT reserved,spent FROM programmes WHERE id=$1',[f.programme])).rows[0],{reserved:'0',spent:'0'});
 }finally{await f.cleanup();}
});

test('revocation retains ambiguous committed liabilities and reconciles without redispatch',{skip:!eligible},async()=>{
 const f=await commerceFixture('review');try{
  const a=await authorize(f);await consentCommerce(f.pool,f.member,a.id);const unit=await prepared(f,a);
  await dispatchCommerceUnit(f.pool,f.treasury,unit.id,f.queue);
  await revokeCommerceSponsorship(f.pool,f.organizer,f.grant,f.queue);
  assert.equal(await expireCommerceSponsorship(f.pool,a.id),true);
  assert.equal((await f.pool.query('SELECT reserved_shannons FROM commerce_agreements WHERE id=$1',[a.id])).rows[0].reserved_shannons,'105');
  assert.equal((await f.pool.query('SELECT reserved FROM commerce_sponsorships WHERE id=$1',[f.grant])).rows[0].reserved,'105');
  await tickCommerce(f.pool,a.id,deps(f),f.queue);await tickCommerce(f.pool,a.id,deps(f),f.queue);
  assert.equal(f.metrics().sends,1);
  assert.deepEqual((await f.pool.query('SELECT reserved,spent FROM programmes WHERE id=$1',[f.programme])).rows[0],{reserved:'0',spent:'0'});
 }finally{await f.cleanup();}
});

test('revocation row lock fences concurrent unit creation and dispatch',{skip:!eligible},async()=>{
 const f=await commerceFixture();let blocker;try{
  const a=await authorize(f);await consentCommerce(f.pool,f.member,a.id);const unit=await prepared(f,a);
  blocker=await f.pool.connect();await blocker.query('BEGIN');
  await blocker.query('UPDATE commerce_sponsorships SET revoked_at=clock_timestamp() WHERE id=$1',[f.grant]);
  const dispatch=dispatchCommerceUnit(f.pool,f.treasury,unit.id,f.queue);
  const commitment=assert.rejects(commitCommerceUnit(f.pool,a.id,f.proof(),{},f.queue),/Sponsored service authorization|Session authorization has stopped/);
  await blocker.query('COMMIT');
  assert.equal((await dispatch).state,'failed');await commitment;
  assert.equal(f.metrics().sends,0);
 }finally{if(blocker){await blocker.query('ROLLBACK');blocker.release();}await f.cleanup();}
});

test('enrollment binds a fresh programme to the admitted treasury and rejects substitution',{skip:!eligible},async()=>{
 const {CommunityTreasuries}=await import('../build/community-treasury.js');
 const {mkdtemp,writeFile,rm}=await import('node:fs/promises');const {tmpdir}=await import('node:os');const {join}=await import('node:path');const {createServer}=await import('node:http');
 const f=await commerceFixture(),directory=await mkdtemp(join(tmpdir(),'twillby-enrollment-'));
 const physicalIdentity=(await f.pool.query('SELECT * FROM physical_treasury_accounts WHERE id=$1',[f.physical])).rows[0];
 const server=createServer((_req,res)=>{res.setHeader('content-type','application/json');res.end(JSON.stringify({available:'1000',reserved:'0',observedAt:new Date().toISOString(),physicalId:f.physical,identity:{genesis:physicalIdentity.network_genesis,publicKey:physicalIdentity.node_public_key,asset:'CKB'}}));});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let enrolled,programme;
 try{
  const code=randomBytes(32).toString('hex'),credential=join(directory,'scoped');await writeFile(credential,randomBytes(32).toString('hex'));
  const physical=(await f.pool.query('SELECT * FROM physical_treasury_accounts WHERE id=$1',[f.physical])).rows[0];
  const route={id:'fresh-route',physicalId:f.physical,genesis:physical.network_genesis,publicKey:physical.node_public_key,gateway:'http://127.0.0.1:'+server.address().port,observerFile:credential,payerFile:credential,enrollmentHash:createHash('sha256').update(code).digest('hex'),ownerEmail:f.organizer+'@test.invalid',custody:'Owner-run native account; no browser custody'};
  const treasuries=new CommunityTreasuries(f.pool,[route]);
  await assert.rejects(treasuries.enroll(f.organizer,f.community,route.id,'wrong'),/rejected/);
  await assert.rejects(treasuries.enroll(f.member,f.community,route.id,code),/Organizer access required/);
  enrolled=await treasuries.enroll(f.organizer,f.community,route.id,code);
  assert.equal((await treasuries.enroll(f.organizer,f.community,route.id,code)).id,enrolled.id);
  programme=await treasuries.createProgramme(f.organizer,f.community,enrolled.treasury_id,'New funded programme','100');
  assert.ok(await treasuries.resolve(programme.id));
  await assert.rejects(treasuries.createProgramme(f.member,f.community,enrolled.treasury_id,'Unauthorized','100'),/required/);
  await assert.rejects(new CommunityTreasuries(f.pool,[{...route,physicalId:randomUUID()}]).resolve(programme.id),/binding/);
  await assert.rejects(f.pool.query('UPDATE programmes SET treasury_id=$2 WHERE id=$1',[programme.id,(await f.pool.query('SELECT treasury_id FROM programmes WHERE id=$1',[f.programme])).rows[0].treasury_id]),/immutable/);
 }finally{
  if(programme)await f.pool.query('DELETE FROM programmes WHERE id=$1',[programme.id]);
  if(enrolled){await f.pool.query('DELETE FROM treasury_enrollments WHERE id=$1',[enrolled.id]);await f.pool.query('DELETE FROM treasury_accounts WHERE id=$1',[enrolled.treasury_id]);}
  server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await rm(directory,{recursive:true});await f.cleanup();
 }
});

test('provider enrollment verifies transport and account, then freezes identity',{skip:!eligible},async()=>{
 const {enrollCommerceProvider}=await import('../build/provider-enrollment.js');const f=await commerceFixture();
 try{
  const transport={id:'fresh-provider',endpoint:'http://127.0.0.1:19999/'+f.profile,destination:f.destination,network:'isolated-devnet',client:{request:async(path,body)=>path==='/profile'?{destination:f.destination,network:'isolated-devnet'}:{invoice:body.description}}};
  const decoder={decodeInvoice:async invoice=>({destination:f.destination,amount:'1',asset:'CKB',description:invoice,createdAt:new Date().toISOString()})};
  await assert.rejects(enrollCommerceProvider(f.pool,f.member,transport,f.account,'Provider',decoder),/account/);
  await assert.rejects(enrollCommerceProvider(f.pool,f.host,{...transport,destination:'03'+'aa'.repeat(32)},f.account,'Provider',decoder),/identity/);
  const profile=await enrollCommerceProvider(f.pool,f.host,transport,f.account,'Provider',decoder);assert.equal(profile.id,f.profile);
  await assert.rejects(f.pool.query('UPDATE commerce_provider_profiles SET destination=$2 WHERE id=$1',[f.profile,'03'+'aa'.repeat(32)]),/immutable/);
  await assert.rejects(f.pool.query('UPDATE commerce_provider_profiles SET endpoint=$2 WHERE id=$1',[f.profile,'http://127.0.0.1:12345']),/immutable/);
 }finally{await f.pool.query('DELETE FROM commerce_provider_enrollments WHERE profile_id=$1',[f.profile]);await f.cleanup();}
});

test('provider-published resources deliver only after independent payment and reuse exact commerce claims',{skip:!eligible},async()=>{
 const f=await commerceFixture('resource');try{
  const a=await authorize(f,randomUUID(),'105');await consentCommerce(f.pool,f.member,a.id);const unit=await prepared(f,a);
  assert.equal((await f.provider.inspect(unit.id)).delivery,undefined);
  await assert.rejects(f.service.agreement({id:randomUUID(),kind:'resource',hostIdentity:f.member,memberIdentity:f.host,rate:'100',unitSeconds:5,maxUnits:1,reviewSeconds:90,authority:'requester',requirements:[],resourceId:f.resource}),/resource unavailable/);
  await dispatchCommerceUnit(f.pool,f.treasury,unit.id,f.queue);await tickCommerce(f.pool,a.id,deps(f),f.queue);
  const receipt=await f.provider.inspect(unit.id);assert.equal(receipt.state,'Paid');assert.equal(receipt.delivery.resourceId,f.resource);assert.match(receipt.delivery.markdown,/debugging checklist/);
  assert.equal(f.metrics().sends,1);assert.equal((await f.pool.query('SELECT state FROM commerce_units WHERE id=$1',[unit.id])).rows[0].state,'settled');
 }finally{await f.cleanup();}
});
