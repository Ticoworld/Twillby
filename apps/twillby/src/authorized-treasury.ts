import type {Pool} from 'pg';
import type {TreasuryAdapter,AuthorizedPayment,PaymentResult} from './treasury.js';
import {assertTreasuryAdmission,type PhysicalTreasuryIdentity} from './treasury-admission.js';

/** One authoritative ledger and one durable network-dispatch claim per hash.
 * Read-only reconciliation remains available when admission is fenced.
 */
export class AuthorizedTreasury implements TreasuryAdapter {
 constructor(private base:TreasuryAdapter,private ledger:Pool,private registry:Pick<Pool,'query'>,private identity:PhysicalTreasuryIdentity,private physicalId:string){}
 decodeInvoice(invoice:string){return this.base.decodeInvoice(invoice);}
 async capacity(destination?:string){await assertTreasuryAdmission(this.registry,this.ledger,this.identity);return this.base.capacity(destination);}
 async payAuthorized(input:AuthorizedPayment):Promise<PaymentResult>{
  if(input.asset!==this.identity.asset)return {state:'ambiguous',evidence:{paymentHash:input.paymentHash}};
  const values=[this.physicalId,input.reference,input.paymentHash.toLowerCase(),input.invoice,input.destination.toLowerCase().replace(/^0x/,''),input.amount,input.maxFee,input.expiresAt];
  const exact=`physical_account_id=$1 AND reference=$2 AND payment_hash=$3 AND invoice=$4 AND destination=$5 AND amount=$6 AND max_fee=$7 AND date_trunc('milliseconds',authorization_expires_at)=$8::timestamptz AND state='prepared' AND dispatch_claimed_at IS NULL`;
  try{await assertTreasuryAdmission(this.registry,this.ledger,this.identity);}catch{
   // Atomically retire only an unclaimed exact authorization. A duplicate or
   // concurrent already-dispatched request must never receive release evidence.
   const retired=await this.ledger.query(`UPDATE treasury_dispatch_claims SET state='failed' WHERE ${exact} RETURNING id`,values);
   return retired.rowCount?{state:'failed',evidence:{notDispatched:true,authorityRejected:true}}:{state:'ambiguous',evidence:{paymentHash:input.paymentHash}};
  }
  const claim=await this.ledger.query(`UPDATE treasury_dispatch_claims SET state='claimed',dispatch_claimed_at=now()
   WHERE ${exact}
     AND (dispatch_before IS NULL OR dispatch_before>now())
     AND EXISTS(SELECT 1 FROM physical_treasury_accounts WHERE id=$1 AND enabled AND network_genesis=$9 AND node_public_key=$10 AND asset=$11)
     RETURNING id`,[
   ...values,
   this.identity.genesis,this.identity.publicKey.toLowerCase().replace(/^0x/,''),input.asset,
  ]);
  if(!claim.rowCount)return {state:'ambiguous',evidence:{paymentHash:input.paymentHash,dispatchClaimUnavailable:true}};
  let result:PaymentResult;try{result=await this.base.payAuthorized(input);}catch{return {state:'ambiguous',evidence:{paymentHash:input.paymentHash}};}
  if(result.state==='failed'&&(result.evidence as {notDispatched?:boolean})?.notDispatched===true)await this.ledger.query("UPDATE treasury_dispatch_claims SET state='failed' WHERE id=$1 AND state='claimed'",[claim.rows[0].id]);
  return result;
 }
 async reconcile(reference:string,paymentHash:string){
  const result=await this.base.reconcile(reference,paymentHash);
  const evidence=result.evidence as {paymentHash?:string}|undefined;
  if(['settled','failed'].includes(result.state)&&evidence?.paymentHash?.toLowerCase()===paymentHash.toLowerCase()){
   const modern=(await this.ledger.query("SELECT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='treasury_dispatch_claims'::regclass AND attname='settled_fee' AND NOT attisdropped) AS enabled")).rows[0].enabled;
   if(modern){
    if(result.state==='settled'&&(typeof result.fee!=='string'||!/^(0|[1-9]\d*)$/.test(result.fee)))return {state:'ambiguous' as const,evidence:{paymentHash}};
    await this.ledger.query("UPDATE treasury_dispatch_claims SET state=$4,settled_fee=$5 WHERE physical_account_id=$1 AND reference=$2 AND payment_hash=$3 AND (state='claimed' OR (state='settled' AND $4='settled' AND settled_fee IS NULL))",[this.physicalId,reference,paymentHash.toLowerCase(),result.state,result.state==='settled'?result.fee:null]);
   }
   else await this.ledger.query("UPDATE treasury_dispatch_claims SET state=$4 WHERE physical_account_id=$1 AND reference=$2 AND payment_hash=$3 AND state='claimed'",[this.physicalId,reference,paymentHash.toLowerCase(),result.state]);
  }
  return result;
 }
}
