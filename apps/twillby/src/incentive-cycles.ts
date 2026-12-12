import {createHash,randomUUID} from 'node:crypto';
import type {Pool,PoolClient} from 'pg';
import {activationId,activationTransaction,authenticatedIntegration,createSponsorIntegrationInTransaction,issueInvite,issueSponsoredSessionForIntegration,organizer,recordSponsorMilestone,sponsorRequestKey} from './customer-activation.js';

import {activeSponsoredAgreement} from './sponsored-session-store.js';

const digest=(value:string)=>createHash('sha256').update(value).digest('hex');
const activityPattern=/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,79}$/;
const validCount=(value:unknown,max:number):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=1&&value<=max;
const date=(value:unknown)=>new Date(typeof value==='string'&&value.length<=40?value:'');
const issueFor=(activity:string)=>'Redeem the sponsored benefit earned for '+activity+'.';

export function createIncentiveCycle(pool:Pool,user:string,programme:string,input:any){
 programme=activationId(programme);
 const existingIntegrationId=input?.integrationId?activationId(input.integrationId):null;
 if(!existingIntegrationId&&!input?.integration)throw Error('Invalid activation input');
 const {activity,threshold,maxAwards}=input;
 const mode=input.confirmationMode??'integration';
 if(!['integration','merchant'].includes(mode))throw Error('Invalid activation input');
 const label=input.label==null?null:typeof input.label==='string'?input.label.trim():'';
 if(label!==null&&(!label||label.length>120))throw Error('Invalid activation input');
 const redeemBy=date(input.redeemBy),closesAt=input.closesAt==null?redeemBy:date(input.closesAt);
 if(typeof activity!=='string'||!activityPattern.test(activity)||!validCount(threshold,1000)||
    !validCount(maxAwards,100000)||!Number.isFinite(+redeemBy)||!Number.isFinite(+closesAt)||
    +redeemBy<+closesAt||+redeemBy>Date.now()+60*86400000)throw Error('Invalid activation input');
 return activationTransaction(pool,async client=>{
  await organizer(client,user,programme);
  const created=existingIntegrationId?null:await createSponsorIntegrationInTransaction(client,user,programme,input.integration);
  const integrationId=existingIntegrationId??created.id;
  const integration=(await client.query(`SELECT i.id,i.spending_limit,i.offer_terms,i.expires_at,i.organizer_id,p.settlement_asset_id FROM sponsor_integrations i JOIN programmes p ON p.id=i.programme_id
    WHERE i.id=$1 AND i.programme_id=$2 AND i.revoked_at IS NULL FOR UPDATE OF i`,[integrationId,programme])).rows[0];
  if(!integration||+integration.expires_at<+redeemBy||+closesAt<=Date.now())throw Error('Incentive cycle unavailable');
  await organizer(client,integration.organizer_id,programme);
  const existing=(await client.query(`SELECT id,activity,threshold,max_awards,closes_at,redeem_by,award_shannons
    FROM incentive_cycles WHERE integration_id=$1 AND activity=$2 AND threshold=$3 AND max_awards=$4
      AND closes_at=$5 AND redeem_by=$6 AND label IS NOT DISTINCT FROM $7 AND confirmation_mode=$8`,
   [integrationId,activity,threshold,maxAwards,closesAt,redeemBy,label,mode])).rows[0];
  if(existing){

   return {id:existing.id,integrationId,activity,threshold,maxAwards,closesAt,redeemBy,settlementAssetId:integration.settlement_asset_id,awardUnits:existing.award_shannons,...(integration.settlement_asset_id==='CKB'?{awardShannons:existing.award_shannons}:{})};
  }
  if((await client.query(`SELECT 1 FROM incentive_cycles WHERE integration_id=$1 AND closed_at IS NULL AND closes_at>clock_timestamp()
   UNION ALL
   SELECT 1 FROM activation_invitation_policies i WHERE i.sponsor_integration_id=$1
   AND NOT EXISTS (SELECT 1 FROM incentive_cycles c WHERE c.integration_id=$1) LIMIT 1`,[integrationId])).rowCount)
   throw Error('Incentive cycle conflict');
  const campaign=(await client.query(`SELECT p.status,p.activation_milestone_id,t.physical_account_id,
    (p.allocation::numeric-p.reserved-p.task_reserved-p.spent)::text AS headroom
    FROM programmes p JOIN treasury_accounts t ON t.id=p.treasury_id WHERE p.id=$1 FOR UPDATE OF p`,[programme])).rows[0];
  if(campaign?.status!=='published'||!campaign.physical_account_id||!campaign.activation_milestone_id)
   throw Error('Activation campaign unavailable');
  const eligible=await client.query(`SELECT o.id FROM commerce_offers o JOIN commerce_provider_profiles p ON p.id=o.profile_id
    WHERE o.programme_id=$1 AND o.id=ANY($2::uuid[]) AND o.state='published' AND p.enabled`,
   [programme,integration.offer_terms.map((term:{offerId:string})=>term.offerId)]);
  if(eligible.rowCount!==integration.offer_terms.length)throw Error('Activation offers unavailable');
  const {rows:[budget]}=await client.query('SELECT activation_unreserved_permissions($1)::text AS promised',[programme]);
  if(BigInt(budget.promised)+BigInt(integration.spending_limit)*BigInt(maxAwards)>BigInt(campaign.headroom))
   throw Error('Programme allocation exceeded');
  const id=randomUUID();
  await client.query(`INSERT INTO incentive_cycles(id,integration_id,programme_id,activity,threshold,max_awards,closes_at,redeem_by,award_shannons,label,confirmation_mode)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,[id,integrationId,programme,activity,threshold,maxAwards,closesAt,redeemBy,integration.spending_limit,label,mode]);
  return {id,integrationId,activity,label,threshold,maxAwards,closesAt,redeemBy,settlementAssetId:integration.settlement_asset_id,awardUnits:integration.spending_limit,...(integration.settlement_asset_id==='CKB'?{awardShannons:integration.spending_limit}:{}),confirmationMode:mode,...(created&&mode==='integration'?{secret:created.secret}:{})};
 });
}

export async function listIncentiveCycles(pool:Pool,user:string,programme:string){
 programme=activationId(programme);
 await organizer(pool,user,programme);
 return (await pool.query(`SELECT c.id,c.integration_id AS "integrationId",i.name,c.activity,c.threshold,
  c.max_awards AS "maxAwards",c.awarded,program.settlement_asset_id AS "settlementAssetId",c.award_shannons AS "awardUnits",CASE WHEN program.settlement_asset_id='CKB' THEN c.award_shannons END AS "awardShannons",c.closes_at AS "closesAt",
  c.redeem_by AS "redeemBy",c.closed_at AS "closedAt",i.revoked_at AS "revokedAt",i.offer_terms AS offers,
  COALESCE(c.label,regexp_replace(c.activity,'[._:-]+',' ','g')) AS label,
  c.confirmation_mode AS "confirmationMode",c.awarded AS unlocked,m.participants,m.redeemed,m.reserved,m.spent,
  CASE WHEN c.closed_at IS NULL AND c.closes_at>clock_timestamp() AND i.expires_at>clock_timestamp() AND i.revoked_at IS NULL
    THEN ((c.max_awards-c.awarded)::numeric*c.award_shannons)::text ELSE '0' END AS "unallocatedShannons"
  FROM incentive_cycles c JOIN sponsor_integrations i ON i.id=c.integration_id JOIN programmes program ON program.id=c.programme_id
  CROSS JOIN LATERAL (SELECT count(*) FILTER (WHERE p.progress>0)::int AS participants,
    count(*) FILTER (WHERE a.spent>0)::int AS redeemed,
    COALESCE(sum(a.reserved),0)::text AS reserved,COALESCE(sum(a.spent),0)::text AS spent
    FROM incentive_participants p LEFT JOIN sponsor_activation_cases sc ON sc.id=p.case_id
    LEFT JOIN customer_allowances a ON a.invitation_id=sc.invitation_id WHERE p.cycle_id=c.id) m
  WHERE c.programme_id=$1 ORDER BY c.redeem_by DESC,c.id`,[programme])).rows;
}

export function closeIncentiveCycle(pool:Pool,user:string,programme:string,id:string){
 return activationTransaction(pool,async client=>{
  await organizer(client,user,activationId(programme));
  const {rows:[cycle]}=await client.query(`SELECT c.id FROM incentive_cycles c JOIN sponsor_integrations i ON i.id=c.integration_id
    WHERE c.id=$1 AND c.programme_id=$2 FOR UPDATE OF i`,[activationId(id),programme]);
  if(!cycle)throw Error('Incentive cycle unavailable');
  await client.query('SELECT 1 FROM programmes WHERE id=$1 FOR UPDATE',[programme]);
  const {rows:[result]}=await client.query(`UPDATE incentive_cycles SET closed_at=COALESCE(closed_at,clock_timestamp())
    WHERE id=$1 RETURNING id,closed_at AS "closedAt"`,[id]);
  return result;
 });
}

export async function listMerchantPasses(pool:Pool,customer:string){
 return (await pool.query(`SELECT pass.id AS "passId",c.id AS "cycleId",c.activity,c.label,c.threshold,c.redeem_by AS "redeemBy",
   i.name,programme.settlement_asset_id AS "settlementAssetId",b.name AS "businessName",COALESCE(p.progress,0) AS progress,p.case_id IS NOT NULL AS unlocked
   FROM merchant_incentive_passes pass JOIN incentive_cycles c ON c.id=pass.cycle_id
   JOIN sponsor_integrations i ON i.id=c.integration_id
   JOIN programmes programme ON programme.id=c.programme_id JOIN communities b ON b.id=programme.community_id
   LEFT JOIN incentive_participants p ON p.cycle_id=c.id AND p.subject_hash=encode(sha256(convert_to(pass.id::text,'UTF8')),'hex')
   WHERE pass.customer_id=$1 ORDER BY pass.created_at DESC`,[customer])).rows;
}

export function listMerchantProgrammePasses(pool:Pool,actor:string,programme:string,rawCycle:string,rawAfter?:string){
 const cycleId=activationId(rawCycle);
 const after=rawAfter===undefined?null:activationId(rawAfter);
 return activationTransaction(pool,async client=>{
  await organizer(client,actor,activationId(programme));
  const cycle=(await client.query("SELECT threshold FROM incentive_cycles WHERE id=$1 AND programme_id=$2 AND confirmation_mode='merchant'",[cycleId,programme])).rows[0];
  if(!cycle)throw Error('Incentive cycle unavailable');
  const {rows}=await client.query(`SELECT pass.id AS "passId",pass.created_at AS "joinedAt",
   COALESCE(p.progress,0) AS progress,p.case_id IS NOT NULL AS unlocked
   FROM merchant_incentive_passes pass LEFT JOIN incentive_participants p ON p.cycle_id=pass.cycle_id
    AND p.subject_hash=encode(sha256(convert_to(pass.id::text,'UTF8')),'hex')
   WHERE pass.cycle_id=$1 AND ($2::uuid IS NULL OR pass.id>$2) ORDER BY pass.id LIMIT 51`,[cycleId,after]);
  const items=rows.slice(0,50);
  return {threshold:cycle.threshold,items,nextCursor:rows.length>50?items[49].passId:null};
 });
}

export function merchantIncentive(pool:Pool,actor:string,rawCycle:unknown,action:'join'|'confirm'|'status'|'handoff',input?:any){
 const cycleId=activationId(rawCycle);
 const passId=action==='confirm'?activationId(input?.passId):null;
 const reference=action==='confirm'?input?.reference:null;
 if(action==='confirm'&&(typeof reference!=='string'||!reference.trim()||reference.length>128))
  throw Error('Invalid activation input');
 return activationTransaction(pool,async client=>{
  const {rows:[integration]}=await client.query(`SELECT i.*,p.settlement_asset_id FROM sponsor_integrations i
    JOIN incentive_cycles c ON c.integration_id=i.id JOIN programmes p ON p.id=c.programme_id
    WHERE c.id=$1 AND c.confirmation_mode='merchant' AND i.revoked_at IS NULL
      AND i.expires_at>clock_timestamp() AND p.status='published' FOR UPDATE OF i`,[cycleId]);
  if(!integration)throw Error('Incentive cycle unavailable');
  await organizer(client,integration.organizer_id,integration.programme_id);
  const {rows:[cycle]}=await client.query('SELECT * FROM incentive_cycles WHERE id=$1',[cycleId]);
  if(action==='confirm')await organizer(client,actor,integration.programme_id);
  let {rows:[pass]}=await client.query(`SELECT id FROM merchant_incentive_passes WHERE cycle_id=$1 AND
    CASE WHEN $2::uuid IS NULL THEN customer_id=$3 ELSE id=$2 END`,[cycleId,passId,actor]);
  if(!pass&&action==='join'){
   if(cycle.closed_at||+cycle.closes_at<=Date.now())throw Error('Incentive cycle unavailable');
   pass=(await client.query(`INSERT INTO merchant_incentive_passes (id,cycle_id,customer_id)
     VALUES($1,$2,$3) RETURNING id`,[randomUUID(),cycleId,actor])).rows[0];
  }
  if(!pass)throw Error('Incentive cycle unavailable');
  const eventHash=reference===null?null:digest('merchant-reference:'+reference.trim().toLowerCase());
  const progress=await applyIncentiveActivity(client,integration,cycle,digest(pass.id),
   action==='confirm'?'events':action==='handoff'?'handoff':'status',eventHash,cycle.activity,
   action==='confirm'?actor:undefined);
  if(action==='status'||action==='join'){
   const participant=(await client.query('SELECT case_id FROM incentive_participants WHERE cycle_id=$1 AND subject_hash=$2',[cycleId,digest(pass.id)])).rows[0];
   const activeAgreement='state' in progress&&progress.state==='unlocked'&&participant?.case_id?await activeSponsoredAgreement(client,participant.case_id):null;
   return {...progress,passId:pass.id,activeAgreement};
  }
  return {...progress,passId:pass.id};
 });
}

export async function sponsorIncentive(pool:Pool,secret:string,input:any,action:'events'|'status'|'handoff'){
 const cycleId=activationId(input?.cycleId);
 const subject=sponsorRequestKey(input?.subject),subjectHash=digest(subject);
 const eventHash=action==='events'?digest(sponsorRequestKey(input?.eventId)):null;
 const result=await activationTransaction(pool,async client=>{
  const integration=await authenticatedIntegration(client,secret);
  const cycle=(await client.query(`SELECT * FROM incentive_cycles WHERE id=$1 AND integration_id=$2`,
   [cycleId,integration.id])).rows[0];
  if(!cycle||cycle.confirmation_mode!=='integration')throw Error('Incentive cycle unavailable');
  return applyIncentiveActivity(client,integration,cycle,subjectHash,action,eventHash,input.activity);
 });
 if(action==='events'&&input?.confirmOutcome===true){
  const outcome=await activationTransaction(pool,async client=>{
   const integration=await authenticatedIntegration(client,secret);
   return (await client.query(`SELECT p.case_id,p.request_key FROM incentive_participants p
    JOIN incentive_cycles c ON c.id=p.cycle_id JOIN sponsor_activation_cases a ON a.id=p.case_id
    WHERE p.cycle_id=$1 AND p.subject_hash=$2 AND c.integration_id=$3 AND a.blocker_id IS NOT NULL`,[cycleId,subjectHash,integration.id])).rows[0];
  });
  if(outcome)await recordSponsorMilestone(pool,secret,{caseId:outcome.case_id,requestKey:outcome.request_key,eventId:input.eventId,evidence:input.outcomeEvidence});
 }
 return result;
}

async function applyIncentiveActivity(client:PoolClient,integration:any,cycle:any,subjectHash:string,
 action:'events'|'status'|'handoff',eventHash:string|null,activity?:string,confirmedBy?:string){
 const cycleId=cycle.id;
  let participant=(await client.query(`SELECT progress,case_id,request_key FROM incentive_participants
    WHERE cycle_id=$1 AND subject_hash=$2`,[cycleId,subjectHash])).rows[0];
  let eventStatus:'counted'|'duplicate'|'closed'|'complete'|undefined;
  if(eventHash){
   if(activity!==cycle.activity)throw Error('Incentive event conflict');
   const prior=(await client.query(`SELECT e.subject_hash,e.cycle_id FROM incentive_events e JOIN incentive_cycles c ON c.id=e.cycle_id
     WHERE c.integration_id=$1 AND e.event_hash=$2`,[integration.id,eventHash])).rows[0];
   if(prior&&(prior.subject_hash!==subjectHash||prior.cycle_id!==cycleId))throw Error('Incentive event conflict');
   eventStatus=prior?'duplicate':cycle.closed_at||+cycle.closes_at<=Date.now()?'closed':'complete';
   if(!prior&&!cycle.closed_at&&+cycle.closes_at>Date.now()){
    const campaign=(await client.query(`SELECT status,activation_milestone_id FROM programmes WHERE id=$1 FOR UPDATE`,
     [cycle.programme_id])).rows[0];
    if(campaign?.status!=='published')throw Error('Activation campaign unavailable');
    if(+cycle.closes_at<=Date.now())throw Error('Incentive cycle unavailable');
    await client.query(`INSERT INTO incentive_participants(cycle_id,subject_hash) VALUES($1,$2)
      ON CONFLICT DO NOTHING`,[cycleId,subjectHash]);
    await client.query('INSERT INTO incentive_events(cycle_id,event_hash,subject_hash,confirmed_by) VALUES($1,$2,$3,$4)',[cycleId,eventHash,subjectHash,confirmedBy??null]);
    if(!participant?.case_id&&cycle.awarded<cycle.max_awards){
    eventStatus='counted';
    participant=(await client.query(`UPDATE incentive_participants SET progress=progress+1
      WHERE cycle_id=$1 AND subject_hash=$2 RETURNING progress,case_id,request_key`,[cycleId,subjectHash])).rows[0];
    if(participant.progress===cycle.threshold){
     await client.query('UPDATE incentive_cycles SET awarded=awarded+1 WHERE id=$1',[cycleId]);
     const memberId=randomUUID(),caseId=randomUUID(),requestKey=randomUUID();
     await client.query('INSERT INTO users(id,display_name,email) VALUES($1,$2,$3)',
      [memberId,'Sponsored customer',memberId+'@sponsored.twillby.invalid']);
     const expiry=cycle.redeem_by.toISOString();
     const invite=await issueInvite(client,integration.organizer_id,cycle.programme_id,{
      spendingLimit:cycle.award_shannons,offers:integration.offer_terms,recipientId:memberId,
      expiresAt:expiry,allowanceExpiresAt:expiry,
     },undefined,integration.id);
     await client.query(`INSERT INTO sponsor_activation_cases(id,integration_id,request_hash,invitation_id,milestone_id,issue)
       VALUES($1,$2,$3,$4,$5,$6)`,[caseId,integration.id,digest(requestKey),invite.invitationId,
      campaign.activation_milestone_id,issueFor(cycle.activity)]);
     await client.query('INSERT INTO sponsored_sessions(case_id,subject_hash,member_id) VALUES($1,$2,$3)',
      [caseId,subjectHash,memberId]);
     await client.query(`UPDATE incentive_participants SET case_id=$3,request_key=$4
       WHERE cycle_id=$1 AND subject_hash=$2`,[cycleId,subjectHash,caseId,requestKey]);
     participant.case_id=caseId;
    }
    }
   }
  }
  const now=Date.now();
  const state=participant?.case_id&&now<+cycle.redeem_by?'unlocked':
   cycle.closed_at||now>=+cycle.closes_at?'expired':cycle.awarded>=cycle.max_awards?'capacity_exhausted':'earning';
  if(action==='handoff'){
   if(state!=='unlocked')throw Error('Incentive award required');
   return issueSponsoredSessionForIntegration(client,integration,digest(participant.request_key),subjectHash,issueFor(cycle.activity));
  }
  return {cycleId,confirmationMode:cycle.confirmation_mode,activity:cycle.activity,label:cycle.label??cycle.activity.replace(/[._:-]+/g,' '),progress:participant?.progress??0,threshold:cycle.threshold,
   state,redeemBy:cycle.redeem_by,settlementAssetId:integration.settlement_asset_id??'CKB',awardUnits:cycle.award_shannons,...((integration.settlement_asset_id??'CKB')==='CKB'?{awardShannons:cycle.award_shannons}:{}),...(confirmedBy&&eventStatus?{eventStatus,alreadyCounted:eventStatus==='duplicate'}:{})};
}
