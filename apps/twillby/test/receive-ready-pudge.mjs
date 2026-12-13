import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import express from 'express';
import {openVerifier,fiberClient,sponsorClient} from '../../../examples/receive-ready/verifier.mjs';
import {commerceFixture} from './commerce-fixture.mjs';
import {defineMilestone} from '../build/activation-outcomes.js';
import {createSponsorIntegration,issueSponsoredSession,sponsorHandoff,recordSponsorMilestone} from '../build/customer-activation.js';
import {NativeFiberTreasury} from '../build/native-treasury.js';
import {authorizeCommerce,consentCommerce,commitCommerceUnit,getCommerceAgreement} from '../build/commerce-engine.js';
import {tickCommerce} from '../build/commerce-worker.js';
import {getSponsoredAccess,sponsoredCustomerReceipt,exchangeSponsoredCode} from '../build/sponsored-session-store.js';

assert.equal(process.env.TWILLBY_TEST_DATABASE,'1');
assert.equal(process.env.PGDATABASE,'twillby_activation_test');
assert.equal(process.env.PGHOST,'127.0.0.1');
const dir=await mkdtemp(join(tmpdir(),'receive-ready-native-'));
const verifierRpc=fiberClient(process.env.RR_VERIFIER_RPC);
const expertUrl=process.env.RR_EXPERT_RPC;
const rate=process.env.RR_REVIEW_RATE;
let nativeRoute;
if(expertUrl) {
 const expert=fiberClient(expertUrl);
 const [provider,payer,{channels}]=await Promise.all([expert('node_info'),verifierRpc('node_info'),verifierRpc('list_channels',[{}])]);
 const channel=channels.find(item=>item.pubkey===provider.pubkey&&item.state.state_name==='ChannelReady');
 assert.ok(channel);
 assert.equal(provider.chain_hash,payer.chain_hash);
 const min=BigInt(rate)*20n;
 if(BigInt(channel.local_balance)<min){
  const invoice=await verifierRpc('new_invoice',[{currency:'Fibt',amount:'0x'+min.toString(16),description:'Isolated expert route liquidity',expiry:'0x384'}]);
  const payment=await expert('send_payment',[{invoice:invoice.invoice_address,max_fee_amount:'0x0',keysend:false,allow_self_payment:false}]);
  for(let n=0;n<20;n++){
   if((await verifierRpc('get_invoice',[{payment_hash:payment.payment_hash}])).status==='Paid')break;
   await delay(500);
  }
  assert.equal((await verifierRpc('get_invoice',[{payment_hash:payment.payment_hash}])).status,'Paid');
 }
 nativeRoute={destination:provider.pubkey,payerKey:payer.pubkey,providerRpc:expert,genesis:payer.chain_hash,
  treasury:new NativeFiberTreasury(verifierRpc,channel.channel_id,provider.pubkey,async()=> '0','Fibt')};
}
const fixture=await commerceFixture(expertUrl?'review':'session','pudge-testnet',expertUrl?{
 authority:'product_verifier',nativeRoute,rate,capacity:(BigInt(rate)*10n).toString(),reviewSeconds:300,
}:{});
const app=express();
app.use(express.json());
const server=app.listen(0,'127.0.0.1');
await once(server,'listening');
const origin='http://127.0.0.1:'+server.address().port;
process.env.TWILLBY_ORIGIN=origin;
process.env.TWILLBY_HANDOFF_SIGNING_KEY=randomBytes(32).toString('base64url');
const ports=process.env.RR_CUSTOMER_RPC.split(',');
if(expertUrl)assert.ok(ports.every(url=>url!==expertUrl));
const amount=process.env.RR_PROBE_AMOUNT;
const settings={twillbyOrigin:origin,issue:'Qualify sending and receiving Pudge payments',outboundAmount:amount,inboundAmount:amount,maxFee:'0',invoiceSeconds:900,...(expertUrl?{purpose:'product_review'}:{})};
let verifier;
try {
 await defineMilestone(fixture.pool,fixture.organizer,fixture.programme,settings.issue);
 const integration=await createSponsorIntegration(fixture.pool,fixture.organizer,fixture.programme,
  {name:'Receive-ready qualification',spendingLimit:expertUrl?rate:'500',offers:[{offerId:fixture.offer}]});
 const received=[];
 app.post('/api/sponsor-integrations/:kind{/:action}',async(req,res)=>{
  if(req.get('authorization')!=='Bearer '+integration.secret)return res.sendStatus(401);
  try {
   if(req.params.kind==='session'){
    const session=await issueSponsoredSession(fixture.pool,integration.secret,req.body,false);
    return res.json({caseId:session.caseId,expiresAt:session.expiresAt,url:origin+'/app/sponsored#handoff='+session.code});
   }
   if(req.params.action==='status')return res.json(await sponsorHandoff(fixture.pool,integration.secret,req.body.requestKey,true));
   if(req.params.action==='milestone'){
    const result=await recordSponsorMilestone(fixture.pool,integration.secret,req.body,fixture.queue);
    received.push(req.body);
    return res.json(result);
   }
   return res.sendStatus(404);
  } catch(error) { return res.status(409).json({error:error.message}); }
 });
 const sponsor=sponsorClient(origin,integration.secret);
 const reopen=()=>openVerifier({rpc:verifierRpc,sponsor,settings,database:join(dir,'cases.sqlite')});
 const records=[];
 for(const url of ports){
  const customer=fiberClient(url);
  const node=await customer('node_info');
  verifier=await reopen();
  const terms=await verifier.start(node.pubkey);
  const session=await verifier.handoff(terms.requestKey);
  const access=await exchangeSponsoredCode(fixture.pool,new URL(session.url).hash.slice('#handoff='.length));
  const scope=await getSponsoredAccess(fixture.pool,access.token);
  assert.ok(scope);
  let agreement;
  const unit=async ()=>(await fixture.pool.query('SELECT * FROM commerce_units WHERE agreement_id=$1',[agreement.id])).rows[0];
  const tick=()=>tickCommerce(fixture.pool,agreement.id,{verifierKey:fixture.verifierKey,treasury:fixture.treasury,provider:()=>fixture.provider},fixture.queue);
  const waitForUnit=async state=>{
   for(let n=0;n<40;n++){
    await tick();
    const row=await unit();
    if(row.state===state)return row;
    assert.notEqual(row.state,'failed');
    await delay(500);
   }
   throw Error('Commerce unit did not reach '+state);
  };
  if(expertUrl){
   agreement=await authorizeCommerce(fixture.pool,scope.userId,{verificationReviewEnabled:true,offerId:fixture.offer,funding:'sponsored',cap:rate,maxFee:'0',key:randomBytes(32).toString('hex'),blockerId:scope.blockerId},await fixture.treasury.capacity(),fixture.queue);
   await consentCommerce(fixture.pool,scope.userId,agreement.id);
   await commitCommerceUnit(fixture.pool,agreement.id,{id:'review:'+agreement.id,observedAt:new Date().toISOString(),activeMilliseconds:0,connected:true,evidence:{source:'Explicit funded review request'}},{
    title:'Fiber receiving review',kind:'learning',body:'Review both peer balances and the channel state before paying the challenge invoice.',question:'How can I establish inbound funding for my node?',
   },fixture.queue);
   const held=await waitForUnit('held');
   assert.equal((await nativeRoute.providerRpc('get_invoice',[{payment_hash:held.payment_hash}])).status,'Received');
   await fixture.service.deliver(held.id,fixture.host,{
    acceptsOutcomeTerms:true,summary:'The channel is ready and initially has one-sided spendable liquidity.',
    strengths:'The customer keeps independent control of the signing keys.',
    actions:'Pay the challenge invoice first, then issue a signed receiving invoice with the case challenge and exact amount.',
    criteria:['Actionable steps','Verification plan'].map(requirement=>({requirement,met:true,note:'Use the latest channel balances and independently observe both native payment states.'})),
   });
   await tick();
   assert.equal((await unit()).decision,null);
   assert.equal((await getCommerceAgreement(fixture.pool,fixture.host,agreement.id)).blocker.verified_milestone,null);
  }
  const out=await customer('send_payment',[{invoice:terms.outboundInvoice,max_fee_amount:'0x0',keysend:false,allow_self_payment:false}]);
  let outbound;
  for(let n=0;n<20;n++){
   outbound=await customer('get_payment',[{payment_hash:out.payment_hash}]);
   if(outbound.status==='Success'||outbound.status==='Failed')break;
   await delay(500);
  }
  assert.equal(outbound.status,'Success');
  let outboundInvoice;
  for(let n=0;n<20;n++){
   outboundInvoice=await verifierRpc('get_invoice',[{payment_hash:out.payment_hash}]);
   if(outboundInvoice.status==='Paid')break;
   await delay(500);
  }
  assert.equal(outboundInvoice.status,'Paid');
  const invoice=await customer('new_invoice',[{currency:'Fibt',amount:'0x'+BigInt(amount).toString(16),description:terms.inboundDescription,expiry:'0x384',hash_algorithm:'sha256'}]);
  await assert.rejects(verifier.verify(terms.requestKey,terms.outboundInvoice),{code:'unrelated_invoice'});
  let receipt;
  try { receipt=await verifier.verify(terms.requestKey,invoice.invoice_address); }
  catch(error){ if(error.code!=='payment_pending')throw error; }
  verifier.close();
  verifier=await reopen();
  for(let n=0;!receipt&&n<20;n++){
   try{receipt=await verifier.verify(terms.requestKey);}
   catch(error){if(error.code!=='payment_pending')throw error;await delay(500);}
  }
  assert.ok(receipt);
  const observation=JSON.parse(receipt.evidence);
  let receiver;
  for(let n=0;n<20;n++){
   receiver=await customer('get_invoice',[{payment_hash:observation.inboundHash}]);
   if(receiver.status==='Paid')break;
   await delay(500);
  }
  assert.equal(receiver.status,'Paid');
  assert.equal(receipt.case_id,session.caseId);
  assert.equal(observation.outboundHash,outbound.payment_hash);
  const callback=received.at(-1);
  const [first,second]=await Promise.all([sponsor('handoff/milestone',callback),sponsor('handoff/milestone',callback)]);
  assert.deepEqual(first,second);
  await assert.rejects(sponsor('handoff/milestone',{...callback,evidence:'Unrelated evidence for the same case'}),{code:'twillby_rejected_409'});
  let payout;
  if(expertUrl){
   const settled=await waitForUnit('settled');
   const agreementDetail=await getCommerceAgreement(fixture.pool,fixture.host,agreement.id);
   assert.ok(agreementDetail.blocker.verified_milestone);
   const [recipient,payer,budget,customerReceipt]=await Promise.all([
    nativeRoute.providerRpc('get_invoice',[{payment_hash:settled.payment_hash}]),
    verifierRpc('get_payment',[{payment_hash:settled.payment_hash}]),
    fixture.pool.query('SELECT spent::text,reserved::text FROM programmes WHERE id=$1',[fixture.programme]),
    sponsoredCustomerReceipt(fixture.pool,scope),
   ]);
   assert.equal(recipient.status,'Paid');
   assert.equal(payer.status,'Success');
   assert.equal(customerReceipt.providerPrincipalUnits,rate);
   assert.equal(customerReceipt.sponsorExpenditureUnits,rate);
   assert.equal(customerReceipt.routingFeeUnits,'0');
   assert.equal(budget.rows[0].reserved,'0');
   assert.equal(budget.rows[0].spent,rate);
   payout={hash:settled.payment_hash,payer:payer.status,recipient:recipient.status,receipt:customerReceipt,budget:budget.rows[0]};
  }
  records.push({caseId:receipt.case_id,eventId:receipt.event_id,observedAt:receipt.observed_at,...observation,customerInvoice:receiver.status,outboundPayer:outbound.status,outboundFee:BigInt(outbound.fee).toString(),payout});
  verifier.close();
  verifier=undefined;
 }
 const count=(await fixture.pool.query('SELECT count(*)::int AS count FROM sponsor_milestone_observations WHERE case_id=ANY($1::uuid[])',[records.map(record=>record.caseId)])).rows[0].count;
 assert.equal(count,records.length);
 await writeFile(process.env.RR_EVIDENCE_FILE,JSON.stringify({qualification:'Native Pudge customer transactions and real Twillby activation functions on disposable PostgreSQL with fixture programme and HTTP adapter',milestoneCount:count,records},null,2)+'\n',{flag:'wx'});
 console.log('Qualified native settlement and Twillby milestones for '+records.length+' cases.');
} finally {
 verifier?.close();
 await new Promise(resolve=>server.close(resolve));
 await fixture.pool.query('DELETE FROM product_verified_reviews WHERE agreement_id IN (SELECT id FROM commerce_agreements WHERE programme_id=$1)',[fixture.programme]);
 await fixture.cleanup();
 await rm(dir,{recursive:true,force:true});
}
