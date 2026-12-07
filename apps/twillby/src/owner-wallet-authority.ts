import {timingSafeEqual} from 'node:crypto';
import type {Pool} from 'pg';
import type {TreasuryAdapter,PaymentResult,AuthorizedPayment} from './treasury.js';
import {ownerTerms,type OwnerMessageSigner,type OwnerTerms,type SignedOwnerMessage} from './owner-wallet-protocol.js';

export class OwnerWalletAuthority{
 constructor(private pool:Pool,private physicalId:string,private nodeKey:string,private genesis:string,private signer:OwnerMessageSigner,private adapter:(destination:string)=>TreasuryAdapter,private refresh:()=>Promise<unknown>,private leaseMilliseconds=5000){if(![5000,7000].includes(leaseMilliseconds))throw Error('Bounded owner consent lease required');}
 get publicKey(){return this.signer.publicKey;}
 private authorized(id:string,scope:'dispatch'|'observe'|'consent',token:string){const supplied=Buffer.from(typeof token==='string'?token:''),expected=Buffer.from(this.signer.token(id,scope));if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))throw Error('Owner capability rejected');}
 async authorize(input:OwnerTerms,confirm:boolean){
  if(confirm!==true)throw Error('Explicit owner authorization required');const terms=ownerTerms(input);if(terms.providerKey===this.nodeKey)throw Error('Choose an independent service provider');
  await this.adapter(terms.providerKey).capacity();await this.refresh();
  const client=await this.pool.connect();try{
   await client.query('BEGIN');await client.query('SELECT id FROM physical_treasury_accounts WHERE id=$1 FOR UPDATE',[this.physicalId]);
   const old=(await client.query('SELECT * FROM owner_wallet_authorizations WHERE id=$1 AND physical_account_id=$2 FOR UPDATE',[terms.id,this.physicalId])).rows[0];
   if(old){const original=this.terms(old);if(JSON.stringify(original)!==JSON.stringify(terms))throw Error('Owner authorization identifier reused');}
   else await client.query(`INSERT INTO owner_wallet_authorizations(id,physical_account_id,origin,member_id,provider_key,kind,rate_shannons,max_fee_shannons,cap_shannons,max_units,unit_seconds,expires_at,lease_until,reserved_shannons) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,now()+interval '5 seconds',$9)`,[terms.id,this.physicalId,terms.origin,terms.memberId,terms.providerKey,terms.kind,terms.rate,terms.maxFee,terms.cap,terms.maxUnits,terms.unitSeconds,terms.expiresAt]);
   await client.query('COMMIT');
   return {grant:await this.signer.message('grant',{...terms,ownerKey:this.nodeKey,genesis:this.genesis,receiptKey:this.publicKey}),consentToken:this.signer.token(terms.id,'consent'),dispatchToken:this.signer.token(terms.id,'dispatch'),observationToken:this.signer.token(terms.id,'observe')};
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 }
 private async bound(id:string){if(!(await this.pool.query('SELECT 1 FROM owner_wallet_authorizations WHERE id=$1 AND physical_account_id=$2',[id,this.physicalId])).rowCount)throw Error('Owner authorization account differs');}
 private terms(row:any):OwnerTerms{return {id:row.id,origin:row.origin,memberId:row.member_id,providerKey:row.provider_key,kind:row.kind,rate:row.rate_shannons,maxFee:row.max_fee_shannons,cap:row.cap_shannons,maxUnits:row.max_units,unitSeconds:row.unit_seconds,expiresAt:new Date(row.expires_at).toISOString()};}
 async scopedConsent(id:string,token:string){this.authorized(id,'consent',token);return this.consent(id);}
 async consent(id:string){const row=(await this.pool.query("UPDATE owner_wallet_authorizations SET state='active',lease_until=LEAST(expires_at,now()+$3::integer*interval '1 millisecond') WHERE id=$1 AND physical_account_id=$2 AND state IN ('authorized','active') AND expires_at>now() RETURNING id,lease_until",[id,this.physicalId,this.leaseMilliseconds])).rows[0];if(!row)throw Error('Owner authorization has stopped');return this.signer.message('status',{authorizationId:id,ownerKey:this.nodeKey,genesis:this.genesis,state:'active',leaseUntil:new Date(row.lease_until).toISOString()});}
 async pay(id:string,token:string,input:{id:string;sequence:number;invoice:string}){
  this.authorized(id,'dispatch',token);await this.bound(id);
  let a=(await this.pool.query('SELECT * FROM owner_wallet_authorizations WHERE id=$1',[id])).rows[0];if(!a)throw Error('Owner authorization unavailable');
  const adapter=this.adapter(a.provider_key),decoded=await adapter.decodeInvoice(input.invoice);
  if(decoded.asset!=='CKB'||decoded.amount!==a.rate_shannons||decoded.destination!==a.provider_key||decoded.description!==`Twillby ${a.kind} ${input.id}`||!/^0x[0-9a-f]{64}$/.test(decoded.paymentHash)||!Number.isFinite(Date.parse(decoded.expiresAt))||Date.parse(decoded.expiresAt)<Date.now()+5000)throw Error('Invoice violates owner authorization');
  const client=await this.pool.connect();let claimed=false;
  try{
   await client.query('BEGIN');a=(await client.query('SELECT * FROM owner_wallet_authorizations WHERE id=$1 FOR UPDATE',[id])).rows[0];
   const old=(await client.query('SELECT * FROM owner_wallet_units WHERE id=$1',[input.id])).rows[0];
   if(old){if(old.authorization_id!==id||old.invoice!==input.invoice||old.sequence!==input.sequence||old.payment_hash!==decoded.paymentHash)throw Error('Owner charge identifier reused');}
   else{
    await client.query(`INSERT INTO owner_wallet_units(id,authorization_id,sequence,invoice,payment_hash,amount_shannons,max_fee_shannons,invoice_expires_at,dispatch_before) VALUES($1,$2,$3,$4,$5,$6,$7,$8,LEAST($8::timestamptz,$9::timestamptz,now()+interval '20 seconds'))`,[input.id,id,input.sequence,input.invoice,decoded.paymentHash,a.rate_shannons,a.max_fee_shannons,decoded.expiresAt,a.expires_at]);claimed=true;
   }
   await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  if(claimed){
   const payment:AuthorizedPayment={reference:input.id,invoice:input.invoice,paymentHash:decoded.paymentHash,destination:a.provider_key,asset:'CKB',amount:a.rate_shannons,maxFee:a.max_fee_shannons,expiresAt:decoded.expiresAt};
   let result:PaymentResult;try{result=await adapter.payAuthorized(payment);}catch{result={state:'ambiguous'};}
   if(result.state==='failed'&&(result.evidence as any)?.notDispatched===true)await this.finish(input.id,result);
   else await this.pool.query("UPDATE owner_wallet_units SET state='ambiguous' WHERE id=$1 AND state='dispatching'",[input.id]);
  }
  return this.receipt(id,input.id,this.signer.token(id,'observe'));
 }
 async receipt(id:string,unitId:string,token:string,expectedHash?:string):Promise<SignedOwnerMessage>{
  this.authorized(id,'observe',token);await this.bound(id);
  const row=(await this.pool.query('SELECT u.*,a.provider_key FROM owner_wallet_units u JOIN owner_wallet_authorizations a ON a.id=u.authorization_id WHERE u.id=$1 AND a.id=$2',[unitId,id])).rows[0];
  if(!row){
   const client=await this.pool.connect();try{
    await client.query('BEGIN');const a=(await client.query('SELECT state FROM owner_wallet_authorizations WHERE id=$1 FOR UPDATE',[id])).rows[0];
    const concurrent=(await client.query('SELECT id FROM owner_wallet_units WHERE id=$1 AND authorization_id=$2',[unitId,id])).rowCount;await client.query('COMMIT');
    if(concurrent)return this.receipt(id,unitId,token,expectedHash);
    return this.signer.message('receipt',{authorizationId:id,unitId,paymentHash:expectedHash,ownerKey:this.nodeKey,genesis:this.genesis,state:a?.state==='stopped'?'failed':'absent',evidence:a?.state==='stopped'?{notDispatched:true,ownerStopped:true}:undefined,observedAt:new Date().toISOString()});
   }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  }
  if(!['settled','failed'].includes(row.state)){
   const claim=(await this.pool.query('SELECT state,dispatch_claimed_at FROM treasury_dispatch_claims WHERE source_kind=$1 AND source_id=$2',['owner_unit',unitId])).rows[0];
   if(claim?.state==='prepared'&&!claim.dispatch_claimed_at){
    // Race-safe no-send recovery. This competes with the global dispatch claim;
    // never repeat the native send when the reply/process was interrupted.
    const retired=await this.pool.query("UPDATE treasury_dispatch_claims SET state='failed' WHERE source_kind='owner_unit' AND source_id=$1 AND state='prepared' AND dispatch_claimed_at IS NULL AND dispatch_before<=now() RETURNING id",[unitId]);
    if(retired.rowCount)await this.finish(unitId,{state:'failed',evidence:{notDispatched:true,paymentHash:row.payment_hash}});
   }
   else if(claim?.state==='failed')await this.finish(unitId,{state:'failed',evidence:{authorityClaimTerminal:true,paymentHash:row.payment_hash}});
   else{const result=await this.adapter(row.provider_key).reconcile(unitId,row.payment_hash);if(['settled','failed'].includes(result.state)){
    // A fence prohibits new holds and dispatch. Existing confirmed outcomes can
    // still consume their already-backed reservations using the last baseline.
    // A failed payment needs no new liquidity observation to release its hold.
    if(result.state==='settled'&&(await this.pool.query('SELECT enabled FROM physical_treasury_accounts WHERE id=$1',[this.physicalId])).rows[0]?.enabled)await this.refresh();
    await this.finish(unitId,result);
   }}
  }
  const current=(await this.pool.query('SELECT * FROM owner_wallet_units WHERE id=$1',[unitId])).rows[0];
  return this.signer.message('receipt',{authorizationId:id,unitId,sequence:current.sequence,paymentHash:current.payment_hash,amount:current.amount_shannons,maxFee:current.max_fee_shannons,destination:row.provider_key,ownerKey:this.nodeKey,genesis:this.genesis,state:current.state,fee:current.fee_shannons,evidence:current.evidence,observedAt:new Date().toISOString()});
 }
 private async finish(unitId:string,result:PaymentResult){
  const client=await this.pool.connect();try{
   await client.query('BEGIN');const selected=(await client.query('SELECT authorization_id FROM owner_wallet_units WHERE id=$1',[unitId])).rows[0];
   const a=(await client.query('SELECT * FROM owner_wallet_authorizations WHERE id=$1 AND physical_account_id=$2 FOR UPDATE',[selected.authorization_id,this.physicalId])).rows[0];if(!a)throw Error('Owner settlement account differs');const u=(await client.query('SELECT * FROM owner_wallet_units WHERE id=$1 FOR UPDATE',[unitId])).rows[0];
   if(['settled','failed'].includes(u.state)){await client.query('COMMIT');return;}
   const fee=BigInt(result.fee??'0');if(fee<0n||fee>BigInt(u.max_fee_shannons))throw Error('Owner fee exceeds authorization');
   const budget=BigInt(u.amount_shannons)+BigInt(u.max_fee_shannons),spent=result.state==='settled'?BigInt(u.amount_shannons)+fee:0n;
   await client.query('UPDATE owner_wallet_units SET state=$2,fee_shannons=$3,evidence=$4,finalized_at=now() WHERE id=$1',[unitId,result.state,fee.toString(),JSON.stringify(result.evidence??{})]);
   await client.query('UPDATE owner_wallet_authorizations SET reserved_shannons=reserved_shannons-$2,spent_shannons=spent_shannons+$3 WHERE id=$1',[a.id,budget.toString(),spent.toString()]);
   if(a.state==='stopped'||a.authorized_units>=a.max_units||result.state==='failed')await this.stopLocked(client,a.id);
   await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 }
 private async stopLocked(client:Pick<Pool,'query'>,id:string){
  const held=(await client.query("SELECT COALESCE(SUM(amount_shannons+max_fee_shannons),0)::text AS held FROM owner_wallet_units WHERE authorization_id=$1 AND state NOT IN ('settled','failed')",[id])).rows[0].held;
  await client.query("UPDATE owner_wallet_authorizations SET state='stopped',lease_until=now(),stopped_at=COALESCE(stopped_at,now()),reserved_shannons=$2 WHERE id=$1",[id,held]);
 }
 async stop(id:string,token:string){this.authorized(id,'observe',token);const client=await this.pool.connect();try{await client.query('BEGIN');if(!(await client.query('SELECT id FROM owner_wallet_authorizations WHERE id=$1 AND physical_account_id=$2 FOR UPDATE',[id,this.physicalId])).rowCount)throw Error('Owner stop account differs');await this.stopLocked(client,id);await client.query('COMMIT');return {stopped:true};}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}}
 async reconcile(){
  const expired=(await this.pool.query("SELECT id FROM owner_wallet_authorizations WHERE physical_account_id=$1 AND ((state='active' AND lease_until<now()) OR (state='authorized' AND created_at<now()-interval '2 minutes') OR (state<>'stopped' AND expires_at<now()))",[this.physicalId])).rows;
  for(const a of expired)await this.stop(a.id,this.signer.token(a.id,'observe'));
  const units=(await this.pool.query("SELECT u.id,u.authorization_id FROM owner_wallet_units u JOIN owner_wallet_authorizations a ON a.id=u.authorization_id WHERE a.physical_account_id=$1 AND u.state NOT IN ('settled','failed') LIMIT 100",[this.physicalId])).rows;
  for(const u of units){try{await this.receipt(u.authorization_id,u.id,this.signer.token(u.authorization_id,'observe'));}catch{/* An unavailable route retains its hold; other receipts can still recover. */}}
 }
}
