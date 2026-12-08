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
const digest=(token:string)=>createHash('sha256').update(token).digest('hex');

export async function activationInvitePreview(pool:Pool,token:string,viewerId?:string){
 if(!/^[A-Za-z0-9_-]{43}$/.test(token))return undefined;
 return (await pool.query(`
  SELECT c.name AS sponsor_name,p.name AS programme_name,s.spending_limit,i.expires_at,
    s.expires_at AS allowance_expires_at,ms.definition AS milestone_definition
  FROM invitations i
  JOIN activation_invitation_policies s ON s.invitation_id=i.id
  JOIN programmes p ON p.id=i.programme_id
  JOIN communities c ON c.id=p.community_id
  JOIN activation_milestones ms ON ms.id=p.activation_milestone_id
  WHERE i.token_hash=$1 AND i.used_by IS NULL AND p.status='published'
    AND i.expires_at>clock_timestamp() AND s.expires_at>clock_timestamp()
    AND s.revoked_at IS NULL AND (s.recipient_id IS NULL OR s.recipient_id=$2)
    AND NOT EXISTS (
      SELECT 1 FROM activation_invitation_offers terms JOIN commerce_offers o ON o.id=terms.offer_id
      JOIN commerce_provider_profiles pr ON pr.id=o.profile_id
      WHERE terms.invitation_id=i.id AND (o.state<>'published' OR NOT pr.enabled)
    )`,[digest(token),viewerId??null])).rows[0];
}

async function organizer(db:Pick<Pool,'query'>,user:string,programme:string){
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

async function issueInvite(client:PoolClient,user:string,programme:string,input:any,token=randomBytes(32).toString('base64url'),integrationId?:string){
 programme=activationId(programme);
 const cap=limit(input?.spendingLimit);
 const expires=new Date(description(input.expiresAt,40));
 const allowanceExpires=new Date(description(input.allowanceExpiresAt,40));
 const recipient=input.recipientId==null?null:activationId(input.recipientId);
 if(!Number.isFinite(+expires)||!Number.isFinite(+allowanceExpires)||+allowanceExpires<+expires
    ||+expires<=Date.now()||+expires>Date.now()+7*86400000)throw Error('Invalid activation input');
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
 programme=activationId(programme);
 const name=description(input?.name,120),cap=limit(input?.spendingLimit);
 const offers=[...offerTerms(input.offers,cap)].map(([offerId,spendingLimit])=>({offerId,spendingLimit}));
 let returnUrl:null|string=null;
 if(input.returnUrl!=null){
  const url=URL.parse(description(input.returnUrl,500));
  if(!url||url.protocol!=='https:'||url.username||url.password||url.search||url.hash)throw Error('Invalid activation input');
  returnUrl=url.href;
 }
 return activationTransaction(pool,async client=>{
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
 });
}

export function revokeSponsorIntegration(pool:Pool,user:string,programme:string,id:string){
 return activationTransaction(pool,async client=>{
  await organizer(client,user,activationId(programme));
  return (await client.query(`UPDATE sponsor_integrations SET revoked_at=COALESCE(revoked_at,clock_timestamp())
   WHERE id=$1 AND programme_id=$2 RETURNING id,revoked_at`,[activationId(id),programme])).rows[0];
 });
}

export function sponsorHandoff(pool:Pool,secret:string,requestKey:unknown,readStatus=false){
 if(!/^[A-Za-z0-9_-]{43}$/.test(secret))throw Error('Sponsor credential unavailable');
 if(typeof requestKey!=='string'||!/^[A-Za-z0-9_-]{16,128}$/.test(requestKey))throw Error('Invalid activation input');
 return activationTransaction(pool,async client=>{
  const row=(await client.query(`SELECT * FROM sponsor_integrations WHERE secret_hash=$1
   AND revoked_at IS NULL AND expires_at>clock_timestamp() FOR UPDATE`,[digest(secret)])).rows[0];
  if(!row)throw Error('Sponsor credential unavailable');
  await organizer(client,row.organizer_id,row.programme_id);
  const token=createHmac('sha256',secret).update('twillby-sponsor-handoff:v1:'+requestKey).digest('base64url');
  const existing=(await client.query(`SELECT i.id AS "invitationId",i.expires_at AS "expiresAt",s.expires_at AS "allowanceExpiresAt",
   i.used_by IS NOT NULL AS accepted,s.revoked_at IS NOT NULL AS revoked
   FROM invitations i JOIN activation_invitation_policies s ON s.invitation_id=i.id
   WHERE i.programme_id=$1 AND i.token_hash=$2`,[row.programme_id,digest(token)])).rows[0];
  if(readStatus){
   if(!existing)throw Error('Sponsor handoff unavailable');
   const progress=(await client.query(`SELECT
    COALESCE(sum(a.spent_shannons),0)::text AS spent_shannons,
    count(*) FILTER (WHERE a.spent_shannons>0)::int AS paid_agreements,
    COALESCE(bool_or((SELECT e.status='resolved' FROM activation_outcome_events e
      WHERE e.blocker_id=l.blocker_id AND e.kind='resolution' ORDER BY e.id DESC LIMIT 1)),false) AS confirmed_resolution
    FROM customer_allowances allowance JOIN commerce_agreements a ON a.allowance_id=allowance.id
    LEFT JOIN activation_blocker_agreements l ON l.agreement_id=a.id
    WHERE allowance.invitation_id=$1`,[existing.invitationId])).rows[0];
   return {accepted:existing.accepted,closed:existing.revoked||(!existing.accepted&&+existing.expiresAt<=Date.now()),...progress};
  }
  if(existing)return {invitationId:existing.invitationId,expiresAt:existing.expiresAt,allowanceExpiresAt:existing.allowanceExpiresAt,token};
  const now=Date.now();
  return issueInvite(client,row.organizer_id,row.programme_id,{
   spendingLimit:row.spending_limit,offers:row.offer_terms,
   expiresAt:new Date(now+30*60_000).toISOString(),allowanceExpiresAt:new Date(now+7*86400000).toISOString(),
  },token,row.id);
 });
}

export async function redeemActivationInvite(pool:Pool,user:string,token:string){
 return activationTransaction(pool,async client=>{
  // The programme lock also serializes invite issuance, redemption and checkout.
  const result=await client.query(`SELECT i.id,i.used_by,i.expires_at,p.id AS programme_id,p.community_id,p.status
    FROM invitations i JOIN programmes p ON p.id=i.programme_id WHERE i.token_hash=$1 FOR UPDATE OF p,i`,[digest(token)]);
  const invite=result.rows[0];
  if(!invite||(invite.used_by&&invite.used_by!==user))throw Error('Invitation invalid or used');
  const policy=(await client.query('SELECT * FROM activation_invitation_policies WHERE invitation_id=$1',[invite.id])).rows[0];
  if(policy&&invite.used_by===user){
   const a=(await client.query('SELECT id FROM customer_allowances WHERE invitation_id=$1 AND member_id=$2',[invite.id,user])).rows[0];
   if(!a)throw Error('Invitation invalid or used');
   return {communityId:invite.community_id,programmeId:invite.programme_id,allowanceId:a.id};
  }
  if(invite.status!=='published'||+invite.expires_at<=Date.now())throw Error('Invitation invalid or used');
  let allowanceId:string|undefined;
  if(policy){
   if(policy.revoked_at||+policy.expires_at<=Date.now()||(policy.recipient_id&&policy.recipient_id!==user))throw Error('Invitation invalid or used');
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
  await client.query("INSERT INTO memberships VALUES($1,$2,'member') ON CONFLICT DO NOTHING",[invite.community_id,user]);
  await client.query('UPDATE invitations SET used_by=$1 WHERE id=$2',[user,invite.id]);
  return {communityId:invite.community_id,programmeId:invite.programme_id,...(allowanceId?{allowanceId}:{})};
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

export async function activationAccess(pool:Pool,user:string,programme:string){
 const p=(await pool.query(`SELECT p.status,m.role,ms.id AS milestone_id,ms.definition AS milestone_definition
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
 return {milestone:p.milestone_id?{id:p.milestone_id,definition:p.milestone_definition}:null,allowances,...(invitations?{invitations}:{})};
}
