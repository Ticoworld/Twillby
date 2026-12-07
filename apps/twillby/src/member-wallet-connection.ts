import {randomUUID,randomBytes} from 'node:crypto';
import type {Pool} from 'pg';
import type {TreasuryAdapter} from './treasury.js';
import {OwnerWalletClient} from './owner-wallet-client.js';
import type {SignedOwnerMessage,OwnerTerms} from './owner-wallet-protocol.js';

export async function walletConnectionChallenge(pool:Pool,member:string,network:string,origin:string,input:{destination:string;receiptKey:string;endpoint:string},allowedEndpoints:string[]){
 if(!allowedEndpoints.includes(input.endpoint)||!/^(02|03)[0-9a-f]{64}$/.test(input.destination)||!/^[A-Za-z0-9_-]{59}$/.test(input.receiptKey))throw Error('Approved owner authority required');
 const id=randomUUID(),description=`Twillby owner authority v1 | ${origin} | ${network} | ${member} | ${input.destination} | ${input.receiptKey} | ${input.endpoint} | ${id} | ${randomBytes(16).toString('hex')}`;
 await pool.query('INSERT INTO member_wallet_challenges(id,member_id,network,destination,receipt_key,endpoint,description,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval \'10 minutes\')',[id,member,network,input.destination,input.receiptKey,input.endpoint,description]);
 return {id,description,amountShannons:'1',purpose:'Signed control proof only. Never pay this invoice.'};
}
export async function connectOwnerWallet(pool:Pool,decoder:Pick<TreasuryAdapter,'decodeInvoice'>,member:string,challengeId:string,invoice:string,browserEndpoint?:string){
 const proof=await decoder.decodeInvoice(invoice),client=await pool.connect();try{
  await client.query('BEGIN');await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[member]);
  const c=(await client.query('SELECT * FROM member_wallet_challenges WHERE id=$1 AND member_id=$2 FOR UPDATE',[challengeId,member])).rows[0];
  if(!c||c.consumed_at||Date.parse(c.expires_at)<=Date.now()||proof.description!==c.description||proof.destination!==c.destination||proof.asset!=='CKB'||proof.amount!=='1'||!proof.createdAt||Date.parse(proof.createdAt)>Date.now()+2000||Date.parse(proof.createdAt)<Date.now()-600000)throw Error('Wallet control proof does not match');
  let account=(await client.query('SELECT * FROM member_payment_accounts WHERE member_id=$1 AND network=$2 AND superseded_at IS NULL FOR UPDATE',[member,c.network])).rows[0];
  if(account?.fiber_public_key!==c.destination&&account?.state==='closed'){await client.query('UPDATE member_payment_accounts SET superseded_at=now() WHERE id=$1',[account.id]);account=undefined;}
  if(account&&(account.state==='closed'||account.fiber_public_key!==c.destination||!account.control_verified_at))throw Error('Existing active account identity differs');
  if(account?.account_kind==='hosted_browser'){
   const browser=(await client.query('SELECT receipt_key FROM browser_member_connections WHERE account_id=$1 AND member_id=$2',[account.id,member])).rows[0];
   if(!browserEndpoint||c.endpoint!==browserEndpoint||!browser||browser.receipt_key!==c.receipt_key)throw Error('Browser owner connection differs from the admitted member receipt key');
  }
  if(!account){account=(await client.query(`INSERT INTO member_payment_accounts(id,member_id,network,fiber_public_key,state,account_kind,control_verified_at,verification_evidence) VALUES($1,$2,$3,$4,'provisioning','external_fiber',now(),$5) RETURNING *`,[randomUUID(),member,c.network,c.destination,JSON.stringify({controlProof:'signed-owner-authority-binding-v1',challengeId,proofPaymentHash:proof.paymentHash,custody:'External owner operates native signer, bounded payment authority and recovery. Not a browser-held signer.',receivingReadiness:'not-independently-qualified'})])).rows[0];}
  const previous=(await client.query('SELECT * FROM member_wallet_connections WHERE account_id=$1',[account.id])).rows[0];if(previous)throw Error('Owner authority already connected; preserve its identity');
  const connection=(await client.query('INSERT INTO member_wallet_connections(id,account_id,endpoint,receipt_key,challenge_id) VALUES($1,$2,$3,$4,$5) RETURNING id,account_id,endpoint,receipt_key',[randomUUID(),account.id,c.endpoint,c.receipt_key,c.id])).rows[0];
  await client.query('UPDATE member_wallet_challenges SET consumed_at=now() WHERE id=$1',[c.id]);await client.query('COMMIT');return {...connection,publicKey:c.destination,network:c.network,receivingReady:account.state==='ready'};
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
export async function attachOwnerGrant(pool:Pool,member:string,agreementId:string,input:{grant:SignedOwnerMessage;dispatchToken:string;observationToken:string},origin:string,genesis:string){
 const client=await pool.connect();try{
  await client.query('BEGIN');const row=(await client.query(`SELECT a.*,o.kind,pr.destination,c.id AS connection_id,c.endpoint,c.receipt_key,m.fiber_public_key FROM commerce_agreements a JOIN commerce_offers o ON o.id=a.offer_id JOIN commerce_provider_profiles pr ON pr.id=o.profile_id JOIN member_payment_accounts m ON m.id=a.member_account_id JOIN member_wallet_connections c ON c.account_id=m.id WHERE a.id=$1 AND a.member_id=$2 AND a.funding='personal' AND a.state='authorized' AND c.revoked_at IS NULL AND m.state<>'closed' FOR UPDATE OF a`,[agreementId,member])).rows[0];
  if(!row)throw Error('Connected owner account required');
  const authority=new OwnerWalletClient(row.endpoint,row.receipt_key,origin,row.fiber_public_key,genesis),payload=JSON.parse(Buffer.from(input.grant.payload,'base64url').toString());
  const terms:OwnerTerms={id:row.id,origin,memberId:member,providerKey:row.destination,kind:row.kind,rate:row.rate_shannons,maxFee:row.max_fee_shannons,cap:row.cap_shannons,maxUnits:row.max_units,unitSeconds:row.unit_seconds,expiresAt:payload?.data?.expiresAt};
  const grant=authority.verifyGrant(input.grant,terms);
  if(!Number.isFinite(Date.parse(grant.expiresAt))||Date.parse(grant.expiresAt)<Date.now()+10000||Date.parse(grant.expiresAt)>Date.now()+86400000||![input.dispatchToken,input.observationToken].every(t=>typeof t==='string'&&/^[A-Za-z0-9_-]{43}$/.test(t)))throw Error('Invalid owner service grant');
  const old=(await client.query('SELECT * FROM commerce_owner_grants WHERE agreement_id=$1',[row.id])).rows[0];
  if(old){if(JSON.stringify(old.signed_grant)!==JSON.stringify(input.grant)||old.dispatch_token!==input.dispatchToken||old.observation_token!==input.observationToken)throw Error('Owner grant already bound');}
  else await client.query('INSERT INTO commerce_owner_grants(agreement_id,connection_id,signed_grant,dispatch_token,observation_token) VALUES($1,$2,$3,$4,$5)',[row.id,row.connection_id,JSON.stringify(input.grant),input.dispatchToken,input.observationToken]);
  await client.query('COMMIT');return {bound:true};
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
export async function ownerFundingContext(pool:Pool,id:string,origin:string,genesis:string,useBoundOrigin=false){
 // Revocation blocks new grants, but must never make an in-flight receipt or
 // cancellation inaccessible. Dispatch still requires the owner's active lease.
 const r=(await pool.query(`SELECT g.*,c.endpoint,c.receipt_key,m.fiber_public_key FROM commerce_owner_grants g JOIN member_wallet_connections c ON c.id=g.connection_id JOIN member_payment_accounts m ON m.id=c.account_id WHERE g.agreement_id=$1`,[id])).rows[0];
 if(!r)throw Error('Owner authorization required');
 const signed=r.signed_grant as SignedOwnerMessage;
 // Shared queue workers can run behind different origins. Use the original
 // member-signed origin for service calls, never this worker's listener URL.
 const boundOrigin=JSON.parse(Buffer.from(signed.payload,'base64url').toString()).data.origin;
 if(typeof boundOrigin!=='string'||new URL(boundOrigin).origin!==boundOrigin||!useBoundOrigin&&boundOrigin!==origin)throw Error('Owner service origin differs');
 const client=new OwnerWalletClient(r.endpoint,r.receipt_key,boundOrigin,r.fiber_public_key,genesis);
 client.verifyGrant(signed,{id,origin:boundOrigin});
 return {client,dispatchToken:r.dispatch_token,observationToken:r.observation_token};
}
