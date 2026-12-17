import {createHash,createHmac,randomBytes,randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import type {CommerceQueue} from './commerce-engine.js';

export async function activationTransaction<T>(pool:Pool, run:(client:PoolClient)=>Promise<T>):Promise<T>{
 const client=await pool.connect();
 try {
  await client.query('BEGIN');
  const result=await run(client);
  await client.query('COMMIT');
  return result;
 } catch(error) {
  await client.query('ROLLBACK');
  throw error;
 } finally {
  client.release();
 }
}

export function activationId(value:unknown):string{
 if(typeof value!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value))throw Error('Invalid activation input');
 return value.toLowerCase();
}
function description(value:unknown,max:number):string{
 if(typeof value!=='string'||!value.trim()||value.length>max)throw Error('Invalid activation input');
 return value.trim();
}
function limit(value:unknown):string{
 if(typeof value!=='string'||!(/^[1-9]\d{0,18}$/).test(value)||BigInt(value)>9223372036854775807n)throw Error('Invalid activation input');
 return value;
}
const dayMs=86400000;
const digest=(token:string)=>createHash('sha256').update(token).digest('hex');

export async function activationInvitePreview(pool:Pool,token:string,viewerId?:string){
 if(!/^[A-Za-z0-9_-]{43}$/.test(token))return undefined;
 return (await pool.query(`
  SELECT c.name AS sponsor_name,p.name AS programme_name,p.settlement_asset_id AS "settlementAssetId",s.spending_limit,i.expires_at,
    s.expires_at AS allowance_expires_at,ms.definition AS milestone_definition
  FROM invitations i
  JOIN activation_invitation_policies s ON s.invitation_id=i.id
  JOIN programmes p ON p.id=i.programme_id
  JOIN communities c ON c.id=p.community_id
  LEFT JOIN sponsor_activation_cases sc ON sc.invitation_id=i.id
  JOIN activation_milestones ms ON ms.id=COALESCE(sc.milestone_id,p.activation_milestone_id)
  WHERE i.token_hash=$1 AND i.used_by IS NULL AND p.status='published'
    AND i.expires_at>clock_timestamp() AND s.expires_at>clock_timestamp()
    AND s.revoked_at IS NULL AND (s.recipient_id IS NULL OR s.recipient_id=$2)
    AND (sc.reused_allowance_id IS NULL OR EXISTS (
      SELECT 1 FROM customer_allowances a WHERE a.id=sc.reused_allowance_id AND a.revoked_at IS NULL
       AND a.expires_at>clock_timestamp() AND a.spending_limit>a.spent+a.reserved
    ))
    AND NOT EXISTS (
      SELECT 1 FROM activation_invitation_offers terms JOIN commerce_offers o ON o.id=terms.offer_id
      JOIN commerce_provider_profiles pr ON pr.id=o.profile_id
      WHERE terms.invitation_id=i.id AND (o.state<>'published' OR NOT pr.enabled)
    )`,[digest(token),viewerId??null])).rows[0];
}

export async function organizer(db:Pick<Pool,'query'>,user:string,programme:string){
 const role=await db.query(`SELECT 1 FROM programmes p JOIN memberships m ON m.community_id=p.community_id
  WHERE p.id=$1 AND m.user_id=$2 AND m.role='organizer'`,[programme,user]);
 if(!role.rowCount)throw Error('Organizer access required');
}

export function issueActivationInvite(pool:Pool,user:string,programme:string,input:unknown){
 return activationTransaction(pool,client=>issueInvite(client,user,programme,input));
}

function offerTerms(input:any,cap:string){
 if(!Array.isArray(input)||!input.length||input.length>100)throw Error('Invalid activation input');
 const offers=new Map<string,string|null>();
 for(const entry of input){
  const offer=activationId(entry?.offerId);
  const offerLimit=entry.spendingLimit==null?null:limit(entry.spendingLimit);
  if(offers.has(offer)||(offerLimit!==null&&BigInt(offerLimit)>BigInt(cap)))throw Error('Invalid activation input');
  offers.set(offer,offerLimit);
 }
 return offers;
}

export async function issueInvite(client:PoolClient,user:string,programme:string,input:any,token=randomBytes(32).toString('base64url'),integrationId?:string){
 programme=activationId(programme);
 const cap=limit(input?.spendingLimit);
 const expires=new Date(description(input.expiresAt,40));
 const allowanceExpires=new Date(description(input.allowanceExpiresAt,40));
 const recipient=input.recipientId==null?null:activationId(input.recipientId);
 if(!Number.isFinite(+expires)||!Number.isFinite(+allowanceExpires)||+allowanceExpires<+expires
    ||+expires<=Date.now()||+expires>Date.now()+(integrationId?60:7)*dayMs)throw Error('Invalid activation input');
 const offers=offerTerms(input.offers,cap);
  await organizer(client,user,programme);
  const p=(await client.query(`SELECT p.status,p.activation_milestone_id,t.physical_account_id,
    (p.allocation::numeric-p.reserved-p.task_reserved-p.spent)::text AS available
    FROM programmes p JOIN treasury_accounts t ON t.id=p.treasury_id WHERE p.id=$1 FOR UPDATE OF p`,[programme])).rows[0];
  if(p?.status!=='published'||!p.physical_account_id||!p.activation_milestone_id)throw Error('Activation campaign unavailable');
  if(+expires<=Date.now())throw Error('Invalid activation input');
  if(recipient&&!(await client.query('SELECT 1 FROM users WHERE id=$1',[recipient])).rowCount)throw Error('Invalid activation input');
  const valid=await client.query(`SELECT o.id FROM commerce_offers o JOIN commerce_provider_profiles pr ON pr.id=o.profile_id
    WHERE o.programme_id=$1 AND o.id=ANY($2::uuid[]) AND o.state='published' AND pr.enabled
     AND ($3::uuid IS NULL OR o.host_id<>$3)`,[programme,[...offers.keys()],recipient]);
  if(valid.rowCount!==offers.size)throw Error('Activation offers unavailable');
  const headroom=(await client.query('SELECT activation_unreserved_permissions($1)::text AS promised',[programme])).rows[0].promised;
  if(BigInt(cap)+BigInt(headroom)>BigInt(p.available))throw Error('Programme allocation exceeded');
  const invitationId=randomUUID();
  await client.query('INSERT INTO invitations(id,programme_id,token_hash,expires_at) VALUES($1,$2,$3,$4)',[invitationId,programme,digest(token),expires]);
  await client.query(`INSERT INTO activation_invitation_policies(invitation_id,spending_limit,expires_at,recipient_id,sponsor_integration_id)
    VALUES($1,$2,$3,$4,$5)`,[invitationId,cap,allowanceExpires,recipient,integrationId??null]);
  await client.query(`INSERT INTO activation_invitation_offers(invitation_id,offer_id,spending_limit)
    SELECT $1,offer,cap FROM unnest($2::uuid[],$3::bigint[]) terms(offer,cap)`,
    [invitationId,[...offers.keys()],[...offers.values()]]);
  return {invitationId,token,expiresAt:expires,allowanceExpiresAt:allowanceExpires};
}

export function createSponsorIntegration(pool:Pool,user:string,programme:string,input:any){
 return activationTransaction(pool,client=>createSponsorIntegrationInTransaction(client,user,programme,input));
}

export async function createSponsorIntegrationInTransaction(client:PoolClient,user:string,programme:string,input:any){
 programme=activationId(programme);
 const name=description(input?.name,120),cap=limit(input?.spendingLimit);
 const offers=[...offerTerms(input.offers,cap)].map(([offerId,spendingLimit])=>({offerId,spendingLimit}));
 let returnUrl:null|string=null;
 if(input.returnUrl!=null){
  const url=URL.parse(description(input.returnUrl,500));
  if(!url||url.protocol!=='https:'||url.username||url.password||url.search||url.hash)throw Error('Invalid activation input');
  returnUrl=url.href;
 }
  await organizer(client,user,programme);
  const eligible=await client.query(`SELECT o.id FROM commerce_offers o JOIN programmes p ON p.id=o.programme_id
   JOIN treasury_accounts t ON t.id=p.treasury_id JOIN commerce_provider_profiles pr ON pr.id=o.profile_id
   WHERE p.id=$1 AND o.id=ANY($2::uuid[]) AND p.status='published' AND p.activation_milestone_id IS NOT NULL
    AND t.physical_account_id IS NOT NULL AND o.state='published' AND pr.enabled`,[programme,offers.map(o=>o.offerId)]);
  if(eligible.rowCount!==offers.length)throw Error('Activation offers unavailable');
  const secret=randomBytes(32).toString('base64url');
  const integration=(await client.query(`INSERT INTO sponsor_integrations
   (id,programme_id,organizer_id,name,secret_hash,spending_limit,offer_terms,expires_at,return_url)
   VALUES($1,$2,$3,$4,$5,$6,$7,clock_timestamp()+interval '30 days',$8) RETURNING id,name,expires_at,return_url`,
   [randomUUID(),programme,user,name,digest(secret),cap,JSON.stringify(offers),returnUrl])).rows[0];
  return {...integration,secret};
}

export function revokeSponsorIntegration(pool:Pool,user:string,programme:string,id:string){
 return activationTransaction(pool,async client=>{
  await organizer(client,user,activationId(programme));
  return (await client.query(`UPDATE sponsor_integrations SET revoked_at=COALESCE(revoked_at,clock_timestamp())
   WHERE id=$1 AND programme_id=$2 RETURNING id,revoked_at`,[activationId(id),programme])).rows[0];
 });
}

export function rotateSponsorIntegration(pool:Pool,user:string,programme:string,id:string){
 return activationTransaction(pool,async client=>{
  await organizer(client,user,activationId(programme));
  const secret=randomBytes(32).toString('base64url');
  const row=(await client.query(`UPDATE sponsor_integrations SET secret_hash=$3,expires_at=clock_timestamp()+interval '30 days'
    WHERE id=$1 AND programme_id=$2 AND revoked_at IS NULL RETURNING id,name,expires_at,return_url`,
    [activationId(id),programme,digest(secret)])).rows[0];
  return row&&{...row,secret};
 });
}

export function sponsorRequestKey(value:unknown){
 if(typeof value!=='string'||!/^[A-Za-z0-9_-]{16,128}$/.test(value))throw Error('Invalid activation input');
 return value;
}

export async function authenticatedIntegration(client:PoolClient,secret:string){
 const row=(await client.query(`SELECT i.*,p.settlement_asset_id
   FROM sponsor_integrations i JOIN programmes p ON p.id=i.programme_id
   WHERE i.secret_hash=$1 AND i.revoked_at IS NULL AND i.expires_at>clock_timestamp()
   FOR UPDATE OF i`,[digest(secret)])).rows[0];
 if(!row)throw Error('Sponsor credential unavailable');
 await organizer(client,row.organizer_id,row.programme_id);
 return row;
}

export function recordSponsorMilestone(pool:Pool,secret:string,input:any,queue?:import('./commerce-engine.js').CommerceQueue){
 const requestKey=sponsorRequestKey(input?.requestKey);
 const eventId=sponsorRequestKey(input?.eventId);
 const evidence=description(input?.evidence,4000);
 const caseId=activationId(input?.caseId);
 if(input?.purpose!==undefined&&input.purpose!=='product_review')throw Error('Invalid activation input');
 return activationTransaction(pool,async client=>{
  const integration=await authenticatedIntegration(client,secret);
  const activation=(await client.query(`SELECT id,blocker_id FROM sponsor_activation_cases
   WHERE id=$1 AND integration_id=$2 AND request_hash=$3 FOR UPDATE`,[caseId,integration.id,digest(requestKey)])).rows[0];
  if(!activation)throw Error('Sponsor handoff unavailable');
  if(!activation.blocker_id)throw Error('Sponsor case has not been accepted');
  const existing=(await client.query(`SELECT o.case_id,o.event_id,o.evidence,o.observed_at,
    floor(extract(epoch FROM (o.observed_at-c.created_at)))::int AS time_to_milestone_seconds
    FROM sponsor_milestone_observations o JOIN sponsor_activation_cases c ON c.id=o.case_id
    WHERE o.integration_id=$1 AND (o.case_id=$2 OR o.event_id=$3)`,[integration.id,caseId,eventId])).rows;
  if(existing.length){
   const [previous]=existing;
   if(previous.case_id!==caseId||previous.event_id!==eventId||previous.evidence!==evidence)
    throw Error('Sponsor milestone already recorded or event ID reused');
   return previous;
  }
  const agreement=(await client.query(`SELECT a.id,a.state FROM product_verified_reviews r
    JOIN commerce_agreements a ON a.id=r.agreement_id WHERE r.case_id=$1 FOR UPDATE OF a`,[caseId])).rows[0];
  if(input.purpose==='product_review'&&!agreement)throw Error('Product review is awaiting delivery');
  if(agreement&&input.purpose!=='product_review')throw Error('Product review milestone requires explicit purpose');
  if(agreement && ['authorized','active'].includes(agreement.state)){
   const unit=(await client.query(`SELECT id,state,delivery,decision,
     outcome_deadline>clock_timestamp()+interval '5 seconds' AS ready_before_deadline
     FROM commerce_units WHERE agreement_id=$1 FOR UPDATE`,[agreement.id])).rows[0];
   if(unit?.decision!=='cancel'){
    if(agreement.state!=='active'||unit?.state!=='held'||!unit.delivery)
     throw Error('Product review is awaiting delivery');
    if(unit.ready_before_deadline){
     if(!queue)throw Error('Product review reconciliation unavailable');
     await client.query("UPDATE commerce_units SET decision='settle',decision_at=clock_timestamp() WHERE id=$1 AND decision IS NULL",[unit.id]);
     await queue.enqueueCommerce(client,agreement.id);
    }
   }
  }
  return (await client.query(`WITH observed AS (
    INSERT INTO sponsor_milestone_observations(case_id,integration_id,event_id,evidence)
    VALUES($1,$2,$3,$4) RETURNING case_id,event_id,evidence,observed_at
   ) SELECT o.*,floor(extract(epoch FROM (o.observed_at-c.created_at)))::int AS time_to_milestone_seconds
   FROM observed o JOIN sponsor_activation_cases c ON c.id=o.case_id`,[caseId,integration.id,eventId,evidence])).rows[0];
 });
}

export function sponsorHandoff(pool:Pool,secret:string,rawKey:unknown,readStatus=false,rawIssue?:unknown,rawPrevious?:unknown,rawInviteThrough?:unknown){
 if(!/^[A-Za-z0-9_-]{43}$/.test(secret))throw Error('Sponsor credential unavailable');
 const requestKey=sponsorRequestKey(rawKey);
 const issue=rawIssue===undefined?undefined:description(rawIssue,4000);
 const previous=rawPrevious===undefined?null:sponsorRequestKey(rawPrevious);
 const inviteThrough=rawInviteThrough===undefined?undefined:new Date(description(rawInviteThrough,40));
 if(inviteThrough&&(!Number.isFinite(+inviteThrough)||previous))throw Error('Invalid activation input');
 if(previous&&(!issue||previous===requestKey))throw Error('Invalid activation input');
 return activationTransaction(pool,async client=>{
  const row=await authenticatedIntegration(client,secret);
  if(!readStatus&&(await client.query('SELECT 1 FROM incentive_cycles WHERE integration_id=$1',[row.id])).rowCount)
   throw Error('Incentive award required');
  if(inviteThrough&&(+inviteThrough+dayMs>+row.expires_at||+inviteThrough>Date.now()+60*dayMs))throw Error('Invalid activation input');
  const legacyToken=createHmac('sha256',secret).update('twillby-sponsor-handoff:v1:'+requestKey).digest('base64url');
  const signingKey=process.env.TWILLBY_HANDOFF_SIGNING_KEY??process.env.BETTER_AUTH_SECRET;
  if(!signingKey)throw Error('Sponsor credential unavailable');
  const token=createHmac('sha256',signingKey).update('twillby-sponsor-handoff:v2:'+row.id+':'+requestKey).digest('base64url');
  const existing=(await client.query(`SELECT i.id AS "invitationId",i.expires_at AS "expiresAt",s.expires_at AS "allowanceExpiresAt",
   i.used_by IS NOT NULL AS accepted,s.revoked_at IS NOT NULL AS revoked,c.id AS "caseId",c.issue,c.reused_allowance_id,
   i.token_hash=$3 AS legacy, scoped.case_id IS NOT NULL AS scoped, scoped.revoked_at IS NOT NULL AS scoped_revoked
   FROM invitations i JOIN activation_invitation_policies s ON s.invitation_id=i.id
   LEFT JOIN sponsor_activation_cases c ON c.invitation_id=i.id
   LEFT JOIN sponsored_sessions scoped ON scoped.case_id=c.id
   WHERE s.sponsor_integration_id=$1 AND (i.token_hash IN ($2,$3) OR ($4 AND scoped.case_id IS NOT NULL AND c.request_hash=$5))`,
   [row.id,digest(token),digest(legacyToken),readStatus,digest(requestKey)])).rows[0];
  if(readStatus){
   if(!existing)throw Error('Sponsor handoff unavailable');
   const settlement_asset=(await client.query('SELECT id,symbol,decimals FROM settlement_assets WHERE id=$1',[row.settlement_asset_id])).rows[0];
   if(existing.caseId){
    const progress=(await client.query(`SELECT c.id AS case_id,c.blocker_id,
     COALESCE(sum(a.spent_shannons),0)::text AS spent_shannons,
     count(*) FILTER (WHERE a.spent_shannons>0)::int AS paid_agreements,
     COALESCE((SELECT status='resolved' FROM activation_outcome_events WHERE blocker_id=c.blocker_id
       AND kind='customer_report' ORDER BY id DESC LIMIT 1),false) AS customer_reported_resolution,
     COALESCE((SELECT status='resolved' FROM activation_outcome_events WHERE blocker_id=c.blocker_id
       AND kind='resolution' ORDER BY id DESC LIMIT 1),false) AS confirmed_resolution,
     o.observed_at AS verified_at,o.evidence AS verification_evidence,
     c.created_at AS invitation_issued_at,
     min(a.created_at) AS assistance_requested_at,
     (SELECT max(unit.finalized_at) FROM activation_blocker_agreements payment_link
        JOIN commerce_agreements payment_agreement ON payment_agreement.id=payment_link.agreement_id
        JOIN commerce_units unit ON unit.agreement_id=payment_agreement.id
        WHERE payment_link.blocker_id=c.blocker_id AND payment_agreement.funding='sponsored' AND unit.state='settled') AS payment_reconciled_at,
     CASE WHEN min(a.created_at)<=o.observed_at THEN floor(extract(epoch FROM (o.observed_at-min(a.created_at))))::int END AS request_to_verification_seconds,
     floor(extract(epoch FROM (o.observed_at-c.created_at)))::int AS time_to_milestone_seconds
     FROM sponsor_activation_cases c LEFT JOIN sponsor_milestone_observations o ON o.case_id=c.id
     LEFT JOIN activation_blocker_agreements l ON l.blocker_id=c.blocker_id
     LEFT JOIN commerce_agreements a ON a.id=l.agreement_id AND a.funding='sponsored'
     WHERE c.id=$1 GROUP BY c.id,o.observed_at,o.evidence`,[existing.caseId])).rows[0];
    const productReview=(await client.query(`SELECT CASE
      WHEN u.state='settled' AND u.decision IS DISTINCT FROM 'settle' THEN 'paid_without_verification'
      WHEN u.state='settled' THEN 'settled'
      WHEN u.state='failed' OR (u.id IS NULL AND a.state IN ('finished','failed')) THEN 'unpaid'
      WHEN u.decision='settle' THEN 'settling'
      WHEN u.decision='cancel' THEN 'cancelling'
      WHEN u.delivery IS NOT NULL THEN 'awaiting_verification'
      ELSE 'awaiting_delivery' END AS status
     FROM product_verified_reviews r JOIN commerce_agreements a ON a.id=r.agreement_id
     LEFT JOIN commerce_units u ON u.agreement_id=a.id WHERE r.case_id=$1`,[existing.caseId])).rows[0];
    return {accepted:existing.accepted,closed:existing.revoked||existing.scoped_revoked||(!existing.accepted&&+existing.expiresAt<=Date.now()),...progress,settlement_asset,
     cost_per_verified_milestone_shannons:progress.verified_at?progress.spent_shannons:null,
     ...(productReview?{product_review_status:productReview.status}:{}),
     ...(existing.scoped?{sponsored_session:true,session_issue:existing.issue}:{})};
   }
   const progress=(await client.query(`SELECT
    COALESCE(sum(a.spent_shannons),0)::text AS spent_shannons,
    count(*) FILTER (WHERE a.spent_shannons>0)::int AS paid_agreements,
    COALESCE(bool_or((SELECT e.status='resolved' FROM activation_outcome_events e
      WHERE e.blocker_id=l.blocker_id AND e.kind='resolution' ORDER BY e.id DESC LIMIT 1)),false) AS confirmed_resolution
    FROM customer_allowances allowance JOIN commerce_agreements a ON a.allowance_id=allowance.id
    LEFT JOIN activation_blocker_agreements l ON l.agreement_id=a.id
    WHERE allowance.invitation_id=$1`,[existing.invitationId])).rows[0];
   return {accepted:existing.accepted,closed:existing.revoked||(!existing.accepted&&+existing.expiresAt<=Date.now()),...progress,settlement_asset};
  }
  if(existing){
   if(previous&&!(await client.query(`SELECT 1 FROM sponsor_activation_cases c
      JOIN invitations i ON i.id=c.invitation_id JOIN customer_allowances a ON a.member_id=i.used_by AND a.programme_id=i.programme_id
      WHERE c.integration_id=$1 AND c.request_hash=$2 AND a.id=$3`,[row.id,digest(previous),existing.reused_allowance_id])).rowCount)
    throw Error('Sponsor repeat request unavailable');
   if(issue!==undefined&&issue!==existing.issue)throw Error('Sponsor request key reused with a different issue');
   if(inviteThrough&&!existing.accepted&&!existing.revoked&&existing.caseId&&
      +inviteThrough>+existing.expiresAt&&+inviteThrough>Date.now()){
    // Extend the same unused invitation. A lapsed invitation must win back budget
    // under the same campaign lock as new grants and checkout.
    const campaign=(await client.query(`SELECT p.status,(p.allocation::numeric-p.reserved-p.task_reserved-p.spent)::text AS available
      FROM programmes p WHERE p.id=$1 FOR UPDATE`,[row.programme_id])).rows[0];
    const current=(await client.query(`SELECT i.used_by,i.expires_at,s.revoked_at,s.spending_limit
      FROM invitations i JOIN activation_invitation_policies s ON s.invitation_id=i.id
      WHERE i.id=$1 FOR UPDATE OF i,s`,[existing.invitationId])).rows[0];
    if(campaign?.status!=='published'||current.revoked_at)throw Error('Activation campaign unavailable');
    if(!current.used_by){
     const promised=(await client.query('SELECT activation_unreserved_permissions($1)::text AS amount',[row.programme_id])).rows[0].amount;
     const extra=+current.expires_at<=Date.now()?BigInt(current.spending_limit):0n;
     if(BigInt(promised)+extra>BigInt(campaign.available))throw Error('Programme allocation exceeded');
     existing.allowanceExpiresAt=new Date(+inviteThrough+dayMs);
     existing.expiresAt=inviteThrough;
     await client.query('UPDATE invitations SET expires_at=$2 WHERE id=$1',[existing.invitationId,existing.expiresAt]);
     await client.query('UPDATE activation_invitation_policies SET expires_at=$2 WHERE invitation_id=$1',[existing.invitationId,existing.allowanceExpiresAt]);
    }
   }
   return {invitationId:existing.invitationId,expiresAt:existing.expiresAt,allowanceExpiresAt:existing.allowanceExpiresAt,
    ...(existing.caseId?{caseId:existing.caseId}:{}),token:existing.legacy?legacyToken:token};
  }
  if((await client.query('SELECT 1 FROM sponsor_activation_cases WHERE integration_id=$1 AND request_hash=$2',
    [row.id,digest(requestKey)])).rowCount)throw Error('Sponsor request key unavailable');
  const now=Date.now();
  if(previous){
   const allowance=(await client.query(`SELECT a.id,a.member_id,a.expires_at,
     (a.spending_limit-a.spent-a.reserved)::text AS remaining,p.activation_milestone_id
    FROM sponsor_activation_cases c JOIN invitations i ON i.id=c.invitation_id
    JOIN programmes p ON p.id=i.programme_id
    JOIN customer_allowances a ON a.programme_id=p.id AND a.member_id=i.used_by
    WHERE c.integration_id=$1 AND c.request_hash=$2 AND c.blocker_id IS NOT NULL AND p.status='published'
     AND a.revoked_at IS NULL AND a.expires_at>clock_timestamp() AND a.spending_limit>a.spent+a.reserved
     AND EXISTS (SELECT 1 FROM commerce_sponsorships s JOIN commerce_offers o ON o.id=s.offer_id
      JOIN commerce_provider_profiles pr ON pr.id=o.profile_id WHERE s.allowance_id=a.id
       AND s.revoked_at IS NULL AND s.expires_at=a.expires_at AND s.spending_limit>s.spent+s.reserved
       AND o.state='published' AND pr.enabled)
    FOR UPDATE OF p`,[row.id,digest(previous)])).rows[0];
   if(!allowance)throw Error('Sponsor repeat request unavailable');
   const invitationId=randomUUID(),caseId=randomUUID();
   const expiresAt=new Date(Math.min(now+30*60_000,+allowance.expires_at));
   await client.query('INSERT INTO invitations(id,programme_id,token_hash,expires_at) VALUES($1,$2,$3,$4)',
    [invitationId,row.programme_id,digest(token),expiresAt]);
   await client.query(`INSERT INTO activation_invitation_policies(invitation_id,spending_limit,expires_at,recipient_id,sponsor_integration_id)
    VALUES($1,$2,$3,$4,$5)`,[invitationId,allowance.remaining,allowance.expires_at,allowance.member_id,row.id]);
   await client.query(`INSERT INTO sponsor_activation_cases(id,integration_id,request_hash,invitation_id,milestone_id,issue,reused_allowance_id)
    VALUES($1,$2,$3,$4,$5,$6,$7)`,[caseId,row.id,digest(requestKey),invitationId,allowance.activation_milestone_id,issue,allowance.id]);
   return {invitationId,caseId,token,expiresAt,allowanceExpiresAt:allowance.expires_at};
  }
  const invite=await issueInvite(client,row.organizer_id,row.programme_id,{
   spendingLimit:row.spending_limit,offers:row.offer_terms,
   expiresAt:(inviteThrough??new Date(now+30*60_000)).toISOString(),
   allowanceExpiresAt:new Date(inviteThrough?+inviteThrough+dayMs:now+7*dayMs).toISOString(),
  },token,row.id);
  if(!issue)return invite;
  const caseId=randomUUID();
  await client.query(`INSERT INTO sponsor_activation_cases(id,integration_id,request_hash,invitation_id,milestone_id,issue)
   SELECT $1,$2,$3,$4,activation_milestone_id,$5 FROM programmes WHERE id=$6`,
   [caseId,row.id,digest(requestKey),invite.invitationId,issue,row.programme_id]);
  return {...invite,caseId};
 });
}

export function issueSponsoredSession(pool:Pool,secret:string,input:any,revoke:boolean){
 const requestHash=digest(sponsorRequestKey(input?.requestKey));
 const subjectHash=digest(sponsorRequestKey(input?.subject));
 const issue=revoke?null:description(input?.issue,4000);
 const acceptWithoutSession=input?.acceptWithoutSession===true;
 if(revoke&&acceptWithoutSession)throw Error('Invalid activation input');
 return activationTransaction(pool,async client=>
  issueSponsoredSessionForIntegration(client,await authenticatedIntegration(client,secret),requestHash,subjectHash,issue,revoke,acceptWithoutSession));
}

export async function issueSponsoredSessionForIntegration(client:PoolClient,integration:any,requestHash:string,subjectHash:string,issue:string|null,revoke=false,acceptWithoutSession=false){
  const existing=(await client.query(`SELECT c.id,c.issue,c.invitation_id,i.used_by,i.expires_at,
    s.subject_hash,s.revoked_at,policy.revoked_at AS invitation_revoked,policy.expires_at AS policy_expires_at,
    a.revoked_at AS allowance_revoked,a.expires_at AS allowance_expires_at
    FROM sponsor_activation_cases c JOIN invitations i ON i.id=c.invitation_id
    JOIN activation_invitation_policies policy ON policy.invitation_id=c.invitation_id
    LEFT JOIN sponsored_sessions s ON s.case_id=c.id
    LEFT JOIN customer_allowances a ON a.invitation_id=c.invitation_id
    WHERE c.integration_id=$1 AND c.request_hash=$2`,[integration.id,requestHash])).rows[0];
  if(existing&&(existing.subject_hash!==subjectHash||(!revoke&&existing.issue!==issue)))
   throw Error('Sponsor request key unavailable');
  if(revoke){
   if(!existing)throw Error('Sponsor handoff unavailable');
   await client.query(`UPDATE sponsored_sessions SET revoked_at=COALESCE(revoked_at,clock_timestamp()),
     code_hash=NULL,code_expires_at=NULL,session_hash=NULL,session_expires_at=NULL WHERE case_id=$1`,[existing.id]);
   if(!existing.used_by)await client.query(`UPDATE activation_invitation_policies
     SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE invitation_id=$1`,[existing.invitation_id]);
   return {caseId:existing.id};
  }
  if(!existing&&(await client.query('SELECT 1 FROM incentive_cycles WHERE integration_id=$1',[integration.id])).rowCount)
   throw Error('Incentive award required');
  const now=Date.now();
  const expiresAt=new Date(Math.min(now+300000,+integration.expires_at,existing&&!existing.used_by?+existing.policy_expires_at:Infinity));
  if(+expiresAt<=now)throw Error('Sponsored handoff unavailable');
  let caseId=existing?.id as string|undefined;
  if(existing){
   if(existing.revoked_at||existing.invitation_revoked||existing.allowance_revoked||
      (existing.used_by&&+existing.allowance_expires_at<=now))throw Error('Sponsored handoff unavailable');
   if(!existing.used_by&&+existing.expires_at<+expiresAt){
    const campaign=(await client.query(`SELECT status,(allocation::numeric-reserved-task_reserved-spent)::text AS available
      FROM programmes WHERE id=$1 FOR UPDATE`,[integration.programme_id])).rows[0];
    const policy=(await client.query('SELECT spending_limit,revoked_at,expires_at FROM activation_invitation_policies WHERE invitation_id=$1',
     [existing.invitation_id])).rows[0];
    if(campaign?.status!=='published'||policy.revoked_at||+policy.expires_at<=now)
     throw Error('Activation campaign unavailable');
    const promised=(await client.query('SELECT activation_unreserved_permissions($1)::text AS amount',
     [integration.programme_id])).rows[0].amount;
    const extra=+existing.expires_at<=Date.now()?BigInt(policy.spending_limit):0n;
    if(BigInt(promised)+extra>BigInt(campaign.available))throw Error('Programme allocation exceeded');
    await client.query('UPDATE invitations SET expires_at=LEAST($2::timestamptz,$3::timestamptz) WHERE id=$1',
     [existing.invitation_id,new Date(now+1800000),policy.expires_at]);
   }
  }else{
   const memberId=randomUUID();
   await client.query('INSERT INTO users(id,display_name,email) VALUES($1,$2,$3)',
    [memberId,'Sponsored customer',memberId+'@sponsored.twillby.invalid']);
   const invite=await issueInvite(client,integration.organizer_id,integration.programme_id,{
    spendingLimit:integration.spending_limit,offers:integration.offer_terms,recipientId:memberId,
    expiresAt:new Date(now+1800000).toISOString(),allowanceExpiresAt:new Date(now+7*dayMs).toISOString(),
   },undefined,integration.id);
   caseId=randomUUID();
   await client.query(`INSERT INTO sponsor_activation_cases(id,integration_id,request_hash,invitation_id,milestone_id,issue)
    SELECT $1,$2,$3,$4,activation_milestone_id,$5 FROM programmes WHERE id=$6`,
    [caseId,integration.id,requestHash,invite.invitationId,issue,integration.programme_id]);
   await client.query('INSERT INTO sponsored_sessions(case_id,subject_hash,member_id) VALUES($1,$2,$3)',
    [caseId,subjectHash,memberId]);
  }
  if(acceptWithoutSession){
   const {member_id,invitation_id}=(await client.query(`SELECT s.member_id,c.invitation_id
    FROM sponsored_sessions s JOIN sponsor_activation_cases c ON c.id=s.case_id WHERE s.case_id=$1`,[caseId])).rows[0];
   await redeemActivationInviteForMember(client,member_id,{id:invitation_id});
   return {caseId};
  }
  const code=randomBytes(32).toString('base64url');
  await client.query('UPDATE sponsored_sessions SET code_hash=$2,code_expires_at=$3 WHERE case_id=$1',
   [caseId,digest(code),expiresAt]);
  return {caseId,code,expiresAt};
}

export async function redeemActivationInvite(pool:Pool,user:string,token:string){
 return activationTransaction(pool,client=>redeemActivationInviteForMember(client,user,{token}));
}

export async function redeemActivationInviteForMember(client:PoolClient,user:string,proof:{token:string}|{id:string}){
  const byId='id' in proof;
  // The programme lock also serializes invite issuance, redemption and checkout.
  const result=await client.query(`SELECT i.id,i.used_by,i.expires_at,p.id AS programme_id,p.community_id,p.status
    FROM invitations i JOIN programmes p ON p.id=i.programme_id WHERE ${byId?'i.id':'i.token_hash'}=$1 FOR UPDATE OF p,i`,[byId?proof.id:digest(proof.token)]);
  const invite=result.rows[0];
  if(!invite||(invite.used_by&&invite.used_by!==user))throw Error('Invitation invalid or used');
  const policy=(await client.query('SELECT * FROM activation_invitation_policies WHERE invitation_id=$1',[invite.id])).rows[0];
  const activation=(await client.query('SELECT blocker_id,issue,reused_allowance_id FROM sponsor_activation_cases WHERE invitation_id=$1',[invite.id])).rows[0];
  if(policy&&invite.used_by===user){
   const a=(await client.query('SELECT id FROM customer_allowances WHERE (invitation_id=$1 OR id=$3) AND member_id=$2',[invite.id,user,activation?.reused_allowance_id??null])).rows[0];
   if(!a)throw Error('Invitation invalid or used');
   return {communityId:invite.community_id,programmeId:invite.programme_id,allowanceId:a.id,...(activation?{blockerId:activation.blocker_id,issue:activation.issue}:{})};
  }
  if(invite.status!=='published'||+invite.expires_at<=Date.now())throw Error('Invitation invalid or used');
  let allowanceId:string|undefined;
  if(policy){
   if(policy.revoked_at||+policy.expires_at<=Date.now()||(policy.recipient_id&&policy.recipient_id!==user))throw Error('Invitation invalid or used');
   if(activation?.reused_allowance_id){
    const reusable=(await client.query(`SELECT a.id FROM customer_allowances a
      WHERE a.id=$1 AND a.programme_id=$2 AND a.member_id=$3 AND a.revoked_at IS NULL
       AND a.expires_at>clock_timestamp() AND a.spending_limit>a.spent+a.reserved
       AND EXISTS (SELECT 1 FROM commerce_sponsorships s JOIN commerce_offers o ON o.id=s.offer_id
        JOIN commerce_provider_profiles pr ON pr.id=o.profile_id WHERE s.allowance_id=a.id
         AND s.revoked_at IS NULL AND s.expires_at=a.expires_at AND s.spending_limit>s.spent+s.reserved
         AND o.state='published' AND pr.enabled)`,
      [activation.reused_allowance_id,invite.programme_id,user])).rows[0];
    if(!reusable)throw Error('Invitation invalid or used');
    allowanceId=reusable.id;
   }else{
    if((await client.query('SELECT 1 FROM customer_allowances WHERE programme_id=$1 AND member_id=$2',[invite.programme_id,user])).rowCount)
     throw Error('Customer already has a campaign allowance');
    const offers=(await client.query(`SELECT terms.offer_id,terms.spending_limit,
      o.state='published' AND pr.enabled AND o.host_id<>$2 AND o.programme_id=$3 AS eligible
      FROM activation_invitation_offers terms JOIN commerce_offers o ON o.id=terms.offer_id
      JOIN commerce_provider_profiles pr ON pr.id=o.profile_id WHERE terms.invitation_id=$1`,[invite.id,user,invite.programme_id])).rows;
    if(!offers.length||offers.some(offer=>!offer.eligible))throw Error('Activation offers unavailable');
    allowanceId=randomUUID();
    await client.query(`INSERT INTO customer_allowances(id,programme_id,member_id,invitation_id,spending_limit,expires_at)
      VALUES($1,$2,$3,$4,$5,$6)`,[allowanceId,invite.programme_id,user,invite.id,policy.spending_limit,policy.expires_at]);
    for(const offer of offers)await client.query(`INSERT INTO commerce_sponsorships(id,offer_id,member_id,spending_limit,expires_at,allowance_id)
      VALUES($1,$2,$3,$4,$5,$6)`,[randomUUID(),offer.offer_id,user,offer.spending_limit??policy.spending_limit,policy.expires_at,allowanceId]);
   }
  }
  await client.query("INSERT INTO memberships VALUES($1,$2,'member') ON CONFLICT DO NOTHING",[invite.community_id,user]);
  const blockerId=activation?randomUUID():undefined;
  if(blockerId)await client.query(`WITH blocker AS (
    INSERT INTO activation_blockers(id,programme_id,member_id,milestone_id,issue)
    SELECT $3,$4,$1,milestone_id,issue FROM sponsor_activation_cases WHERE invitation_id=$2 RETURNING id
   ) UPDATE sponsor_activation_cases SET blocker_id=blocker.id FROM blocker WHERE invitation_id=$2`,
   [user,invite.id,blockerId,invite.programme_id]);
  await client.query('UPDATE invitations SET used_by=$1 WHERE id=$2',[user,invite.id]);
  return {communityId:invite.community_id,programmeId:invite.programme_id,...(allowanceId?{allowanceId}:{}),...(blockerId?{blockerId,issue:activation.issue}:{})};
}

export function replaceActivationInvite(pool:Pool,user:string,id:string,input:any){
 id=activationId(id);
 const requestKey=sponsorRequestKey(input?.key);
 const expiresAt=new Date(description(input?.expiresAt,40));
 if(!Number.isFinite(+expiresAt))throw Error('Invalid activation input');
 const signingKey=process.env.TWILLBY_HANDOFF_SIGNING_KEY??process.env.BETTER_AUTH_SECRET;
 if(!signingKey)throw Error('Activation invitation unavailable');
 const token=createHmac('sha256',signingKey).update('twillby-replace-invite:v1:'+id+':'+requestKey).digest('base64url');
 return activationTransaction(pool,async client=>{
  const original=(await client.query(`SELECT i.programme_id,i.used_by,s.spending_limit,s.expires_at,s.recipient_id,s.revoked_at
   FROM invitations i JOIN programmes p ON p.id=i.programme_id
   JOIN activation_invitation_policies s ON s.invitation_id=i.id
   WHERE i.id=$1 AND s.sponsor_integration_id IS NULL FOR UPDATE OF p,i,s`,[id])).rows[0];
  if(!original)throw Error('Activation invitation unavailable');
  await organizer(client,user,original.programme_id);
  const retry=(await client.query(`SELECT i.id AS "invitationId",i.expires_at AS "expiresAt",s.expires_at AS "allowanceExpiresAt"
   FROM invitations i JOIN activation_invitation_policies s ON s.invitation_id=i.id
   WHERE i.token_hash=$1 AND i.programme_id=$2`,[digest(token),original.programme_id])).rows[0];
  if(retry){
   if(+retry.expiresAt!==+expiresAt)throw Error('Invitation replacement conflict');
   return {...retry,token};
  }
  if(original.used_by||original.revoked_at)throw Error('Invitation replacement conflict');
  const offers=(await client.query(`SELECT offer_id AS "offerId",spending_limit AS "spendingLimit"
    FROM activation_invitation_offers WHERE invitation_id=$1`,[id])).rows;
  await client.query('UPDATE activation_invitation_policies SET revoked_at=clock_timestamp() WHERE invitation_id=$1',[id]);
  return issueInvite(client,user,original.programme_id,{
   offers,spendingLimit:original.spending_limit,recipientId:original.recipient_id,
   expiresAt:expiresAt.toISOString(),allowanceExpiresAt:original.expires_at.toISOString(),
  },token);
 });
}

export async function revokeActivationInvite(pool:Pool,user:string,id:string){
 return activationTransaction(pool,async client=>{
  const invite=(await client.query(`SELECT i.programme_id,i.used_by FROM invitations i
    JOIN programmes p ON p.id=i.programme_id JOIN activation_invitation_policies s ON s.invitation_id=i.id
    WHERE i.id=$1 FOR UPDATE OF p,i`,[activationId(id)])).rows[0];
  if(!invite)throw Error('Activation invitation unavailable');
  await organizer(client,user,invite.programme_id);
  if(invite.used_by)throw Error('Revoke the redeemed customer allowance');
  return (await client.query(`UPDATE activation_invitation_policies SET revoked_at=COALESCE(revoked_at,clock_timestamp())
    WHERE invitation_id=$1 RETURNING invitation_id,revoked_at`,[id])).rows[0];
 });
}

export async function revokeCustomerAllowance(pool:Pool,user:string,id:string,queue:CommerceQueue){
 return activationTransaction(pool,async client=>{
  const row=(await client.query(`SELECT a.programme_id FROM customer_allowances a JOIN programmes p ON p.id=a.programme_id
    WHERE a.id=$1 FOR UPDATE OF p`,[activationId(id)])).rows[0];
  if(!row)throw Error('Customer allowance unavailable');
  await organizer(client,user,row.programme_id);
  const revoked=(await client.query(`UPDATE customer_allowances SET revoked_at=COALESCE(revoked_at,clock_timestamp())
    WHERE id=$1 RETURNING id,revoked_at`,[id])).rows[0];
  const agreements=await client.query("SELECT id FROM commerce_agreements WHERE allowance_id=$1 AND state NOT IN ('finished','failed') ORDER BY id",[id]);
  for(const agreement of agreements.rows)await queue.enqueueCommerce(client,agreement.id);
  return revoked;
 });
}

export function adjustCustomerAllowance(pool:Pool,user:string,id:string,input:any){
 id=activationId(id);
 const kind=input?.kind;
 if(kind!=='top_up'&&kind!=='renew')throw Error('Invalid activation input');
 const amount=limit(input?.amount);
 const key=description(input?.key,128);
 const expiry=kind==='renew'?new Date(description(input.expiresAt,40)):null;
 if(expiry&&!Number.isFinite(+expiry))throw Error('Invalid activation input');
 const terms={kind,amount,expiresAt:expiry?.toISOString()??null};
 return activationTransaction(pool,async client=>{
  const campaign=(await client.query(`SELECT p.id,p.status,(p.allocation::numeric-p.spent-p.reserved-p.task_reserved)::text AS headroom
   FROM customer_allowances a JOIN programmes p ON p.id=a.programme_id WHERE a.id=$1 FOR UPDATE OF p`,[id])).rows[0];
  if(!campaign)throw Error('Customer allowance unavailable');
  await organizer(client,user,campaign.id);
  const allowance=(await client.query('SELECT * FROM customer_allowances WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if((await client.query(`SELECT 1 FROM sponsor_activation_cases c JOIN incentive_participants p ON p.case_id=c.id
    WHERE c.invitation_id=$1`,[allowance.invitation_id])).rowCount)throw Error('Customer allowance cannot be adjusted');
  const previous=(await client.query('SELECT terms,result FROM customer_allowance_adjustments WHERE allowance_id=$1 AND request_key=$2',[id,key])).rows[0];
  if(previous){
   if(previous.terms.kind!==kind||previous.terms.amount!==amount||previous.terms.expiresAt!==terms.expiresAt)throw Error('Allowance adjustment key reused');
   return previous.result;
  }
  const now=Date.now();
  if(campaign.status!=='published'||allowance.revoked_at)throw Error('Customer allowance cannot be adjusted');
  if(kind==='top_up'&&+allowance.expires_at<=now||expiry&&(+allowance.expires_at>now||+expiry<=now||+expiry>now+30*86400000||allowance.reserved!=='0'))
   throw Error('Customer allowance cannot be adjusted');
  const promises=(await client.query('SELECT activation_unreserved_permissions($1)::text AS amount',[campaign.id])).rows[0].amount;
  if(BigInt(amount)+BigInt(promises)>BigInt(campaign.headroom))throw Error('Programme allocation exceeded');
  if(expiry){
   // Old grants keep their original expiry, including grants on unfinished agreements.
   const grants=await client.query(`SELECT s.offer_id,terms.spending_limit FROM commerce_sponsorships s
    JOIN commerce_offers o ON o.id=s.offer_id JOIN commerce_provider_profiles p ON p.id=o.profile_id
    JOIN activation_invitation_offers terms ON terms.invitation_id=$3 AND terms.offer_id=s.offer_id
    WHERE s.allowance_id=$1 AND s.expires_at=$2 AND s.revoked_at IS NULL
      AND o.state='published' AND p.enabled`,[id,allowance.expires_at,allowance.invitation_id]);
   if(!grants.rowCount)throw Error('Activation offers unavailable');
   for(const grant of grants.rows)await client.query(`INSERT INTO commerce_sponsorships
    (id,offer_id,member_id,spending_limit,expires_at,allowance_id)
    VALUES($1,$2,$3,LEAST($4::bigint,$5::bigint),$6,$7)`,
    [randomUUID(),grant.offer_id,allowance.member_id,amount,grant.spending_limit??amount,expiry,id]);
  }
  const newLimit=BigInt(expiry?allowance.spent:allowance.spending_limit)+BigInt(amount);
  if(newLimit>9223372036854775807n)throw Error('Invalid activation input');
  if(!expiry)await client.query(`UPDATE commerce_sponsorships s SET spending_limit=s.spending_limit+$1
   FROM activation_invitation_offers terms
   WHERE s.allowance_id=$2 AND s.expires_at=$3 AND s.revoked_at IS NULL
    AND terms.invitation_id=$4 AND terms.offer_id=s.offer_id AND terms.spending_limit IS NULL`,
   [amount,id,allowance.expires_at,allowance.invitation_id]);
  const result=(await client.query(`UPDATE customer_allowances SET spending_limit=$2,expires_at=COALESCE($3,expires_at)
   WHERE id=$1 RETURNING id,spending_limit,reserved,spent,expires_at`,[id,newLimit.toString(),expiry])).rows[0];
  const serialized={...result,expires_at:result.expires_at.toISOString()};
  await client.query(`INSERT INTO customer_allowance_adjustments(allowance_id,request_key,organizer_id,terms,result)
   VALUES($1,$2,$3,$4,$5)`,[id,key,user,JSON.stringify(terms),JSON.stringify(serialized)]);
  return serialized;
 });
}

/** Adds a service the business approved later to a customer's existing funding. The service shares the customer's
 * remaining amount and expiry, and later top-ups and renewals cover it like the services in the original invitation. */
export function addCustomerAllowanceOffer(pool:Pool,user:string,id:string,input:any){
 id=activationId(id);
 const offerId=activationId(input?.offerId);
 return activationTransaction(pool,async client=>{
  const allowance=(await client.query('SELECT * FROM customer_allowances WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(!allowance)throw Error('Customer allowance unavailable');
  await organizer(client,user,allowance.programme_id);
  const campaign=(await client.query('SELECT status FROM programmes WHERE id=$1',[allowance.programme_id])).rows[0];
  if(campaign?.status!=='published'||allowance.revoked_at||+allowance.expires_at<=Date.now())throw Error('Customer allowance cannot be adjusted');
  if((await client.query(`SELECT 1 FROM sponsor_activation_cases c JOIN incentive_participants p ON p.case_id=c.id
    WHERE c.invitation_id=$1`,[allowance.invitation_id])).rowCount)throw Error('Customer allowance cannot be adjusted');
  const offer=(await client.query(`SELECT o.id FROM commerce_offers o JOIN commerce_provider_profiles pr ON pr.id=o.profile_id
    WHERE o.id=$1 AND o.programme_id=$2 AND o.state='published' AND pr.enabled AND o.host_id<>$3`,
    [offerId,allowance.programme_id,allowance.member_id])).rows[0];
  if(!offer)throw Error('Activation offers unavailable');
  const existing=(await client.query(`SELECT id FROM commerce_sponsorships WHERE allowance_id=$1 AND offer_id=$2
    AND expires_at=$3 AND revoked_at IS NULL`,[id,offerId,allowance.expires_at])).rows[0];
  if(existing)return {allowanceId:id,offerId,sponsorshipId:existing.id,added:false};
  await client.query('INSERT INTO activation_invitation_offers(invitation_id,offer_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[allowance.invitation_id,offerId]);
  const sponsorshipId=randomUUID();
  await client.query(`INSERT INTO commerce_sponsorships(id,offer_id,member_id,spending_limit,expires_at,allowance_id)
    VALUES($1,$2,$3,$4,$5,$6)`,[sponsorshipId,offerId,allowance.member_id,allowance.spending_limit,allowance.expires_at,id]);
  return {allowanceId:id,offerId,sponsorshipId,added:true};
 });
}

export async function activationAccess(pool:Pool,user:string,programme:string){
 const p=(await pool.query(`SELECT p.status,p.settlement_asset_id,m.role,ms.id AS milestone_id,ms.definition AS milestone_definition
   FROM programmes p JOIN memberships m ON m.community_id=p.community_id
   LEFT JOIN activation_milestones ms ON ms.id=p.activation_milestone_id
   WHERE p.id=$1 AND m.user_id=$2`,[activationId(programme),user])).rows[0];
 if(!p)throw Error('Activation campaign unavailable');
 const allowances=(await pool.query(`SELECT a.id,a.member_id,a.spending_limit,a.reserved,a.spent,a.expires_at,a.revoked_at,
   CASE WHEN a.member_id=$2 THEN integration.return_url END AS return_url,
   CASE WHEN $4='organizer' THEN u.display_name END AS member_display_name,
   CASE WHEN $3='published' AND a.revoked_at IS NULL AND a.expires_at>clock_timestamp()
    THEN a.spending_limit-a.reserved-a.spent ELSE 0 END AS remaining,
   COALESCE((SELECT jsonb_agg(jsonb_build_object('offer_id',s.offer_id,'spending_limit',s.spending_limit::text,
     'reserved',s.reserved::text,'spent',s.spent::text,'revoked_at',s.revoked_at,
     'eligible',(s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND o.state='published' AND pr.enabled))
     ORDER BY s.offer_id) FROM commerce_sponsorships s JOIN commerce_offers o ON o.id=s.offer_id
     JOIN commerce_provider_profiles pr ON pr.id=o.profile_id WHERE s.allowance_id=a.id AND s.expires_at=a.expires_at),'[]'::jsonb) AS offers
   FROM customer_allowances a JOIN users u ON u.id=a.member_id
   JOIN activation_invitation_policies terms ON terms.invitation_id=a.invitation_id
   LEFT JOIN sponsor_integrations integration ON integration.id=terms.sponsor_integration_id
   WHERE a.programme_id=$1 AND ($4='organizer' OR a.member_id=$2) ORDER BY a.id`,
   [programme,user,p.status,p.role])).rows;
 const invitations=p.role==='organizer'?(await pool.query(`SELECT i.id,i.expires_at,i.used_by,s.spending_limit,
   s.expires_at AS allowance_expires_at,s.recipient_id,s.revoked_at
   FROM invitations i JOIN activation_invitation_policies s ON s.invitation_id=i.id
   WHERE i.programme_id=$1 ORDER BY i.expires_at DESC`,[programme])).rows:undefined;
 const integrations=p.role==='organizer'?(await pool.query(`SELECT id,name,expires_at,revoked_at,return_url
  FROM sponsor_integrations WHERE programme_id=$1 ORDER BY expires_at DESC,id`,[programme])).rows:undefined;
 return {settlementAssetId:p.settlement_asset_id,milestone:p.milestone_id?{id:p.milestone_id,definition:p.milestone_definition}:null,allowances,...(invitations?{invitations,integrations}:{})};
}
