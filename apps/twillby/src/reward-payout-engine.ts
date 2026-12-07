import {randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import type {TreasuryAdapter,PaymentResult} from './treasury.js';

const MAX_SHANNONS=9223372036854775807n;
const normalizeKey=(value:string)=>value.toLowerCase().replace(/^0x/,'');
const isDecimal=(value:unknown):value is string=>typeof value==='string'&&/^(?:0|[1-9]\d*)$/.test(value);

export interface RewardPayoutEnqueuer {
  /** The durable, status-only job must be committed with the dispatch claim. */
  enqueueReward(client:PoolClient,attemptId:string):Promise<void>;
}

export type RewardPayoutState='prepared'|'dispatching'|'ambiguous'|'settled'|'failed';

function validateCapacity(capacity:{available:string;reserved:string;observedAt:string},now:number){
  const observed=Date.parse(capacity.observedAt);
  if(!isDecimal(capacity.available)||!isDecimal(capacity.reserved)||!Number.isFinite(observed)||observed>now+2000||now-observed>15000)
    throw new Error('Treasury capacity is stale or invalid');
}

function notDispatched(result:PaymentResult){
  return result.state==='failed'&&!!result.evidence&&typeof result.evidence==='object'&&
    (result.evidence as {notDispatched?:unknown}).notDispatched===true;
}

function paymentHashMatches(result:PaymentResult,paymentHash:string){
  const evidence=result.evidence;
  if(!evidence||typeof evidence!=='object')return false;
  const reported=(evidence as {paymentHash?:unknown}).paymentHash;
  return typeof reported==='string'&&reported.toLowerCase()===paymentHash.toLowerCase();
}

/**
 * Bind an approved claim to a fresh invoice signed for the member's verified account.
 * No external payment occurs here. The reward amount is already in task_reserved;
 * this transaction separately reserves the maximum allowed routing fee.
 */
export async function prepareRewardPayout(
  pool:Pool,
  treasury:TreasuryAdapter,
  memberId:string,
  rewardId:string,
  idempotencyKey:string,
  encodedInvoice:string,
  maxFeeShannons:string,
  expectedNetwork:'pudge-testnet'|'isolated-devnet'|'mainnet',
  capacity:{available:string;reserved:string;observedAt:string},
  expectedTreasuryReference:string,
  now=Date.now(),
){
  const key=idempotencyKey.trim();
  if(!key||key.length>128)throw new Error('Invalid idempotency key');
  if(!encodedInvoice||encodedInvoice.length>10000)throw new Error('Invalid invoice');
  if(!isDecimal(maxFeeShannons)||BigInt(maxFeeShannons)>MAX_SHANNONS)throw new Error('Invalid fee budget');
  validateCapacity(capacity,now);
  const maxFee=BigInt(maxFeeShannons);
  if(BigInt(capacity.available)<maxFee)throw new Error('Treasury fee capacity exceeded');

  const invoice=await treasury.decodeInvoice(encodedInvoice);
  const expiresAt=new Date(invoice.expiresAt).getTime();
  const amount=BigInt(invoice.amount);
  const destination=normalizeKey(invoice.destination);
  const paymentHash=invoice.paymentHash.toLowerCase();
  if(invoice.asset!=='CKB'||!/^([0-9a-f]{66})$/.test(destination)||!/^0x[0-9a-f]{64}$/.test(paymentHash)||
      !Number.isFinite(expiresAt)||expiresAt<=now||expiresAt>now+7*24*60*60*1000)
    throw new Error('Invoice does not meet reward payout policy');

  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const owner=await client.query(`SELECT 1 FROM member_rewards r JOIN tasks t ON t.id=r.task_id JOIN programmes p ON p.id=t.programme_id JOIN treasury_accounts ta ON ta.id=p.treasury_id WHERE r.id=$1 AND r.member_id=$2 AND ta.adapter_reference=$3`,[rewardId,memberId,expectedTreasuryReference]);
    if(!owner.rowCount)throw new Error('Verified member account or reward not found');
    const existing=await client.query(`SELECT id,reward_id,idempotency_key,receiver_invoice,payment_hash,
      amount_shannons::text,destination,max_fee_shannons::text,state
      FROM reward_payout_attempts WHERE reward_id=$1 AND idempotency_key=$2`,[rewardId,key]);
    if(existing.rowCount){
      const attempt=existing.rows[0];
      if(attempt.receiver_invoice!==encodedInvoice||attempt.payment_hash?.toLowerCase()!==paymentHash||
        attempt.amount_shannons!==invoice.amount||attempt.destination!==destination||attempt.max_fee_shannons!==maxFee.toString())
        throw new Error('Idempotency key already used for a different payout');
      await client.query('COMMIT');
      return attempt;
    }

    const selected=await client.query(`SELECT r.id AS reward_id,r.member_id,r.task_id,r.amount_shannons::text AS amount,
      r.state AS reward_state,r.member_account_id,a.id AS account_id,a.network,a.fiber_public_key,
      a.state AS account_state,a.inbound_capacity_shannons::text AS inbound_capacity,a.verified_at,
      t.state AS task_state,t.reserved_shannons::text AS task_reserved,t.programme_id,
      p.allocation::text,p.reserved::text AS programme_reserved,p.spent::text AS programme_spent,
      p.task_reserved::text AS programme_task_reserved,p.treasury_id,ta.adapter_reference
      FROM member_rewards r
      JOIN member_payment_accounts a ON a.member_id=r.member_id AND a.network=$3 AND (r.member_account_id IS NULL OR a.id=r.member_account_id) AND (r.member_account_id IS NOT NULL OR a.superseded_at IS NULL)
      JOIN tasks t ON t.id=r.task_id
      JOIN programmes p ON p.id=t.programme_id
      JOIN treasury_accounts ta ON ta.id=p.treasury_id
      WHERE r.id=$1 AND r.member_id=$2 AND a.control_verified_at IS NOT NULL
      FOR UPDATE OF p,ta,t,r,a`,[rewardId,memberId,expectedNetwork]);
    if(!selected.rowCount)throw new Error('Verified member account or reward not found');
    const row=selected.rows[0];
    const raced=await client.query(`SELECT id,reward_id,idempotency_key,receiver_invoice,payment_hash,
      amount_shannons::text,destination,max_fee_shannons::text,state
      FROM reward_payout_attempts WHERE reward_id=$1 AND idempotency_key=$2`,[rewardId,key]);
    if(raced.rowCount){
      const attempt=raced.rows[0];
      if(attempt.receiver_invoice!==encodedInvoice||attempt.payment_hash?.toLowerCase()!==paymentHash||
        attempt.amount_shannons!==invoice.amount||attempt.destination!==destination||attempt.max_fee_shannons!==maxFee.toString())
        throw new Error('Idempotency key already used for a different payout');
      await client.query('COMMIT');
      return attempt;
    }
    if(row.reward_state!=='approved_unpaid')throw new Error('Reward is not available for payout');
    if(row.account_state!=='ready'||row.network!==expectedNetwork)throw new Error('Member receiving account is not ready on this network');
    if(!row.verified_at||now-Date.parse(row.verified_at)>60_000||Date.parse(row.verified_at)>now+2_000)
      throw new Error('Member receiving capacity needs a fresh verification');
    if(BigInt(row.inbound_capacity)<amount||BigInt(row.amount)!==amount||normalizeKey(row.fiber_public_key)!==destination)
      throw new Error('Invoice does not match the member account or reward amount');
    if(row.adapter_reference==='unconfigured'||row.adapter_reference!==expectedTreasuryReference)throw new Error('Programme treasury is not connected');

    const held=await client.query(`SELECT COALESCE(SUM(reserved+task_reserved),0)::text AS total
      FROM programmes WHERE treasury_id=$1`,[row.treasury_id]);
    const limit=BigInt(capacity.available)+BigInt(capacity.reserved);
    if(BigInt(held.rows[0].total)+maxFee>limit)throw new Error('Treasury capacity exceeded');
    if(BigInt(row.programme_reserved)+BigInt(row.programme_spent)+BigInt(row.programme_task_reserved)+maxFee>BigInt(row.allocation))
      throw new Error('Programme allocation exceeded');

    const active=await client.query("SELECT 1 FROM reward_payout_attempts WHERE reward_id=$1 AND state IN ('prepared','dispatching','ambiguous') LIMIT 1",[rewardId]);
    if(active.rowCount)throw new Error('A reward payout needs reconciliation before another attempt');
    const reusedHash=await client.query('SELECT 1 FROM reward_payout_attempts WHERE payment_hash=$1 UNION ALL SELECT 1 FROM member_account_challenges WHERE proof_payment_hash=$1 LIMIT 1',[paymentHash]);
    if(reusedHash.rowCount)throw new Error('Invoice payment hash was already used');
    const attemptNumber=await client.query('SELECT COALESCE(MAX(attempt_number),0)+1 AS next FROM reward_payout_attempts WHERE reward_id=$1',[rewardId]);
    const attemptId=randomUUID(),reference=`reward:${rewardId}:${randomUUID()}`;
    await client.query('UPDATE programmes SET reserved=reserved+$1 WHERE id=$2',[maxFee.toString(),row.programme_id]);
    const inserted=await client.query(`INSERT INTO reward_payout_attempts(
      id,reward_id,attempt_number,reference,idempotency_key,receiver_invoice,payment_hash,destination,invoice_expires_at,
      amount_shannons,max_fee_shannons,state,evidence)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'prepared',$12::jsonb) RETURNING *`,[
      attemptId,rewardId,attemptNumber.rows[0].next,reference,key,encodedInvoice,paymentHash,destination,
      invoice.expiresAt,amount.toString(),maxFee.toString(),JSON.stringify({network:row.network,accountId:row.account_id}),
    ]);
    await client.query("UPDATE member_rewards SET member_account_id=$2,state='payout_pending' WHERE id=$1",[rewardId,row.account_id]);
    await client.query('COMMIT');
    return inserted.rows[0];
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}

async function finishRewardPayout(
  pool:Pool,
  attemptId:string,
  outcome:'settled'|'failed',
  fee?:bigint,
  evidence:unknown={},
){
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const selected=await client.query(`SELECT a.*,r.member_id,r.task_id,r.amount_shannons::text AS reward_amount,
      r.state AS reward_state,t.programme_id,p.community_id
      FROM reward_payout_attempts a JOIN member_rewards r ON r.id=a.reward_id
      JOIN tasks t ON t.id=r.task_id JOIN programmes p ON p.id=t.programme_id
      WHERE a.id=$1 FOR UPDATE OF p,t,r,a`,[attemptId]);
    if(!selected.rowCount)throw new Error('Reward payout not found');
    const row=selected.rows[0];
    if(row.state==='settled'||row.state==='failed'){await client.query('COMMIT');return row.state as RewardPayoutState;}
    if(!['dispatching','ambiguous'].includes(row.state))throw new Error('Reward payout is not reconcilable');
    if(outcome==='failed'){
      await client.query('UPDATE programmes SET reserved=reserved-$1 WHERE id=$2',[row.max_fee_shannons,row.programme_id]);
      await client.query("UPDATE reward_payout_attempts SET state='failed',updated_at=now(),evidence=evidence||$2::jsonb WHERE id=$1",[attemptId,JSON.stringify(evidence)]);
      await client.query("UPDATE member_rewards SET state='approved_unpaid' WHERE id=$1 AND state IN ('payout_pending','ambiguous')",[row.reward_id]);
      await client.query('COMMIT');
      return 'failed';
    }

    if(fee===undefined||fee<0n||fee>BigInt(row.max_fee_shannons)){
      await client.query("UPDATE reward_payout_attempts SET state='ambiguous',updated_at=now(),evidence=evidence||$2::jsonb WHERE id=$1",[
        attemptId,JSON.stringify({feeReviewRequired:true,observedFee:fee?.toString()??null}),
      ]);
      await client.query("UPDATE member_rewards SET state='ambiguous' WHERE id=$1 AND state='payout_pending'",[row.reward_id]);
      await client.query('COMMIT');
      return 'ambiguous';
    }

    await client.query('UPDATE programmes SET reserved=reserved-$1,task_reserved=task_reserved-$2,spent=spent+$3 WHERE id=$4',[
      row.max_fee_shannons,row.reward_amount,(BigInt(row.reward_amount)+fee).toString(),row.programme_id,
    ]);
    await client.query('UPDATE tasks SET reserved_shannons=reserved_shannons-$1,updated_at=now() WHERE id=$2',[row.reward_amount,row.task_id]);
    await client.query("UPDATE reward_payout_attempts SET state='settled',fee_shannons=$2,updated_at=now(),evidence=evidence||$3::jsonb WHERE id=$1",[
      attemptId,fee.toString(),JSON.stringify(evidence),
    ]);
    await client.query("UPDATE member_rewards SET state='paid',paid_at=now() WHERE id=$1",[row.reward_id]);
    await client.query(`INSERT INTO activity(id,community_id,actor_id,kind,details)
      VALUES($1,$2,$3,'member_reward_paid',$4::jsonb)`,[
      randomUUID(),row.community_id,row.member_id,JSON.stringify({rewardId:row.reward_id,taskId:row.task_id,
        amountShannons:row.reward_amount,feeShannons:fee.toString(),paymentHash:row.payment_hash,reference:row.reference}),
    ]);
    await client.query('COMMIT');
    return 'settled';
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}

/** Claim a prepared attempt exactly once, enqueue status recovery, then dispatch once. */
export async function dispatchRewardPayout(pool:Pool,treasury:TreasuryAdapter,attemptId:string,queue:RewardPayoutEnqueuer){
  const client=await pool.connect();
  let payment: {invoice:string;paymentHash:string;reference:string;destination:string;asset:'CKB';amount:string;maxFee:string;expiresAt:string}|undefined;
  try{
    await client.query('BEGIN');
    const selected=await client.query(`SELECT a.*,r.state AS reward_state FROM reward_payout_attempts a
      JOIN member_rewards r ON r.id=a.reward_id WHERE a.id=$1 FOR UPDATE OF a,r`,[attemptId]);
    if(!selected.rowCount)throw new Error('Reward payout not found');
    const row=selected.rows[0];
    if(row.state!=='prepared'){await client.query('COMMIT');return {state:row.state as RewardPayoutState};}
    if(row.reward_state!=='payout_pending')throw new Error('Reward payout state changed');
    await client.query("UPDATE reward_payout_attempts SET state='dispatching',updated_at=now() WHERE id=$1",[attemptId]);
    await queue.enqueueReward(client,attemptId);
    await client.query('COMMIT');
    payment={invoice:row.receiver_invoice,paymentHash:row.payment_hash,reference:row.reference,destination:row.destination,
      asset:'CKB',amount:row.amount_shannons,maxFee:row.max_fee_shannons,expiresAt:new Date(row.invoice_expires_at).toISOString()};
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  if(!payment)return {state:'dispatching' as const};

  let result:PaymentResult;
  try{result=await treasury.payAuthorized(payment);}catch{result={state:'ambiguous'};}
  if(notDispatched(result)){
    await finishRewardPayout(pool,attemptId,'failed',undefined,{notDispatched:true});
    return {state:'failed' as const};
  }
  if(result.state==='ambiguous'){
    const client=await pool.connect();
    try{
      await client.query('BEGIN');
      await client.query("UPDATE reward_payout_attempts SET state='ambiguous',updated_at=now() WHERE id=$1 AND state='dispatching'",[attemptId]);
      await client.query("UPDATE member_rewards SET state='ambiguous' WHERE id=(SELECT reward_id FROM reward_payout_attempts WHERE id=$1) AND state='payout_pending'",[attemptId]);
      await client.query('COMMIT');
    }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
    return {state:'ambiguous' as const};
  }
  return {state:'dispatching' as const};
}

/** Reconcile only the original stored hash. This method can never dispatch or retry. */
export async function reconcileRewardPayout(pool:Pool,treasury:TreasuryAdapter,attemptId:string,memberId?:string){
  const q=await pool.query(`SELECT a.id,a.reference,a.payment_hash,a.state,a.max_fee_shannons::text,r.member_id
    FROM reward_payout_attempts a JOIN member_rewards r ON r.id=a.reward_id
    WHERE a.id=$1 AND ($2::uuid IS NULL OR r.member_id=$2)`,[attemptId,memberId??null]);
  if(!q.rowCount)throw new Error('Reward payout not found');
  const attempt=q.rows[0];
  if(['settled','failed'].includes(attempt.state))return {state:attempt.state as RewardPayoutState};
  if(!['dispatching','ambiguous'].includes(attempt.state))return {state:attempt.state as RewardPayoutState};
  let result:PaymentResult;
  try{result=await treasury.reconcile(attempt.reference,attempt.payment_hash);}catch{result={state:'ambiguous'};}
  if(result.state==='failed'&&paymentHashMatches(result,attempt.payment_hash)){
    return {state:await finishRewardPayout(pool,attemptId,'failed',undefined,result.evidence)};
  }
  if(result.state==='settled'&&paymentHashMatches(result,attempt.payment_hash)){
    const fee=isDecimal(result.fee)?BigInt(result.fee):undefined;
    return {state:await finishRewardPayout(pool,attemptId,'settled',fee,result.evidence)};
  }
  if(result.state==='ambiguous'){
    await pool.query("UPDATE reward_payout_attempts SET state='ambiguous',updated_at=now() WHERE id=$1 AND state='dispatching'",[attemptId]);
    await pool.query("UPDATE member_rewards SET state='ambiguous' WHERE id=(SELECT reward_id FROM reward_payout_attempts WHERE id=$1) AND state='payout_pending'",[attemptId]);
  }
  return {state:result.state==='pending'?'dispatching':'ambiguous' as const};
}
