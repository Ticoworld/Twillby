import {createHash,randomBytes,randomUUID} from 'node:crypto';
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

export async function issueActivationInvite(pool:Pool,user:string,programme:string,input:any){
 programme=activationId(programme);
 const cap=limit(input?.spendingLimit);
 const expires=new Date(description(input.expiresAt,40));
 const allowanceExpires=new Date(description(input.allowanceExpiresAt,40));
 const recipient=input.recipientId==null?null:activationId(input.recipientId);
 if(!Number.isFinite(+expires)||!Number.isFinite(+allowanceExpires)||+allowanceExpires<+expires
    ||+expires<=Date.now()||+expires>Date.now()+7*86400000)throw Error('Invalid activation input');
 if(!Array.isArray(input.offers)||!input.offers.length||input.offers.length>100)throw Error('Invalid activation input');
 const offers=new Map<string,string|null>();
 for(const entry of input.offers){
  const offer=activationId(entry?.offerId);
  const offerLimit=entry.spendingLimit==null?null:limit(entry.spendingLimit);
  if(offers.has(offer)||(offerLimit!==null&&BigInt(offerLimit)>BigInt(cap)))throw Error('Invalid activation input');
  offers.set(offer,offerLimit);
 }
 return activationTransaction(pool,async client=>{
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
  const invitationId=randomUUID(),token=randomBytes(32).toString('base64url');
  await client.query('INSERT INTO invitations(id,programme_id,token_hash,expires_at) VALUES($1,$2,$3,$4)',[invitationId,programme,digest(token),expires]);
  await client.query(`INSERT INTO activation_invitation_policies(invitation_id,spending_limit,expires_at,recipient_id)
    VALUES($1,$2,$3,$4)`,[invitationId,cap,allowanceExpires,recipient]);
  await client.query(`INSERT INTO activation_invitation_offers(invitation_id,offer_id,spending_limit)
    SELECT $1,offer,cap FROM unnest($2::uuid[],$3::bigint[]) terms(offer,cap)`,
    [invitationId,[...offers.keys()],[...offers.values()]]);
  return {invitationId,token,expiresAt:expires,allowanceExpiresAt:allowanceExpires};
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

export async function activationAccess(pool:Pool,user:string,programme:string){
 const p=(await pool.query(`SELECT p.status,m.role,ms.id AS milestone_id,ms.definition AS milestone_definition
   FROM programmes p JOIN memberships m ON m.community_id=p.community_id
   LEFT JOIN activation_milestones ms ON ms.id=p.activation_milestone_id
   WHERE p.id=$1 AND m.user_id=$2`,[activationId(programme),user])).rows[0];
 if(!p)throw Error('Activation campaign unavailable');
 const allowances=(await pool.query(`SELECT a.id,a.member_id,a.spending_limit,a.reserved,a.spent,a.expires_at,a.revoked_at,
   CASE WHEN $4='organizer' THEN u.display_name END AS member_display_name,
   CASE WHEN $3='published' AND a.revoked_at IS NULL AND a.expires_at>clock_timestamp()
    THEN a.spending_limit-a.reserved-a.spent ELSE 0 END AS remaining,
   COALESCE((SELECT jsonb_agg(jsonb_build_object('offer_id',s.offer_id,'spending_limit',s.spending_limit::text,
     'reserved',s.reserved::text,'spent',s.spent::text,'revoked_at',s.revoked_at,
     'eligible',(s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND o.state='published' AND pr.enabled))
     ORDER BY s.offer_id) FROM commerce_sponsorships s JOIN commerce_offers o ON o.id=s.offer_id
     JOIN commerce_provider_profiles pr ON pr.id=o.profile_id WHERE s.allowance_id=a.id),'[]'::jsonb) AS offers
   FROM customer_allowances a JOIN users u ON u.id=a.member_id
   WHERE a.programme_id=$1 AND ($4='organizer' OR a.member_id=$2) ORDER BY a.id`,
   [programme,user,p.status,p.role])).rows;
 const invitations=p.role==='organizer'?(await pool.query(`SELECT i.id,i.expires_at,i.used_by,s.spending_limit,
   s.expires_at AS allowance_expires_at,s.recipient_id,s.revoked_at
   FROM invitations i JOIN activation_invitation_policies s ON s.invitation_id=i.id
   WHERE i.programme_id=$1 ORDER BY i.expires_at DESC`,[programme])).rows:undefined;
 return {milestone:p.milestone_id?{id:p.milestone_id,definition:p.milestone_definition}:null,allowances,...(invitations?{invitations}:{})};
}
