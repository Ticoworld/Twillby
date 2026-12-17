import {createHash,createHmac} from 'node:crypto';
import {PgBoss} from 'pg-boss';
import type {Pool,PoolClient} from 'pg';
import {queueDatabase} from './queue-database.js';
import type {TreasuryAdapter,PaymentResult} from './treasury.js';
import {expireCommerceSponsorship,expireSessionConsent,retainSponsoredSession,bindCommerceInvoice,commitCommerceUnit,dispatchCommerceUnit,finalizeCommerceUnit,stopCommerce,type CommerceProvider,type CommerceQueue} from './commerce-engine.js';

export type CommerceDependencies={verifierKey?:Buffer;treasury:TreasuryAdapter;treasuryFor?:(programmeId:string)=>Promise<TreasuryAdapter>;provider:(profile:{endpoint:string;destination:string;network:string})=>CommerceProvider;personalTreasury?:(agreement:any,unit:any)=>Promise<TreasuryAdapter>;personalStop?:(agreement:any)=>Promise<void>;personalStatus?:(agreement:any,unit:any)=>Promise<PaymentResult>};
const QUEUE='twillby-commercial-reconciliation';

function reviewSecret(key:Buffer,agreement:{id:string;destination:string;settlement_asset_id:string},unit:{id:string;amount_shannons:string}){
 if(key.length!==32)throw Error('Invalid verifier release key');
 return createHmac('sha256',key).update(JSON.stringify([
  'twillby-product-review-v1',agreement.id,unit.id,agreement.destination,agreement.settlement_asset_id,unit.amount_shannons,
 ])).digest('hex');
}
const reviewHash=(secret:string)=>'0x'+createHash('sha256').update(Buffer.from(secret,'hex')).digest('hex');

export async function tickCommerce(pool:Pool,id:string,dependencies:CommerceDependencies,queue:CommerceQueue){
 let agreement=(await pool.query(`SELECT a.*,o.kind,o.host_id,o.review_seconds,o.outcome_authority,o.requirements,o.resource_id,pr.endpoint,pr.destination,pr.network FROM commerce_agreements a JOIN commerce_offers o ON o.id=a.offer_id JOIN commerce_provider_profiles pr ON pr.id=o.profile_id WHERE a.id=$1`,[id])).rows[0];
 if(!agreement)return 'finished';
 if(await expireCommerceSponsorship(pool,id))agreement=(await pool.query('SELECT a.*,o.kind,o.host_id,o.review_seconds,o.outcome_authority,o.requirements,o.resource_id,pr.endpoint,pr.destination,pr.network FROM commerce_agreements a JOIN commerce_offers o ON o.id=a.offer_id JOIN commerce_provider_profiles pr ON pr.id=o.profile_id WHERE a.id=$1',[id])).rows[0];
 const provider=dependencies.provider(agreement);
 const sponsoredTreasury=agreement.funding==='sponsored'&&dependencies.treasuryFor?await dependencies.treasuryFor(agreement.programme_id):dependencies.treasury;
 if(['finished','failed'].includes(agreement.state)){if(agreement.funding==='personal')await dependencies.personalStop?.(agreement);await provider.stop(id);return 'finished';}
 if(agreement.state==='authorized'){
  // A live room must start promptly; a review or guide waits while the customer writes up the problem. Only budget is held meanwhile.
  const startWindow=agreement.kind==='session'?120000:900000;
  if(Date.now()-new Date(agreement.created_at).getTime()>startWindow){await stopCommerce(pool,agreement.member_id,id,agreement.kind==='session'?'Session was not started':'Request was not sent in time');if(agreement.funding==='personal')await dependencies.personalStop?.(agreement);await provider.stop(id);return 'finished';}
  return 'waiting';
 }
 if(agreement.kind==='session'&&agreement.state==='active'&&new Date(agreement.lease_until).getTime()<=Date.now()){
  const stopped=await expireSessionConsent(pool,id);
  if(stopped){agreement={...agreement,...stopped};await provider.stop(id);}
 }
 const units=(await pool.query("SELECT * FROM commerce_units WHERE agreement_id=$1 AND state NOT IN ('settled','failed') ORDER BY sequence",[id])).rows;
 for(let unit of units){
  if(agreement.kind==='review'&&(unit.decision==='cancel'||agreement.state==='stopping')&&['creating','bound'].includes(unit.state)){
   try{await provider.decide(unit.id,'cancel','requester:'+agreement.member_id);}catch{}
   // The application has not committed a dispatch or created its physical
   // claim, so stopping this unit cannot leave an unobserved payment.
   await finalizeCommerceUnit(pool,unit.id,{state:'failed'});continue;
  }
  const verificationReview=agreement.outcome_authority==='product_verifier';
  if(unit.state==='creating'){
   if(Date.now()>new Date(unit.dispatch_before).getTime()){
    // No invoice binding and no dispatch transaction means no payment was sent.
    await finalizeCommerceUnit(pool,unit.id,{state:'failed'});continue;
   }
   let expectedHash:string|undefined;
   if(verificationReview){
    if(!dependencies.verifierKey)throw Error('Product verifier release unavailable');
    expectedHash=reviewHash(reviewSecret(dependencies.verifierKey,agreement,unit));
   }
   const invoice=await provider.prepare(agreement,unit,agreement,expectedHash);
   if(expectedHash&&invoice.paymentHash!==expectedHash)throw Error('Provider invoice does not use the verifier hash');
   unit=await bindCommerceInvoice(pool,sponsoredTreasury,unit.id,invoice.invoice,invoice.paymentHash);
  }
  const payer=agreement.funding==='sponsored'?sponsoredTreasury:await dependencies.personalTreasury?.(agreement,{...unit,destination:agreement.destination});
  if(unit.state==='bound'&&payer){
   if(Date.now()>=new Date(unit.dispatch_before).getTime()){await finalizeCommerceUnit(pool,unit.id,{state:'failed'});continue;}
   if(verificationReview&&(!dependencies.verifierKey||
      unit.payment_hash!==reviewHash(reviewSecret(dependencies.verifierKey,agreement,unit))))
    throw Error('Bound review invoice does not use the verifier hash');
   await dispatchCommerceUnit(pool,payer,unit.id,queue,agreement.funding);
   unit=(await pool.query('SELECT * FROM commerce_units WHERE id=$1',[unit.id])).rows[0];
   if(unit.state==='failed')continue;
  }
  const receipt=await provider.inspect(unit.id);
  if(receipt.paymentHash!==unit.payment_hash||receipt.amount!==unit.amount_shannons||(receipt.assetId??'CKB')!==agreement.settlement_asset_id||receipt.destination!==agreement.destination||receipt.currency!==(agreement.network==='isolated-devnet'?'Fibd':'Fibt'))throw Error('Independent commercial receipt mismatch');
  if(agreement.kind==='review'&&receipt.state==='Received'&&receipt.evidence.receivedAt&&receipt.evidence.outcomeDeadline){
   await pool.query("UPDATE commerce_units SET state='held',received_at=COALESCE(received_at,$2),outcome_deadline=COALESCE(outcome_deadline,$3),delivery=COALESCE($4::jsonb,delivery),provider_receipt=$5 WHERE id=$1 AND state NOT IN ('settled','failed')",[unit.id,receipt.evidence.receivedAt,receipt.evidence.outcomeDeadline,JSON.stringify(receipt.delivery??null),JSON.stringify(receipt)]);
   unit=(await pool.query('SELECT * FROM commerce_units WHERE id=$1',[unit.id])).rows[0];
   if(!unit.decision&&(agreement.state==='stopping'||Date.now()>=new Date(unit.outcome_deadline).getTime())){
    await pool.query("UPDATE commerce_units SET decision='cancel',decision_at=now() WHERE id=$1 AND decision IS NULL",[unit.id]);
    unit=(await pool.query('SELECT * FROM commerce_units WHERE id=$1',[unit.id])).rows[0];
   }
   if(unit.decision){
    let release:string|undefined;
    if(verificationReview&&unit.decision==='settle'){
     const verification=await pool.query(`SELECT 1 FROM product_verified_reviews r
      JOIN sponsor_milestone_observations m ON m.case_id=r.case_id
      WHERE r.agreement_id=$1`,[id]);
     if(!verification.rowCount||!dependencies.verifierKey)throw Error('Product verifier release unavailable');
     const secret=reviewSecret(dependencies.verifierKey,agreement,unit);
     if(reviewHash(secret)!==unit.payment_hash)throw Error('Held review does not use the verifier hash');
     release='0x'+secret;
    }
    await provider.decide(unit.id,unit.decision,agreement.outcome_authority+':'+(unit.decision_by??'deadline'),release);
   }
  }
  const sender=payer?await payer.reconcile(unit.id,unit.payment_hash):await dependencies.personalStatus?.(agreement,unit)??{state:'ambiguous' as const};
  if(sender.state==='settled'&&receipt.state==='Paid'&&receipt.delivery)await finalizeCommerceUnit(pool,unit.id,{state:'settled',fee:sender.fee,receipt});
  else if(sender.state==='failed'&&receipt.state!=='Paid'&&receipt.evidence.pendingCount===0)await finalizeCommerceUnit(pool,unit.id,{state:'failed',receipt});
 }
 agreement=(await pool.query(`SELECT a.*,o.kind,o.host_id,o.review_seconds,o.outcome_authority,o.requirements,o.resource_id,pr.endpoint,pr.destination,pr.network FROM commerce_agreements a JOIN commerce_offers o ON o.id=a.offer_id JOIN commerce_provider_profiles pr ON pr.id=o.profile_id WHERE a.id=$1`,[id])).rows[0];
 if(agreement.state==='active'&&agreement.kind==='session'&&+agreement.lease_until>Date.now()&&!(await pool.query("SELECT 1 FROM commerce_units WHERE agreement_id=$1 AND state NOT IN ('settled','failed')",[id])).rowCount){
  const proof=await provider.usage(agreement,agreement);
  if(!proof.connected&&agreement.authorized_units>0&&!await retainSponsoredSession(pool,agreement)){await stopCommerce(pool,agreement.member_id,id,'Host or participant disconnected');await provider.stop(id);}
  else if(proof.connected&&proof.activeMilliseconds>=(agreement.authorized_units+1)*agreement.unit_seconds*1000){
   try{await commitCommerceUnit(pool,id,proof,{},queue);}catch(error){if((error as Error).message!=='Session authorization has stopped')throw error;}
  }
 }
 if(['finished','failed','stopping'].includes(agreement.state)){if(agreement.funding==='personal')await dependencies.personalStop?.(agreement);await provider.stop(id);}
 return ['finished','failed'].includes(agreement.state)?'finished':'pending';
}

export async function startCommerceWorker(pool:Pool,dependencies:CommerceDependencies){
 const boss=new PgBoss({db:queueDatabase(pool),schema:'twillby_jobs',application_name:'twillby-commercial-reconciliation'});
 boss.on('error',(error)=>console.error('Commercial reconciliation needs attention',JSON.stringify({code:(error as {code?:string}).code??'unclassified'})));
 await boss.start();await boss.createQueue(QUEUE,{policy:'key_strict_fifo',retryLimit:2147483647,retryDelay:1,retryBackoff:false,expireInSeconds:60,heartbeatSeconds:10});
 const queue:CommerceQueue={enqueueCommerce:async(client:PoolClient,id:string)=>{await boss.send(QUEUE,{agreementId:id},{db:queueDatabase(client),singletonKey:id,startAfter:1});}};
 await boss.work<{agreementId:string}>(QUEUE,{batchSize:1,localConcurrency:20,pollingIntervalSeconds:1},async jobs=>{
  for(const job of jobs)if(await tickCommerce(pool,job.data.agreementId,dependencies,queue)!=='finished')throw Error('Commercial session remains active or pending');
 });
 const pending=(await pool.query("SELECT id FROM commerce_agreements WHERE state IN ('authorized','active','stopping')")).rows;
 for(const row of pending)await boss.send(QUEUE,{agreementId:row.id},{singletonKey:row.id,startAfter:1});
 return {...queue,stop:()=>boss.stop()};
}
