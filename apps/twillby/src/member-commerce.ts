import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import type {TreasuryAdapter} from './treasury.js';
import type {ReferenceProvider} from './reference-provider.js';
import type {MemberAccountObserver} from './member-account-observer.js';

export type PersonalProvider={client:ReferenceProvider;url:string;publicKey:string;price:string};

/** Creates an invoice-bound purchase. The application has no member dispatch operation. */
export async function createMemberPurchase(pool:Pool,decoder:Pick<TreasuryAdapter,'decodeInvoice'>,provider:PersonalProvider,memberId:string,offeringId:string,key:string,network:string){
  if(!key.trim()||key.length>128)throw Error('Invalid idempotency key');
  const client=await pool.connect();let order;
  try{
    await client.query('BEGIN');
    await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[memberId]);
    const existing=await client.query('SELECT * FROM member_service_orders WHERE member_id=$1 AND idempotency_key=$2',[memberId,key]);
    if(existing.rowCount){order=existing.rows[0];if(order.offering_id!==offeringId)throw Error('Purchase key already used');}
    else{
      const eligible=await client.query(`SELECT a.id FROM member_payment_accounts a WHERE a.member_id=$1 AND a.network=$2 AND a.control_verified_at IS NOT NULL AND a.state='ready'
        AND EXISTS(SELECT 1 FROM offerings o JOIN providers pr ON pr.id=o.provider_id JOIN programme_offerings po ON po.offering_id=o.id JOIN programmes p ON p.id=po.programme_id JOIN memberships m ON m.community_id=p.community_id
        WHERE o.id=$3 AND o.active AND o.asset='CKB' AND o.price=$4 AND lower(o.destination)=$5 AND pr.settlement_endpoint=$6 AND m.user_id=$1) FOR UPDATE OF a`,[memberId,network,offeringId,provider.price,provider.publicKey,provider.url]);
      if(!eligible.rowCount)throw Error('Verified account and approved personal service required');
      order=(await client.query(`INSERT INTO member_service_orders(id,member_id,account_id,offering_id,idempotency_key,amount_shannons,state) VALUES($1,$2,$3,$4,$5,$6,'awaiting_invoice') RETURNING *`,[randomUUID(),memberId,eligible.rows[0].id,offeringId,key,provider.price])).rows[0];
    }
    await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  if(order.state==='awaiting_invoice'){
    const issued=await provider.client.invoice(order.id);
    if(issued.state==='open'){
      const invoice=await decoder.decodeInvoice(issued.invoice);
      if(invoice.destination!==provider.publicKey||invoice.amount!==provider.price||invoice.asset!=='CKB'||invoice.paymentHash!==issued.paymentHash)throw Error('Personal service invoice mismatch');
      await pool.query("UPDATE member_service_orders SET invoice=$2,payment_hash=$3,state='invoice_bound',updated_at=now() WHERE id=$1 AND state='awaiting_invoice'",[order.id,issued.invoice,issued.paymentHash]);
    }
  }
  return (await pool.query('SELECT id,state,invoice,payment_hash,amount_shannons::text FROM member_service_orders WHERE id=$1',[order.id])).rows[0];
}

/** Both the member's own node and the provider must independently confirm payment. */
export async function reconcileMemberPurchase(pool:Pool,observer:MemberAccountObserver,provider:PersonalProvider,memberId:string,id:string){
  const result=await pool.query(`SELECT o.*,a.fiber_public_key FROM member_service_orders o JOIN member_payment_accounts a ON a.id=o.account_id WHERE o.id=$1 AND o.member_id=$2`,[id,memberId]);
  if(!result.rowCount)throw Error('Member purchase not found');
  const order=result.rows[0];
  if(order.state==='delivered')return {id,state:order.state,delivery:order.provider_reference,feeShannons:order.fee_shannons};
  if(!order.payment_hash)return {id,state:order.state};
  const payment=await observer.payment(order.fiber_public_key,order.payment_hash);
  if(payment.state==='failed')await pool.query("UPDATE member_service_orders SET state='failed',updated_at=now() WHERE id=$1 AND state<>'delivered'",[id]);
  if(payment.state!=='settled')return {id,state:payment.state==='failed'?'failed':'pending'};
  const receipt=await provider.client.verify(id,order.payment_hash);
  if(receipt.state!=='paid')return {id,state:'pending'};
  if(!payment.fee||!/^\d+$/.test(payment.fee))return {id,state:'pending'};
  await pool.query(`UPDATE member_service_orders SET state='delivered',fee_shannons=$2,provider_reference=$3::jsonb,updated_at=now() WHERE id=$1 AND state<>'delivered'`,[id,payment.fee,receipt.delivery]);
  return {id,state:'delivered',delivery:JSON.parse(receipt.delivery),feeShannons:payment.fee};
}
