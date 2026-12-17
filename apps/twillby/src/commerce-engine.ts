import {randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import type {TreasuryAdapter,AuthorizedPayment} from './treasury.js';
import {linkActivationAgreement} from './activation-outcomes.js';

export interface CommerceQueue {enqueueCommerce(client:PoolClient,agreementId:string):Promise<void>}
export type UsageProof={id:string;observedAt:string;activeMilliseconds:number;connected:boolean;room?:string;evidence:unknown};
export type CommercialReceipt={paymentHash:string;amount:string;assetId?:string;destination:string;currency:'Fibd'|'Fibt';state:'Open'|'Received'|'Paid'|'Cancelled'|'Expired';delivery?:unknown;evidence:any};
export interface CommerceProvider {
 prepare(agreement:any,unit:any,offer:any,externalPaymentHash?:string):Promise<{invoice:string;paymentHash:string}>;
 inspect(unitId:string):Promise<CommercialReceipt>;
 usage(agreement:any,offer:any):Promise<UsageProof>;
 decide(unitId:string,decision:'settle'|'cancel',authority:string,externalPreimage?:string):Promise<void>;
 stop(agreementId:string):Promise<void>;
}

async function transaction<T>(pool:Pool,run:(client:PoolClient)=>Promise<T>):Promise<T>{
 const client=await pool.connect();try{await client.query('BEGIN');const result=await run(client);await client.query('COMMIT');return result;}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
const positive=(value:string)=>{if(!/^[1-9]\d{0,18}$/.test(value)||BigInt(value)>9223372036854775807n)throw Error('Invalid commercial amount');return BigInt(value);};
async function organizer(client:Pick<Pool,'query'>,user:string,programme:string){const row=await client.query("SELECT 1 FROM programmes p JOIN memberships m ON m.community_id=p.community_id WHERE p.id=$1 AND m.user_id=$2 AND m.role='organizer'",[programme,user]);if(!row.rowCount)throw Error('Organizer access required');}

export async function listCommerceOffers(pool:Pool,user:string,programme:string){
 return (await pool.query(`SELECT o.*,u.display_name AS host,pr.destination,pr.network,p.settlement_asset_id,pa.review_enabled,pa.session_enabled FROM commerce_offers o JOIN users u ON u.id=o.host_id JOIN commerce_provider_profiles pr ON pr.id=o.profile_id JOIN programmes p ON p.id=o.programme_id LEFT JOIN commerce_provider_settlement_assets pa ON pa.profile_id=pr.id AND pa.asset_id=p.settlement_asset_id JOIN memberships m ON m.community_id=p.community_id WHERE p.id=$1 AND m.user_id=$2 AND (o.state='published' OR o.host_id=$2 OR m.role='organizer') ORDER BY o.created_at DESC`,[programme,user])).rows;
}
/** Stop offering a service. Closed terms are final by design; history, receipts and work already in progress are kept. */
export async function retireCommerceOffer(pool:Pool,user:string,id:string){
 return transaction(pool,async client=>{
  const row=(await client.query('SELECT * FROM commerce_offers WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!row)throw Error('Commercial offer not found');
  if(row.host_id!==user)await organizer(client,user,row.programme_id);
  if(row.state==='closed')return row;
  if(row.state!=='published')throw Error('Only a published service can be retired');
  const busy=await client.query("SELECT 1 FROM commerce_agreements WHERE offer_id=$1 AND state IN ('authorized','active','stopping') LIMIT 1",[id]);
  if(busy.rowCount)throw Error('Finish the work in progress before retiring this service');
  return (await client.query("UPDATE commerce_offers SET state='closed' WHERE id=$1 RETURNING *",[id])).rows[0];
 });
}
export async function publishCommerceOffer(pool:Pool,user:string,id:string){
 return transaction(pool,async client=>{
  const row=(await client.query('SELECT * FROM commerce_offers WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!row)throw Error('Commercial offer not found');await organizer(client,user,row.programme_id);
  const proof=await client.query(`SELECT 1 FROM commerce_provider_profiles p JOIN member_payment_accounts a ON a.fiber_public_key=p.destination AND a.network=p.network WHERE p.id=$1 AND p.enabled AND a.id=$2 AND a.member_id=$3 AND a.control_verified_at IS NOT NULL AND a.state<>'closed'`,[row.profile_id,row.host_account_id,row.host_id]);
  if(!proof.rowCount)throw Error('Provider control is not verified');
  const eligible=await client.query(
   "SELECT 1 FROM programmes p JOIN settlement_assets a ON a.id=p.settlement_asset_id AND a.enabled JOIN commerce_provider_profiles pr ON pr.id=$2 WHERE p.id=$1 AND (a.id='CKB' OR (pr.network='pudge-testnet' AND EXISTS(SELECT 1 FROM commerce_provider_settlement_assets WHERE profile_id=pr.id AND asset_id=a.id AND ($3='resource' OR ($3='review' AND review_enabled) OR ($3='session' AND session_enabled)))))",
   [row.programme_id,row.profile_id,row.kind]);
  if(!eligible.rowCount)throw Error('Commercial settlement asset unavailable');
  return (await client.query("UPDATE commerce_offers SET state='published' WHERE id=$1 RETURNING *",[id])).rows[0];
 });
}
export async function createCommerceOffer(pool:Pool,user:string,input:{programmeId:string;profileId:string;hostAccountId:string;kind:'session'|'review'|'resource';resourceId?:string;title:string;brief:string;rate:string;unitSeconds:number;maxUnits:number;reviewSeconds:number;authority:'requester'|'organizer'|'provider_checker'|'product_verifier';requirements:string[]}){
 positive(input.rate);
 if(input.kind==='resource'&&!/^[0-9a-f-]{36}$/.test(input.resourceId??''))throw Error('Invalid commercial offer');
 if((!['requester','organizer'].includes(input.authority)&&!(input.authority==='product_verifier'&&input.kind==='review'&&input.requirements?.length))||!['session','review','resource'].includes(input.kind)||input.title.trim().length<3||input.title.length>120||input.brief.trim().length<20||input.brief.length>12000||!Array.isArray(input.requirements)||input.requirements.length>12||input.requirements.some(x=>typeof x!=='string'||x.length<3||x.length>500))throw Error('Invalid commercial offer');
 const allowed=await pool.query(`SELECT 1 FROM programmes p JOIN memberships m ON m.community_id=p.community_id JOIN commerce_provider_profiles pr ON pr.id=$3 JOIN member_payment_accounts a ON a.id=$4 AND a.member_id=$2 AND a.network=pr.network AND a.fiber_public_key=pr.destination WHERE p.id=$1 AND m.user_id=$2 AND a.control_verified_at IS NOT NULL AND a.state<>'closed' AND pr.enabled`,[input.programmeId,user,input.profileId,input.hostAccountId]);
 if(!allowed.rowCount)throw Error('Verified provider membership required');
 return (await pool.query(`INSERT INTO commerce_offers(id,programme_id,profile_id,host_id,host_account_id,kind,title,brief,rate_shannons,unit_seconds,max_units,review_seconds,outcome_authority,requirements,resource_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,[randomUUID(),input.programmeId,input.profileId,user,input.hostAccountId,input.kind,input.title.trim(),input.brief.trim(),input.rate,input.unitSeconds,input.kind!=='session'?1:input.maxUnits,input.reviewSeconds,input.authority,JSON.stringify(input.requirements),input.kind==='resource'?input.resourceId:null])).rows[0];
}

export async function authorizeCommerce(pool:Pool,user:string,input:{verificationReviewEnabled?:boolean;offerId:string;funding:'sponsored'|'personal';cap:string;maxFee:string;key:string;blockerId?:string;qualificationRelay?:{physicalAccountId:string;feeUnits:string}},capacity?:{available:string;reserved:string;observedAt:string},queue?:CommerceQueue){
 const cap=positive(input.cap),fee=BigInt(input.maxFee);
 if(!['sponsored','personal'].includes(input.funding)||fee<0n||fee>9223372036854775807n||!input.key||input.key.length>128)throw Error('Invalid commercial authorization');
 return transaction(pool,async client=>{
  // Lock the member first so concurrent idempotent requests return one agreement.
  await client.query('SELECT id FROM users WHERE id=$1 FOR NO KEY UPDATE',[user]);
  const old=(await client.query('SELECT * FROM commerce_agreements WHERE member_id=$1 AND idempotency_key=$2',[user,input.key])).rows[0];
  if(old){
   if(old.offer_id!==input.offerId||old.funding!==input.funding||old.cap_shannons!==cap.toString()||old.max_fee_shannons!==fee.toString())throw Error('Commercial authorization key reused');
   if(input.blockerId)await linkActivationAgreement(client,user,input.blockerId,old.id);
   return old;
  }
  const row=(await client.query(`SELECT o.*,p.settlement_asset_id,p.status,p.allocation,p.reserved,p.spent,p.task_reserved,t.physical_account_id,pr.network FROM commerce_offers o JOIN programmes p ON p.id=o.programme_id JOIN treasury_accounts t ON t.id=p.treasury_id JOIN commerce_provider_profiles pr ON pr.id=o.profile_id JOIN memberships m ON m.community_id=p.community_id WHERE o.id=$1 AND m.user_id=$2 AND o.state='published' AND pr.enabled FOR UPDATE OF p,t,o`,[input.offerId,user])).rows[0];
  if(!row||row.status!=='published')throw Error('Commercial offer unavailable');
  if(row.settlement_asset_id!=='CKB'){
   if(input.funding!=='sponsored'||(fee!==0n&&!(input.qualificationRelay?.physicalAccountId===row.physical_account_id&&input.qualificationRelay?.feeUnits===fee.toString()))||
      !(await client.query("SELECT 1 FROM commerce_provider_settlement_assets WHERE profile_id=$1 AND asset_id=$2 AND ($3='resource' OR ($3='review' AND review_enabled) OR ($3='session' AND session_enabled))",
        [row.profile_id,row.settlement_asset_id,row.kind])).rowCount)throw Error('Commercial settlement asset unavailable');
  }
  if(row.host_id===user)throw Error('Choose a service hosted by another member');
  let productReviewCaseId:string|undefined;
  if(row.outcome_authority==='product_verifier'){
   if(!input.verificationReviewEnabled)throw Error('Product verifier release unavailable');
   if(input.funding!=='sponsored'||!input.blockerId)throw Error('Product verification requires a sponsored product case');
   const productCase=(await client.query(`SELECT c.id FROM sponsor_activation_cases c
    JOIN activation_blockers b ON b.id=c.blocker_id JOIN sponsor_integrations i ON i.id=c.integration_id
    WHERE b.id=$1 AND b.member_id=$2 AND b.programme_id=$3 AND i.revoked_at IS NULL FOR UPDATE OF c`,
    [input.blockerId,user,row.programme_id])).rows[0];
   if(!productCase)throw Error('Product verification requires a sponsored product case');
   // A review that ended with nothing paid (no payment, or only payments that failed or were cancelled) does not use up the case.
   await client.query(`DELETE FROM product_verified_reviews r USING commerce_agreements a
    WHERE r.case_id=$1 AND a.id=r.agreement_id AND a.state IN ('finished','failed')
      AND NOT EXISTS (SELECT 1 FROM commerce_units u WHERE u.agreement_id=a.id AND u.state<>'failed')`,[productCase.id]);
   const already=(await client.query(`SELECT 1 FROM product_verified_reviews WHERE case_id=$1
    UNION ALL SELECT 1 FROM sponsor_milestone_observations WHERE case_id=$1`,[productCase.id])).rowCount;
   if(already)throw Error('Product review or milestone already exists for this case');
   productReviewCaseId=productCase.id;
  }
  if(input.funding==='sponsored'&&input.blockerId&&row.kind==='session'){
   const inProgress=await client.query(`SELECT 1 FROM commerce_agreements a JOIN commerce_offers o ON o.id=a.offer_id
    JOIN activation_blocker_agreements l ON l.agreement_id=a.id JOIN sponsored_sessions s ON s.member_id=a.member_id
    JOIN sponsor_activation_cases c ON c.id=s.case_id AND c.blocker_id=l.blocker_id
    WHERE a.member_id=$1 AND l.blocker_id=$2 AND a.funding='sponsored' AND o.kind='session'
      AND a.state IN ('authorized','active','stopping') LIMIT 1`,[user,input.blockerId]);
   if(inProgress.rowCount)throw Error('Resume the existing session');
  }
  const budget=BigInt(row.rate_shannons)+fee,maxUnits=Number(cap/budget<BigInt(row.max_units)?cap/budget:BigInt(row.max_units));if(maxUnits<1)throw Error('Spending cap is below one service unit');
  let accountId:string|null=null,sponsorshipId:string|null=null,allowanceId:string|null=null;
  if(input.funding==='sponsored'){
   const observed=Date.parse(capacity?.observedAt??'');
   if(!row.physical_account_id||!capacity||!Number.isFinite(observed)||Date.now()-observed>15000||observed>Date.now()+2000)throw Error('Verified treasury capacity required');
   if(BigInt(row.reserved)+BigInt(row.task_reserved)+BigInt(row.spent)+cap>BigInt(row.allocation))throw Error('Programme allocation exceeded');
   const allowance=(await client.query('SELECT * FROM customer_allowances WHERE programme_id=$1 AND member_id=$2 FOR UPDATE',
    [row.programme_id,user])).rows[0];
   if(allowance){
    if(allowance.revoked_at||+allowance.expires_at<=Date.now()||
       BigInt(allowance.spending_limit)-BigInt(allowance.reserved)-BigInt(allowance.spent)<cap)throw Error('Customer allowance unavailable or exhausted');
    if(!/^\d+$/.test(capacity.available)||BigInt(capacity.available)<cap)throw Error('Treasury capacity exceeded');
    allowanceId=allowance.id;
   }
   const sponsorship=(await client.query(`SELECT * FROM commerce_sponsorships
    WHERE offer_id=$1 AND member_id=$2 AND revoked_at IS NULL AND expires_at>clock_timestamp()
      AND spending_limit-reserved-spent >= $3 AND allowance_id IS NOT DISTINCT FROM $4::uuid
    ORDER BY expires_at,id FOR UPDATE LIMIT 1`,[row.id,user,cap.toString(),allowanceId])).rows[0];
   if(!sponsorship||sponsorship.revoked_at||new Date(sponsorship.expires_at).getTime()<=Date.now())throw Error('Sponsored service authorization required');sponsorshipId=sponsorship.id;
   await client.query('UPDATE commerce_sponsorships SET reserved=reserved+$2 WHERE id=$1',[sponsorshipId,cap.toString()]);
   if(allowanceId)await changeAllowance(client,allowanceId,cap,0n);
   // The physical trigger is the authoritative aggregate bound, including aliases.
   await client.query('UPDATE programmes SET reserved=reserved+$1 WHERE id=$2',[cap.toString(),row.programme_id]);
  }else{
   const account=(await client.query("SELECT a.id FROM member_payment_accounts a JOIN member_wallet_connections w ON w.account_id=a.id WHERE a.member_id=$1 AND a.network=$2 AND a.state NOT IN ('closed','suspended') AND a.control_verified_at IS NOT NULL AND a.superseded_at IS NULL AND w.revoked_at IS NULL FOR UPDATE OF a",[user,row.network])).rows[0];
   if(!account)throw Error('Verified personal account required');accountId=account.id;
  }
  const result=(await client.query(`INSERT INTO commerce_agreements(id,offer_id,programme_id,member_id,funding,member_account_id,physical_account_id,idempotency_key,cap_shannons,max_fee_shannons,rate_shannons,unit_seconds,max_units,reserved_shannons,sponsorship_id,allowance_id,settlement_asset_id)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$9,$14,$15,$16) RETURNING *`,
    [randomUUID(),row.id,row.programme_id,user,input.funding,accountId,input.funding==='sponsored'?row.physical_account_id:null,input.key,cap.toString(),fee.toString(),row.rate_shannons,row.unit_seconds,maxUnits,sponsorshipId,allowanceId,row.settlement_asset_id])).rows[0];
  if(input.blockerId)await linkActivationAgreement(client,user,input.blockerId,result.id);
  if(productReviewCaseId)await client.query('INSERT INTO product_verified_reviews(case_id,agreement_id) VALUES($1,$2)',[productReviewCaseId,result.id]);
  if(queue)await queue.enqueueCommerce(client,result.id);return result;
 });
}

export async function getCommerceAgreement(pool:Pool,user:string,id:string){
 const agreement=(await pool.query(`SELECT a.*,a.cap_shannons AS "capUnits",a.spent_shannons AS "spentUnits",a.reserved_shannons AS "reservedUnits",a.max_fee_shannons AS "maxFeeUnits",a.session_entered_at AS "sessionEnteredAt",a.settlement_asset_id AS "settlementAssetId",o.title,o.brief,o.kind,o.host_id,o.review_seconds,o.outcome_authority,o.requirements,o.resource_id,p.community_id,pr.destination,pr.endpoint,pr.network FROM commerce_agreements a JOIN commerce_offers o ON o.id=a.offer_id JOIN programmes p ON p.id=a.programme_id JOIN commerce_provider_profiles pr ON pr.id=o.profile_id WHERE a.id=$1 AND (a.member_id=$2 OR o.host_id=$2 OR EXISTS(SELECT 1 FROM memberships m WHERE m.community_id=p.community_id AND m.user_id=$2 AND m.role='organizer'))`,[id,user])).rows[0];
 if(!agreement)throw Error('Commercial agreement not found');
 if(agreement.funding==='personal')agreement.owner_grant_bound=Boolean((await pool.query('SELECT 1 FROM commerce_owner_grants WHERE agreement_id=$1',[id])).rowCount);
 const units=(await pool.query('SELECT id,sequence,input,amount_shannons,max_fee_shannons,state,payment_hash,received_at,outcome_deadline,decision,delivery,provider_receipt,actual_fee_shannons,created_at,finalized_at FROM commerce_units WHERE agreement_id=$1 ORDER BY sequence',[id])).rows;
 const blocker=(await pool.query(`SELECT b.id,b.issue,b.ticket_reference,m.definition AS milestone_definition,
  (SELECT jsonb_build_object('observed_at',o.observed_at,'request_to_verification_seconds',CASE WHEN request.at<=o.observed_at THEN floor(extract(epoch FROM (o.observed_at-request.at))) END)
   FROM sponsor_activation_cases c JOIN sponsor_milestone_observations o ON o.case_id=c.id
   LEFT JOIN LATERAL (SELECT min(a.created_at) AS at FROM activation_blocker_agreements rl
     JOIN commerce_agreements a ON a.id=rl.agreement_id WHERE rl.blocker_id=b.id AND a.funding='sponsored') request ON true
   WHERE c.blocker_id=b.id) AS verified_milestone FROM activation_blocker_agreements l
  JOIN activation_blockers b ON b.id=l.blocker_id LEFT JOIN activation_milestones m ON m.id=b.milestone_id WHERE l.agreement_id=$1`,[id])).rows[0];
 return {...agreement,units:units.map(unit=>({...unit,settlementAssetId:agreement.settlementAssetId,
  amountUnits:unit.amount_shannons,maxFeeUnits:unit.max_fee_shannons,routingFeeUnits:unit.actual_fee_shannons})),...(blocker?{blocker}:{})};
}
// Row locks serialize revocation with consent, commitment and dispatch claims.
// Expiry never finalizes a payment that might already have left the application.
async function sponsorshipActive(client:PoolClient,agreement:any){
 if(agreement.funding!=='sponsored')return true;
 const programme=(await client.query('SELECT status FROM programmes WHERE id=$1 FOR UPDATE',[agreement.programme_id])).rows[0];
 if(agreement.allowance_id){
  const allowance=(await client.query('SELECT revoked_at,expires_at FROM customer_allowances WHERE id=$1 FOR UPDATE',[agreement.allowance_id])).rows[0];
  if(programme?.status!=='published'||!allowance||allowance.revoked_at||+allowance.expires_at<=Date.now())return false;
 }
 const row=(await client.query('SELECT revoked_at,expires_at FROM commerce_sponsorships WHERE id=$1 FOR UPDATE',[agreement.sponsorship_id])).rows[0];
 return Boolean(row&&!row.revoked_at&&new Date(row.expires_at).getTime()>Date.now());
}
async function changeAllowance(client:PoolClient,id:string,reserved:bigint,spent:bigint){
 await client.query('UPDATE customer_allowances SET reserved=reserved+$2,spent=spent+$3 WHERE id=$1',
  [id,reserved.toString(),spent.toString()]);
}
export async function revokeCommerceSponsorship(pool:Pool,user:string,id:string,queue:CommerceQueue){
 return transaction(pool,async client=>{
  const row=(await client.query('SELECT s.*,o.programme_id FROM commerce_sponsorships s JOIN commerce_offers o ON o.id=s.offer_id WHERE s.id=$1 FOR UPDATE OF s',[id])).rows[0];
  if(!row)throw Error('Sponsored service authorization required');
  await organizer(client,user,row.programme_id);
  const revoked=(await client.query('UPDATE commerce_sponsorships SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE id=$1 RETURNING *',[id])).rows[0];
  const agreements=await client.query("SELECT id FROM commerce_agreements WHERE sponsorship_id=$1 AND state NOT IN ('finished','failed')",[id]);
  for(const agreement of agreements.rows)await queue.enqueueCommerce(client,agreement.id);
  return revoked;
 });
}
export async function expireCommerceSponsorship(pool:Pool,id:string){
 return transaction(pool,async client=>{
  const agreement=(await client.query('SELECT * FROM commerce_agreements WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(!agreement||['finished','failed','stopping'].includes(agreement.state)||await sponsorshipActive(client,agreement))return false;
  await stopLocked(client,agreement,'Sponsorship expired or revoked');return true;
 });
}
export async function consentCommerce(pool:Pool,user:string,id:string,mode:'start'|'heartbeat'='start'){
 return transaction(pool,async client=>{
  const agreement=(await client.query('SELECT * FROM commerce_agreements WHERE id=$1 AND member_id=$2 FOR UPDATE',[id,user])).rows[0];
  if(!agreement||!['authorized','active'].includes(agreement.state))throw Error('Session authorization has stopped');
  if(!await sponsorshipActive(client,agreement))throw Error('Sponsored service authorization required');
  const scopedSession=await retainSponsoredSession(client,agreement);
  if(scopedSession&&mode==='heartbeat'&&
     (agreement.state!=='active'||+agreement.lease_until<=Date.now()))throw Error('Session needs fresh consent');
  // Anyone who entered a live session can rejoin within the reconnect window after a dropped connection.
  if((scopedSession||agreement.session_entered_at)&&agreement.state==='active'&&
     Date.now()>=+agreement.lease_until+sponsoredReconnectMs)throw Error('Session authorization has stopped');
  const result=await client.query(`UPDATE commerce_agreements a SET state='active',
   lease_until=clock_timestamp()+interval '5 seconds',
   session_entered_at=CASE WHEN $2='start' AND o.kind='session'
     THEN COALESCE(a.session_entered_at,clock_timestamp()) ELSE a.session_entered_at END
   FROM commerce_offers o WHERE a.id=$1 AND o.id=a.offer_id RETURNING a.*`,[id,mode]);
  return result.rows[0];
 });
}
async function stopLocked(client:PoolClient,agreement:any,reason:string){
 const held=BigInt((await client.query("SELECT COALESCE(SUM(amount_shannons+max_fee_shannons),0)::text AS held FROM commerce_units WHERE agreement_id=$1 AND state NOT IN ('settled','failed')",[agreement.id])).rows[0].held);
 const release=BigInt(agreement.reserved_shannons)-held;if(release<0n)throw Error('Commercial reservation ledger mismatch');
 if(agreement.funding==='sponsored'&&release>0n)await client.query('UPDATE programmes SET reserved=reserved-$1 WHERE id=$2',[release.toString(),agreement.programme_id]);
 if(agreement.allowance_id&&release>0n)await changeAllowance(client,agreement.allowance_id,-release,0n);
 if(agreement.sponsorship_id&&release>0n)await client.query('UPDATE commerce_sponsorships SET reserved=reserved-$2 WHERE id=$1',[agreement.sponsorship_id,release.toString()]);
 return (await client.query("UPDATE commerce_agreements SET state=$2,reserved_shannons=$3,stopped_at=COALESCE(stopped_at,now()),lease_until=NULL,stop_reason=COALESCE(stop_reason,$4) WHERE id=$1 RETURNING *",[agreement.id,held===0n?'finished':'stopping',held.toString(),reason])).rows[0];
}
export async function stopCommerce(pool:Pool,user:string,id:string,reason='Member stopped the session'){
 return transaction(pool,async client=>{
  const agreement=(await client.query(`SELECT a.* FROM commerce_agreements a JOIN commerce_offers o ON o.id=a.offer_id WHERE a.id=$1 AND (a.member_id=$2 OR o.host_id=$2) FOR UPDATE OF a`,[id,user])).rows[0];
  if(!agreement)throw Error('Commercial agreement not found');return stopLocked(client,agreement,reason);
 });
}
const sponsoredReconnectMs=90_000;
export async function retainSponsoredSession(db:Pick<Pool,'query'>,agreement:any){
 if(agreement.funding!=='sponsored'||!agreement.allowance_id)return false;
 return Boolean((await db.query(`SELECT 1 FROM sponsored_sessions s JOIN sponsor_activation_cases c ON c.id=s.case_id
  JOIN customer_allowances a ON a.invitation_id=c.invitation_id AND a.member_id=s.member_id
  JOIN activation_blocker_agreements l ON l.blocker_id=c.blocker_id
  JOIN commerce_agreements g ON g.id=l.agreement_id AND g.allowance_id=a.id
  JOIN commerce_offers o ON o.id=g.offer_id AND o.kind='session'
  WHERE g.id=$1 AND s.revoked_at IS NULL`,[agreement.id])).rowCount);
}
export async function expireSessionConsent(pool:Pool,id:string){
 return transaction(pool,async client=>{
  const agreement=(await client.query("SELECT * FROM commerce_agreements WHERE id=$1 AND state='active' AND lease_until<=clock_timestamp() FOR UPDATE",[id])).rows[0];
  if(!agreement)return;
  // A dropped connection is not a Stop. Nothing is charged while the lease is lapsed, because a charge needs a live lease and both people connected.
  if(Date.now()<+agreement.lease_until+sponsoredReconnectMs&&(agreement.session_entered_at||await retainSponsoredSession(client,agreement)))return;
  return stopLocked(client,agreement,'Session disconnected');
 });
}

export async function commitCommerceUnit(pool:Pool,id:string,proof:UsageProof,input:unknown,queue:CommerceQueue){
 return transaction(pool,async client=>{
  const agreement=(await client.query('SELECT a.*,o.kind FROM commerce_agreements a JOIN commerce_offers o ON o.id=a.offer_id WHERE a.id=$1 FOR UPDATE OF a',[id])).rows[0];
  if(!agreement||agreement.state!=='active'||new Date(agreement.lease_until).getTime()<=Date.now())throw Error('Session authorization has stopped');
  if(!await sponsorshipActive(client,agreement))throw Error('Sponsored service authorization required');
  const old=(await client.query('SELECT * FROM commerce_units WHERE agreement_id=$1 AND usage_id=$2',[id,proof.id])).rows[0];if(old)return old;
  if((await client.query("SELECT 1 FROM commerce_units WHERE agreement_id=$1 AND state NOT IN ('settled','failed')",[id])).rowCount)throw Error('Previous charge requires reconciliation');
  const sequence=agreement.authorized_units+1;if(sequence>agreement.max_units)throw Error('Session spending cap reached');
  if(agreement.kind==='session'&&(!proof.connected||!Number.isSafeInteger(proof.activeMilliseconds)||proof.activeMilliseconds<sequence*agreement.unit_seconds*1000||!Number.isFinite(Date.parse(proof.observedAt))||Date.now()-Date.parse(proof.observedAt)>3000||Date.parse(proof.observedAt)>Date.now()+1000))throw Error('Independent consumption is not verified');
  const budget=BigInt(agreement.rate_shannons)+BigInt(agreement.max_fee_shannons);if(BigInt(agreement.reserved_shannons)<budget)throw Error('Session spending cap reached');
  const unit=(await client.query(`INSERT INTO commerce_units(id,agreement_id,sequence,usage_id,usage_evidence,input,amount_shannons,max_fee_shannons,dispatch_before) VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()+interval '60 seconds') RETURNING *`,[randomUUID(),id,sequence,proof.id,JSON.stringify(proof),JSON.stringify(input??{}),agreement.rate_shannons,agreement.max_fee_shannons])).rows[0];
  await client.query('UPDATE commerce_agreements SET authorized_units=$2 WHERE id=$1',[id,sequence]);await queue.enqueueCommerce(client,id);return unit;
 });
}

export async function bindCommerceInvoice(pool:Pool,treasury:TreasuryAdapter,unitId:string,invoice:string,hash:string){
 const decoded=await treasury.decodeInvoice(invoice);
 return transaction(pool,async client=>{
  const unit=(await client.query(`SELECT u.*,pr.destination,pr.network,a.settlement_asset_id FROM commerce_units u JOIN commerce_agreements a ON a.id=u.agreement_id JOIN commerce_offers o ON o.id=a.offer_id JOIN commerce_provider_profiles pr ON pr.id=o.profile_id WHERE u.id=$1 FOR UPDATE OF u`,[unitId])).rows[0];
  if(!unit)throw Error('Commercial unit not found');if(unit.state!=='creating'){if(unit.invoice!==invoice||unit.payment_hash!==hash)throw Error('Commercial invoice already bound');return unit;}
  if(decoded.paymentHash!==hash||decoded.destination!==unit.destination||decoded.asset!==unit.settlement_asset_id||decoded.amount!==unit.amount_shannons||Date.parse(decoded.expiresAt)<Date.now()+60000)throw Error('Commercial invoice violates authorization');
  return (await client.query("UPDATE commerce_units SET invoice=$2,payment_hash=$3,invoice_expires_at=$4,state='bound' WHERE id=$1 RETURNING *",[unitId,invoice,hash,decoded.expiresAt])).rows[0];
 });
}
export async function dispatchCommerceUnit(pool:Pool,treasury:TreasuryAdapter,unitId:string,queue:CommerceQueue,funding:'sponsored'|'personal'='sponsored'){
 const input=await transaction(pool,async client=>{
  const unit=(await client.query(`SELECT u.*,a.funding,a.sponsorship_id,a.allowance_id,a.programme_id,a.settlement_asset_id,pr.destination FROM commerce_units u JOIN commerce_agreements a ON a.id=u.agreement_id JOIN commerce_offers o ON o.id=a.offer_id JOIN commerce_provider_profiles pr ON pr.id=o.profile_id WHERE u.id=$1 FOR UPDATE OF u`,[unitId])).rows[0];
  if(!unit||unit.state!=='bound'||unit.funding!==funding)throw Error('Commercial unit is not dispatchable');
  if(!await sponsorshipActive(client,unit))return null;
  await client.query("UPDATE commerce_units SET state='dispatching' WHERE id=$1",[unitId]);await queue.enqueueCommerce(client,unit.agreement_id);
  return {invoice:unit.invoice,paymentHash:unit.payment_hash,reference:unit.id,destination:unit.destination,asset:unit.settlement_asset_id,amount:unit.amount_shannons,maxFee:unit.max_fee_shannons,expiresAt:new Date(unit.invoice_expires_at).toISOString()} satisfies AuthorizedPayment;
 });
 if(!input){await finalizeCommerceUnit(pool,unitId,{state:'failed'});return {state:'failed' as const,evidence:{notDispatched:true,reason:'Sponsorship expired or revoked'}};}
 let result;try{result=await treasury.payAuthorized(input);}catch{result={state:'ambiguous' as const};}
 if(result.state==='failed'&&(result.evidence as {notDispatched?:boolean})?.notDispatched)await finalizeCommerceUnit(pool,unitId,{state:'failed'});
 else if(result.state==='ambiguous')await pool.query("UPDATE commerce_units SET state='ambiguous' WHERE id=$1 AND state='dispatching'",[unitId]);
 return result;
}

export async function finalizeCommerceUnit(pool:Pool,id:string,result:{state:'settled'|'failed';fee?:string;receipt?:CommercialReceipt}){
 return transaction(pool,async client=>{
  const selected=(await client.query('SELECT agreement_id FROM commerce_units WHERE id=$1',[id])).rows[0];if(!selected)throw Error('Commercial unit not found');
  const agreement=(await client.query('SELECT * FROM commerce_agreements WHERE id=$1 FOR UPDATE',[selected.agreement_id])).rows[0];
  const unit=(await client.query('SELECT * FROM commerce_units WHERE id=$1 FOR UPDATE',[id])).rows[0];if(['settled','failed'].includes(unit.state))return unit;
  const fee=BigInt(result.fee??'0');if(fee<0n||fee>BigInt(unit.max_fee_shannons))throw Error('Commercial fee needs review');
  if(result.state==='settled'&&(result.receipt?.state!=='Paid'||result.receipt.paymentHash!==unit.payment_hash||result.receipt.amount!==unit.amount_shannons||(result.receipt.assetId??'CKB')!==agreement.settlement_asset_id||!result.receipt.delivery))throw Error('Independent provider fulfillment required');
  const budget=BigInt(unit.amount_shannons)+BigInt(unit.max_fee_shannons),spent=result.state==='settled'?BigInt(unit.amount_shannons)+fee:0n;
  if(agreement.funding==='sponsored')await client.query('UPDATE programmes SET reserved=reserved-$1,spent=spent+$2 WHERE id=$3',[budget.toString(),spent.toString(),agreement.programme_id]);
  if(agreement.allowance_id)await changeAllowance(client,agreement.allowance_id,-budget,spent);
  if(agreement.sponsorship_id)await client.query('UPDATE commerce_sponsorships SET reserved=reserved-$2,spent=spent+$3 WHERE id=$1',[agreement.sponsorship_id,budget.toString(),spent.toString()]);
  await client.query('UPDATE commerce_agreements SET reserved_shannons=reserved_shannons-$2,spent_shannons=spent_shannons+$3 WHERE id=$1',[agreement.id,budget.toString(),spent.toString()]);
  const finalized=(await client.query('UPDATE commerce_units SET state=$2,actual_fee_shannons=$3,delivery=$4,provider_receipt=$5,finalized_at=now() WHERE id=$1 RETURNING *',[id,result.state,fee.toString(),JSON.stringify(result.receipt?.delivery??null),JSON.stringify(result.receipt??null)])).rows[0];
  const updated=(await client.query('SELECT * FROM commerce_agreements WHERE id=$1',[agreement.id])).rows[0];
  if(result.state==='failed'||updated.state==='stopping'||updated.authorized_units>=updated.max_units)await stopLocked(client,updated,result.state==='failed'?'Payment not completed':'Spending cap reached');
  return finalized;
 });
}

export async function decideReview(pool:Pool,user:string,unitId:string,decision:'settle'|'cancel',queue:CommerceQueue){
 if(!['settle','cancel'].includes(decision))throw Error('Invalid review decision');
 return transaction(pool,async client=>{
  const unit=(await client.query(`SELECT u.*,a.member_id,a.programme_id,o.host_id,o.outcome_authority,o.kind FROM commerce_units u JOIN commerce_agreements a ON a.id=u.agreement_id JOIN commerce_offers o ON o.id=a.offer_id WHERE u.id=$1 FOR UPDATE OF u`,[unitId])).rows[0];
  if(!unit||unit.kind!=='review')throw Error('Review not found');
  if(decision==='cancel'){if(user!==unit.member_id)await organizer(client,user,unit.programme_id);}
  else if(unit.outcome_authority==='organizer')await organizer(client,user,unit.programme_id);
  else if(unit.outcome_authority==='requester'){if(user!==unit.member_id)throw Error('Outcome authority required');}
  else throw Error('Only the configured verifier can release this payment');
  if(unit.decision){if(unit.decision!==decision)throw Error('Review outcome already decided');return unit;}
  if(decision==='settle'&&(unit.state!=='held'||!unit.delivery||Date.now()>=Date.parse(unit.outcome_deadline)))throw Error('Review delivery is not eligible for acceptance');
  const result=(await client.query('UPDATE commerce_units SET decision=$2,decision_by=$3,decision_at=now() WHERE id=$1 RETURNING *',[unitId,decision,user])).rows[0];await queue.enqueueCommerce(client,unit.agreement_id);return result;
 });
}
