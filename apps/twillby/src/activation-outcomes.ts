import {randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {activationId,activationTransaction} from './customer-activation.js';

function requiredText(value:unknown,max:number){
 if(typeof value!=='string'||!value.trim()||value.length>max)throw Error('Invalid activation input');
 return value.trim();
}

export async function defineMilestone(pool:Pool,user:string,programme:string,definition:unknown){
 programme=activationId(programme);
 const text=requiredText(definition,2000);
 return activationTransaction(pool,async client=>{
  const allowed=await client.query(`SELECT p.id FROM programmes p JOIN memberships m ON m.community_id=p.community_id
   WHERE p.id=$1 AND m.user_id=$2 AND m.role='organizer' FOR UPDATE OF p`,[programme,user]);
  if(!allowed.rowCount)throw Error('Organizer access required');
  const row=(await client.query(`INSERT INTO activation_milestones(id,programme_id,definition,created_by)
   VALUES($1,$2,$3,$4) RETURNING id,definition`,[randomUUID(),programme,text,user])).rows[0];
  await client.query('UPDATE programmes SET activation_milestone_id=$2 WHERE id=$1',[programme,row.id]);
  return row;
 });
}

export async function createBlocker(pool:Pool,user:string,programme:string,input:any){
 const issue=requiredText(input?.issue,4000);
 const ticket=input.ticketReference==null?null:requiredText(input.ticketReference,500);
 const row=(await pool.query(`INSERT INTO activation_blockers(id,programme_id,member_id,milestone_id,issue,ticket_reference)
  SELECT $1,p.id,$3,p.activation_milestone_id,$4,$5 FROM programmes p
  JOIN memberships m ON m.community_id=p.community_id AND m.user_id=$3
  JOIN customer_allowances a ON a.programme_id=p.id AND a.member_id=m.user_id
  WHERE p.id=$2 AND p.status='published' AND p.activation_milestone_id IS NOT NULL
    AND a.revoked_at IS NULL AND a.expires_at>clock_timestamp()
  RETURNING *`,[randomUUID(),activationId(programme),user,issue,ticket])).rows[0];
 if(!row)throw Error('Activation campaign unavailable');
 return row;
}

export async function linkActivationAgreement(db:Pool|PoolClient,user:string,blockerId:string,agreementId:string){
 blockerId=activationId(blockerId);
 agreementId=activationId(agreementId);
 // One immutable attribution per agreement prevents double-counting expenditure.
 const linked=(await db.query(`INSERT INTO activation_blocker_agreements(agreement_id,blocker_id)
  SELECT a.id,b.id FROM commerce_agreements a JOIN activation_blockers b
    ON b.programme_id=a.programme_id AND b.member_id=a.member_id
  WHERE a.id=$1 AND b.id=$2 AND b.member_id=$3 AND a.funding='sponsored'
  ON CONFLICT (agreement_id) DO NOTHING RETURNING agreement_id,blocker_id`,[agreementId,blockerId,user])).rows[0];
 if(linked)return linked;
 const existing=(await db.query(`SELECT l.agreement_id,l.blocker_id FROM activation_blocker_agreements l
  JOIN activation_blockers b ON b.id=l.blocker_id WHERE l.agreement_id=$1 AND l.blocker_id=$2 AND b.member_id=$3`,
  [agreementId,blockerId,user])).rows[0];
 if(!existing)throw Error('Activation agreement link unavailable');
 return existing;
}

export async function recordActivationOutcome(pool:Pool,user:string,blocker:string,input:any){
 const kind=input?.kind,status=input?.status;
 if(!((kind==='customer_report'||kind==='resolution')&&(status==='resolved'||status==='unresolved'))
    &&!(kind==='milestone'&&(status==='achieved'||status==='not_achieved')))throw Error('Invalid activation input');
 const evidence=requiredText(input.evidence,4000);
 return activationTransaction(pool,async client=>{
  // Serialize observations for the same blocker so event order is stable under concurrent submissions.
  const row=(await client.query(`SELECT b.member_id,m.role FROM activation_blockers b
   JOIN programmes p ON p.id=b.programme_id JOIN memberships m ON m.community_id=p.community_id AND m.user_id=$2
   WHERE b.id=$1 AND (b.member_id=$2 OR m.role='organizer') FOR UPDATE OF b`,[activationId(blocker),user])).rows[0];
  if(!row)throw Error('Activation blocker unavailable');
  if(kind==='customer_report'?row.member_id!==user:row.role!=='organizer')throw Error('Activation outcome authority required');
  return (await client.query(`INSERT INTO activation_outcome_events(blocker_id,actor_id,kind,status,evidence)
    VALUES($1,$2,$3,$4,$5) RETURNING *`,[blocker,user,kind,status,evidence])).rows[0];
 });
}

export async function programmeBlockers(pool:Pool,user:string,programme:string){
 programme=activationId(programme);
 const access=(await pool.query(`SELECT m.role FROM programmes p JOIN memberships m ON m.community_id=p.community_id
  WHERE p.id=$1 AND m.user_id=$2`,[programme,user])).rows[0];
 if(!access)throw Error('Activation campaign unavailable');
 return (await pool.query(`SELECT b.*,ms.definition AS milestone_definition,
  CASE WHEN $3='organizer' THEN u.display_name END AS member_display_name,
  (SELECT jsonb_build_object('observed_at',o.observed_at,'evidence',o.evidence,
    'time_to_milestone_seconds',floor(extract(epoch FROM (o.observed_at-c.created_at))),
    'invitation_issued_at',c.created_at,'assistance_requested_at',request.at,
    'payment_reconciled_at',payment.at,
    'request_to_verification_seconds',CASE WHEN request.at<=o.observed_at THEN floor(extract(epoch FROM (o.observed_at-request.at))) END)
   FROM sponsor_activation_cases c JOIN sponsor_milestone_observations o ON o.case_id=c.id
   LEFT JOIN LATERAL (SELECT min(a.created_at) AS at FROM activation_blocker_agreements l
     JOIN commerce_agreements a ON a.id=l.agreement_id WHERE l.blocker_id=b.id AND a.funding='sponsored') request ON true
   LEFT JOIN LATERAL (SELECT max(unit.finalized_at) AS at FROM activation_blocker_agreements l
     JOIN commerce_agreements a ON a.id=l.agreement_id JOIN commerce_units unit ON unit.agreement_id=a.id
     WHERE l.blocker_id=b.id AND a.funding='sponsored' AND unit.state='settled') payment ON true
   WHERE c.blocker_id=b.id) AS verified_milestone,
  COALESCE((SELECT jsonb_agg(to_jsonb(e) || jsonb_build_object('id',e.id::text) ORDER BY e.id)
    FROM activation_outcome_events e WHERE e.blocker_id=b.id),'[]'::jsonb) AS outcomes,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('id',a.id,'offer_id',a.offer_id,'title',o.title,'kind',o.kind,
    'state',a.state,'spent_shannons',a.spent_shannons::text,'reserved_shannons',a.reserved_shannons::text,
    'has_delivery',EXISTS (SELECT 1 FROM commerce_units u WHERE u.agreement_id=a.id
      AND u.delivery IS NOT NULL AND u.delivery<>'null'::jsonb)) ORDER BY a.created_at,a.id)
    FROM activation_blocker_agreements l JOIN commerce_agreements a ON a.id=l.agreement_id
    JOIN commerce_offers o ON o.id=a.offer_id WHERE l.blocker_id=b.id),'[]'::jsonb) AS assistance
  FROM activation_blockers b JOIN activation_milestones ms ON ms.id=b.milestone_id JOIN users u ON u.id=b.member_id
  WHERE b.programme_id=$1 AND ($3='organizer' OR b.member_id=$2)
  ORDER BY b.created_at DESC,b.id`,[programme,user,access.role])).rows;
}

export async function activationMetrics(pool:Pool,user:string,programme:string){
 programme=activationId(programme);
 const row=(await pool.query(`WITH campaign AS (
   SELECT p.* FROM programmes p JOIN memberships m ON m.community_id=p.community_id
   WHERE p.id=$1 AND m.user_id=$2 AND m.role='organizer'
  ), outcome_counts AS (
   SELECT count(*) FILTER (WHERE resolution.status='resolved') AS resolved,
     count(*) FILTER (WHERE milestone.status='achieved') AS achieved
   FROM campaign p JOIN activation_blockers b ON b.programme_id=p.id
   LEFT JOIN LATERAL (SELECT status FROM activation_outcome_events
     WHERE blocker_id=b.id AND kind='resolution' ORDER BY id DESC LIMIT 1) resolution ON true
   LEFT JOIN LATERAL (SELECT status FROM activation_outcome_events
     WHERE blocker_id=b.id AND kind='milestone' ORDER BY id DESC LIMIT 1) milestone ON true
  ), verified AS (
   SELECT count(*) AS count,COALESCE(sum(spend.total),0) AS spent
   FROM campaign p JOIN activation_blockers b ON b.programme_id=p.id
   JOIN sponsor_activation_cases sc ON sc.blocker_id=b.id
   JOIN sponsor_milestone_observations o ON o.case_id=sc.id
   CROSS JOIN LATERAL (
    SELECT sum(a.spent_shannons) AS total FROM activation_blocker_agreements l
    JOIN commerce_agreements a ON a.id=l.agreement_id WHERE l.blocker_id=b.id AND a.funding='sponsored'
   ) spend
  ), expenditure AS (
   SELECT COALESCE(sum(a.spent_shannons),0) AS sponsored,
     COALESCE(sum(a.spent_shannons) FILTER (WHERE l.agreement_id IS NOT NULL),0) AS linked
   FROM campaign p JOIN commerce_agreements a ON a.programme_id=p.id AND a.funding='sponsored'
   LEFT JOIN activation_blocker_agreements l ON l.agreement_id=a.id
  ), spend_by_service AS (
   SELECT o.id, o.title, o.kind, host.display_name AS host,
     count(*)::text AS runs,
     count(*) FILTER (WHERE a.state IN ('authorized','active','stopping'))::text AS open,
     sum(a.spent_shannons) AS paid
   FROM campaign p JOIN commerce_agreements a ON a.programme_id=p.id
   JOIN commerce_offers o ON o.id=a.offer_id
   JOIN users host ON host.id=o.host_id
   WHERE a.funding='sponsored' AND a.settlement_asset_id=p.settlement_asset_id
   GROUP BY o.id,host.display_name
  )
  SELECT p.settlement_asset_id AS "settlementAssetId",
   COALESCE((SELECT jsonb_agg(jsonb_build_object('offerId',id,'title',title,'kind',kind,
     'host',host,'runs',runs,'open',open,'spentUnits',paid::text) ORDER BY paid DESC,id)
     FROM spend_by_service),'[]'::jsonb) AS "sponsoredSpendByService",
   p.spent::text AS programme_spent_shannons, e.sponsored::text AS sponsored_commerce_spent_shannons,
   e.linked::text AS blocker_linked_spent_shannons, c.resolved::text AS confirmed_resolved_blockers,
   c.achieved::text AS blockers_with_achieved_milestone,
   v.count::text AS verified_milestones,
   v.spent::text AS verified_milestone_spend_shannons,
   round(v.spent/NULLIF(v.count,0),2)::text AS cost_per_verified_milestone_shannons,
   round(e.linked/NULLIF(c.resolved,0),2)::text AS cost_per_confirmed_resolution_shannons
  FROM campaign p CROSS JOIN outcome_counts c CROSS JOIN expenditure e CROSS JOIN verified v`,[programme,user])).rows[0];
 if(!row)throw Error('Organizer access required');
 return row;
}
