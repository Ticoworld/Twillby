import {randomBytes,randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import type {TreasuryAdapter} from './treasury.js';
import type {MemberAccountObserver} from './member-account-observer.js';

export type AccountNetwork='isolated-devnet'|'pudge-testnet';

export async function confirmExternalClosure(pool:Pool,observer:MemberAccountObserver,memberId:string,network:AccountNetwork){
  const result=await pool.query("SELECT id,fiber_public_key FROM member_payment_accounts WHERE member_id=$1 AND network=$2 AND account_kind='external_fiber' AND control_verified_at IS NOT NULL ORDER BY (state='closed'),updated_at DESC LIMIT 1",[memberId,network]);
  if(!result.rowCount)throw Error('Verified external account not found');
  const account=result.rows[0],exit=await observer.exit(account.fiber_public_key);
  await pool.query("UPDATE member_payment_accounts SET state='closed',inbound_capacity_shannons=0,verified_at=now(),verification_evidence=verification_evidence||$2::jsonb,updated_at=now() WHERE id=$1",[account.id,JSON.stringify({closure:exit,receivingReadiness:'closed'})]);
  return {state:'closed',...exit};
}

export async function refreshExternalAccount(pool:Pool,observer:MemberAccountObserver,memberId:string,network:AccountNetwork){
  const selected=await pool.query("SELECT id,fiber_public_key FROM member_payment_accounts WHERE member_id=$1 AND network=$2 AND account_kind IN ('external_fiber','hosted_browser') AND superseded_at IS NULL AND control_verified_at IS NOT NULL AND state<>'closed'",[memberId,network]);
  if(!selected.rowCount)throw Error('Verified external account not found');
  const account=selected.rows[0];
  const observation=await observer.observe(account.fiber_public_key);
  if(observation.network!==network||observation.publicKey!==account.fiber_public_key||!Number.isFinite(Date.parse(observation.observedAt))||Date.parse(observation.observedAt)>Date.now()+2000||Date.now()-Date.parse(observation.observedAt)>15000)throw Error('External account observation is invalid');
  const result=await pool.query(`UPDATE member_payment_accounts SET state=CASE WHEN $2::bigint>0 THEN 'ready' ELSE 'provisioning' END,
    inbound_capacity_shannons=$2,verified_at=$3,verification_evidence=verification_evidence||$4::jsonb,updated_at=now()
    WHERE id=$1 AND state<>'closed' RETURNING id,state`,[account.id,observation.inboundShannons,observation.observedAt,JSON.stringify({independentObservation:observation,receivingReadiness:BigInt(observation.inboundShannons)>0n?'verified':'unavailable'})]);
  return {...result.rows[0],inboundCapacityShannons:observation.inboundShannons,observedLocalShannons:observation.localShannons,observedAt:observation.observedAt};
}

/** A signed challenge invoice proves control, never liquidity or receipt. It is never paid. */
export async function createAccountChallenge(pool:Pool,memberId:string,network:AccountNetwork,destination:string,origin:string){
  const key=destination.toLowerCase().replace(/^0x/,'');
  if(!/^(02|03)[0-9a-f]{64}$/.test(key))throw Error('Invalid account public key');
  const site=new URL(origin).origin;
  const id=randomUUID();
  const description=`Twillby account connection v1 | ${site} | ${network} | ${memberId} | ${id} | ${randomBytes(32).toString('hex')}`;
  const result=await pool.query(`INSERT INTO member_account_challenges(id,member_id,network,destination,description,expires_at)
    VALUES($1,$2,$3,$4,$5,now()+interval '10 minutes') RETURNING id,description,expires_at`,[id,memberId,network,key,description]);
  return {...result.rows[0],network,destination:key,amountShannons:'1',purpose:'Control proof only. Do not pay this invoice.'};
}

export async function connectExternalAccount(pool:Pool,decoder:Pick<TreasuryAdapter,'decodeInvoice'>,memberId:string,challengeId:string,encodedInvoice:string,network:AccountNetwork){
  const invoice=await decoder.decodeInvoice(encodedInvoice);
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const result=await client.query(`SELECT * FROM member_account_challenges WHERE id=$1 AND member_id=$2 FOR UPDATE`,[challengeId,memberId]);
    const challenge=result.rows[0];
    if(!challenge||challenge.consumed_at||new Date(challenge.expires_at).getTime()<=Date.now())throw Error('Account challenge expired or unavailable');
    if(challenge.network!==network||invoice.destination.toLowerCase().replace(/^0x/,'')!==challenge.destination||
      invoice.description!==challenge.description||invoice.amount!=='1'||invoice.asset!=='CKB'||
      !invoice.createdAt||!Number.isFinite(Date.parse(invoice.createdAt))||Date.parse(invoice.createdAt)<Date.parse(challenge.created_at)-2000||
      Date.parse(invoice.createdAt)>Date.now()+2000)
      throw Error('Signed invoice does not match the account challenge');
    // Never replace an existing financial identity, even if the new proof is valid.
    const existing=await client.query("SELECT id,fiber_public_key FROM member_payment_accounts WHERE member_id=$1 AND network=$2 AND (to_jsonb(member_payment_accounts)->>'superseded_at') IS NULL FOR UPDATE",[memberId,network]);
    if(existing.rowCount)throw Error('An account is already connected on this network');
    const id=randomUUID();
    await client.query(`INSERT INTO member_payment_accounts(id,member_id,network,fiber_public_key,state,account_kind,control_verified_at,verification_evidence)
      VALUES($1,$2,$3,$4,'provisioning','external_fiber',now(),$5::jsonb)`,[
      id,memberId,network,challenge.destination,JSON.stringify({controlProof:'signed-invoice-challenge-v1',challengeId,proofPaymentHash:invoice.paymentHash,receivingReadiness:'not-verified',custody:'External account operator controls signing, recovery and withdrawal. Twillby does not hold its keys.'}),
    ]);
    await client.query('UPDATE member_account_challenges SET consumed_at=now(),proof_payment_hash=$2 WHERE id=$1',[challengeId,invoice.paymentHash]);
    await client.query('COMMIT');
    return {id,state:'provisioning',accountKind:'external_fiber',controlVerified:true,receivingReady:false};
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
