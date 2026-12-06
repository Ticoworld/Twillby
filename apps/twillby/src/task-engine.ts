import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';

const MAX_SHANNONS=9223372036854775807n;
const amount=(value:string)=>{
  if(!/^[1-9]\d*$/.test(value))throw new Error('Invalid reward amount');
  const parsed=BigInt(value);
  if(parsed>MAX_SHANNONS)throw new Error('Invalid reward amount');
  return parsed;
};

export type TreasuryCapacity={available:string;reserved:string;observedAt:string};

export async function createTask(pool:Pool,organizerId:string,programmeId:string,input:{title:string;description:string;rewardEach:string;maxAwards:number;closesAt?:string}){
  const title=input.title.trim(),description=input.description.trim(),rewardEach=amount(input.rewardEach);
  if(!title||title.length>120||!description||description.length>10000)throw new Error('Invalid task details');
  if(!Number.isSafeInteger(input.maxAwards)||input.maxAwards<1||input.maxAwards>1000)throw new Error('Invalid award count');
  const budget=rewardEach*BigInt(input.maxAwards);
  if(budget>MAX_SHANNONS)throw new Error('Invalid reward amount');
  const closesAt=input.closesAt?new Date(input.closesAt):null;
  if(closesAt&&(!Number.isFinite(closesAt.getTime())||closesAt.getTime()<=Date.now()))throw new Error('Invalid task deadline');
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const programme=await client.query(`SELECT p.id FROM programmes p JOIN memberships m ON m.community_id=p.community_id WHERE p.id=$1 AND m.user_id=$2 AND m.role='organizer' FOR UPDATE OF p`,[programmeId,organizerId]);
    if(!programme.rowCount)throw new Error('Organizer access required');
    const result=await client.query(`INSERT INTO tasks(id,programme_id,created_by,title,description,reward_each,max_awards,reward_budget,state,closes_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'draft',$9) RETURNING *`,[randomUUID(),programmeId,organizerId,title,description,rewardEach.toString(),input.maxAwards,budget.toString(),closesAt]);
    await client.query('COMMIT');
    return result.rows[0];
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}

export async function publishTask(pool:Pool,organizerId:string,taskId:string,capacity:TreasuryCapacity,treasuryReference:string){
  const observed=Date.parse(capacity.observedAt);
  if(!/^(?:0|[1-9]\d*)$/.test(capacity.available)||!/^(?:0|[1-9]\d*)$/.test(capacity.reserved)||!Number.isFinite(observed)||observed>Date.now()+2000||Date.now()-observed>15000)throw new Error('Treasury capacity is stale or invalid');
  const available=BigInt(capacity.available),reportedReserved=BigInt(capacity.reserved);
  const limit=available+reportedReserved;
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const result=await client.query(`SELECT t.*,p.status AS programme_status,p.allocation,p.reserved AS programme_reserved,p.spent AS programme_spent,p.task_reserved AS programme_task_reserved,p.treasury_id,ta.adapter_reference FROM tasks t JOIN programmes p ON p.id=t.programme_id JOIN treasury_accounts ta ON ta.id=p.treasury_id JOIN memberships m ON m.community_id=p.community_id AND m.user_id=$2 AND m.role='organizer' WHERE t.id=$1 FOR UPDATE OF p,ta,t`,[taskId,organizerId]);
    if(!result.rowCount)throw new Error('Organizer access required');
    const task=result.rows[0],budget=BigInt(task.reward_budget);
    if(task.state!=='draft'||task.programme_status!=='published')throw new Error('Task or programme is not publishable');
    if(task.closes_at&&new Date(task.closes_at).getTime()<=Date.now())throw new Error('Invalid task deadline');
    if(task.adapter_reference!==treasuryReference)throw new Error('Programme treasury is not connected');
    const held=await client.query('SELECT COALESCE(SUM(reserved+task_reserved),0)::text AS total FROM programmes WHERE treasury_id=$1',[task.treasury_id]);
    if(BigInt(held.rows[0].total)+budget>limit)throw new Error('Treasury capacity exceeded');
    if(BigInt(task.programme_reserved)+BigInt(task.programme_spent)+BigInt(task.programme_task_reserved)+budget>BigInt(task.allocation))throw new Error('Programme allocation exceeded');
    await client.query("UPDATE programmes SET task_reserved=task_reserved+$1 WHERE id=$2",[budget.toString(),task.programme_id]);
    const published=await client.query("UPDATE tasks SET state='published',reserved_shannons=reward_budget,updated_at=now() WHERE id=$1 RETURNING *",[taskId]);
    await client.query('COMMIT');
    return published.rows[0];
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}

export async function listTasks(pool:Pool,userId:string,programmeId:string){
  const result=await pool.query(`SELECT t.id,t.programme_id,t.title,t.description,t.reward_each::text,t.max_awards,t.reward_budget::text,t.reserved_shannons::text,t.approved_awards,t.released_shannons::text,t.state,t.closes_at,t.created_at,m.role AS viewer_role,(SELECT count(*)::text FROM task_submissions s WHERE s.task_id=t.id) AS submission_count,mine.id AS my_submission_id,mine.state AS my_submission_state,r.state AS my_reward_state,r.amount_shannons::text AS my_reward_amount FROM tasks t JOIN programmes p ON p.id=t.programme_id JOIN memberships m ON m.community_id=p.community_id AND m.user_id=$2 LEFT JOIN task_submissions mine ON mine.task_id=t.id AND mine.member_id=$2 LEFT JOIN member_rewards r ON r.submission_id=mine.id WHERE t.programme_id=$1 AND (m.role='organizer' OR t.state<>'draft') ORDER BY t.created_at DESC`,[programmeId,userId]);
  return result.rows;
}

export async function submitTask(pool:Pool,memberId:string,taskId:string,input:{idempotencyKey:string;contribution:string}){
  const key=input.idempotencyKey.trim(),contribution=input.contribution.trim();
  if(!key||key.length>128||contribution.length<20||contribution.length>10000)throw new Error('Invalid submission');
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const task=await client.query(`SELECT t.id,t.state,t.closes_at,t.approved_awards,t.max_awards,p.community_id,m.role FROM tasks t JOIN programmes p ON p.id=t.programme_id JOIN memberships m ON m.community_id=p.community_id AND m.user_id=$2 WHERE t.id=$1 FOR UPDATE OF t`,[taskId,memberId]);
    if(!task.rowCount||task.rows[0].role!=='member')throw new Error('Community membership required');
    const t=task.rows[0];
    const existing=await client.query('SELECT * FROM task_submissions WHERE task_id=$1 AND member_id=$2',[taskId,memberId]);
    if(existing.rowCount){
      if(existing.rows[0].idempotency_key===key&&existing.rows[0].contribution===contribution){await client.query('COMMIT');return existing.rows[0];}
      if(existing.rows[0].idempotency_key===key)throw new Error('Idempotency key reused with different contribution');
      throw new Error('A submission already exists for this task');
    }
    if(t.state!=='published'||(t.closes_at&&new Date(t.closes_at).getTime()<=Date.now())||t.approved_awards>=t.max_awards)throw new Error('Task is not accepting submissions');
    const inserted=await client.query("INSERT INTO task_submissions(id,task_id,member_id,idempotency_key,contribution,state) VALUES($1,$2,$3,$4,$5,'submitted') RETURNING *",[randomUUID(),taskId,memberId,key,contribution]);
    await client.query("INSERT INTO activity(id,community_id,actor_id,kind,details) VALUES($1,$2,$3,'task_submitted',jsonb_build_object('taskId',$4::uuid,'submissionId',$5::uuid))",[randomUUID(),t.community_id,memberId,taskId,inserted.rows[0].id]);
    await client.query('COMMIT');
    return inserted.rows[0];
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}

export async function listTaskSubmissions(pool:Pool,viewerId:string,taskId:string){
  const result=await pool.query(`SELECT s.id,s.task_id,s.member_id,u.display_name,s.contribution,s.state,s.submitted_at,s.reviewed_at,s.reviewed_by,r.state AS reward_state,r.amount_shannons::text AS reward_amount,m.role AS viewer_role FROM task_submissions s JOIN tasks t ON t.id=s.task_id JOIN programmes p ON p.id=t.programme_id JOIN memberships m ON m.community_id=p.community_id AND m.user_id=$2 JOIN users u ON u.id=s.member_id LEFT JOIN member_rewards r ON r.submission_id=s.id WHERE s.task_id=$1 AND (m.role='organizer' OR s.member_id=$2) ORDER BY s.submitted_at`,[taskId,viewerId]);
  return result.rows;
}

export async function reviewSubmission(pool:Pool,organizerId:string,submissionId:string,decision:'approve'|'reject'){
  if(decision!=='approve'&&decision!=='reject')throw new Error('Invalid review decision');
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const selected=await client.query(`SELECT s.id,s.task_id,s.member_id,s.state AS submission_state,t.state AS task_state,t.reward_each,p.community_id,m.role FROM task_submissions s JOIN tasks t ON t.id=s.task_id JOIN programmes p ON p.id=t.programme_id JOIN memberships m ON m.community_id=p.community_id AND m.user_id=$2 AND m.role='organizer' WHERE s.id=$1 FOR UPDATE OF t,s`,[submissionId,organizerId]);
    if(!selected.rowCount)throw new Error('Organizer access required');
    const row=selected.rows[0];
    if(row.submission_state!=='submitted'||row.task_state!=='published')throw new Error('Submission is not awaiting review');
    let reward=null;
    if(decision==='approve'){
      const awarded=await client.query("UPDATE tasks SET approved_awards=approved_awards+1,updated_at=now() WHERE id=$1 AND state='published' AND approved_awards<max_awards RETURNING approved_awards",[row.task_id]);
      if(!awarded.rowCount)throw new Error('All task awards are already allocated');
      reward=(await client.query("INSERT INTO member_rewards(id,task_id,submission_id,member_id,amount_shannons,state,approved_by) VALUES($1,$2,$3,$4,$5,'approved_unpaid',$6) RETURNING *",[randomUUID(),row.task_id,row.id,row.member_id,row.reward_each,organizerId])).rows[0];
    }
    await client.query('UPDATE task_submissions SET state=$2,reviewed_by=$3,reviewed_at=now() WHERE id=$1',[row.id,decision==='approve'?'approved':'rejected',organizerId]);
    await client.query('INSERT INTO activity(id,community_id,actor_id,kind,details) VALUES($1,$2,$3,$4,jsonb_build_object(\'taskId\',$5::uuid,\'submissionId\',$6::uuid,\'decision\',$7::text,\'rewardState\',$8::text))',[randomUUID(),row.community_id,organizerId,decision==='approve'?'task_reward_approved':'task_submission_rejected',row.task_id,row.id,decision,reward?'approved_unpaid':null]);
    await client.query('COMMIT');
    return {submissionId:row.id,state:decision==='approve'?'approved':'rejected',reward:reward?{id:reward.id,state:reward.state,amountShannons:reward.amount_shannons}:null};
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}

export async function closeTask(pool:Pool,organizerId:string,taskId:string){
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const selected=await client.query(`SELECT t.*,p.id AS programme_id,p.task_reserved AS programme_task_reserved,ta.id AS treasury_account_id,m.role FROM tasks t JOIN programmes p ON p.id=t.programme_id JOIN treasury_accounts ta ON ta.id=p.treasury_id JOIN memberships m ON m.community_id=p.community_id AND m.user_id=$2 AND m.role='organizer' WHERE t.id=$1 FOR UPDATE OF p,ta,t`,[taskId,organizerId]);
    if(!selected.rowCount)throw new Error('Organizer access required');
    const task=selected.rows[0];
    if(task.state==='closed'){await client.query('COMMIT');return {id:task.id,state:'closed',releasedShannons:task.released_shannons};}
    const pending=await client.query("SELECT 1 FROM task_submissions WHERE task_id=$1 AND state='submitted' LIMIT 1",[taskId]);
    if(pending.rowCount)throw new Error('Review submitted work before closing this task');
    const outstanding=await client.query("SELECT COALESCE(SUM(amount_shannons),0)::text AS total FROM member_rewards WHERE task_id=$1 AND state IN ('approved_unpaid','payout_pending','ambiguous')",[taskId]);
    const reserved=BigInt(task.reserved_shannons),due=BigInt(outstanding.rows[0].total);
    if(due>reserved)throw new Error('Task reward ledger requires reconciliation');
    const release=reserved-due;
    await client.query('UPDATE programmes SET task_reserved=task_reserved-$1 WHERE id=$2',[release.toString(),task.programme_id]);
    const closed=await client.query("UPDATE tasks SET state='closed',reserved_shannons=$2,released_shannons=released_shannons+$3,closed_at=now(),updated_at=now() WHERE id=$1 RETURNING *",[taskId,due.toString(),release.toString()]);
    await client.query("INSERT INTO activity(id,community_id,actor_id,kind,details) SELECT $1,p.community_id,$2,'task_closed',jsonb_build_object('taskId',$3::uuid,'releasedShannons',$4::text) FROM programmes p WHERE p.id=$5",[randomUUID(),organizerId,taskId,release.toString(),task.programme_id]);
    await client.query('COMMIT');
    return {id:closed.rows[0].id,state:'closed',releasedShannons:release.toString(),reservedForUnpaidRewards:due.toString()};
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}

export async function listMemberRewards(pool:Pool,memberId:string){
  const result=await pool.query(`SELECT r.id,r.task_id,t.title,t.programme_id,r.amount_shannons::text,r.state,r.approved_at,r.paid_at,
    latest.id AS payout_attempt_id,latest.state AS payout_attempt_state
    FROM member_rewards r JOIN tasks t ON t.id=r.task_id
    LEFT JOIN LATERAL (SELECT id,state FROM reward_payout_attempts WHERE reward_id=r.id ORDER BY attempt_number DESC LIMIT 1) latest ON true
    WHERE r.member_id=$1 ORDER BY r.approved_at DESC`,[memberId]);
  return result.rows;
}

/** Account capacity and reward liabilities are presented separately from spendable money. */
export async function memberAccountSummary(pool:Pool,memberId:string){
  const result=await pool.query(`SELECT
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'network',network,'state',state,'accountKind',account_kind,'controlVerifiedAt',control_verified_at,'observedLocalShannons',verification_evidence->'independentObservation'->>'localShannons','closure',verification_evidence->'closure',
      'inboundCapacityShannons',inbound_capacity_shannons::text,
      'verifiedAt',verified_at
    ) ORDER BY network) FROM member_payment_accounts WHERE member_id=$1),'[]'::jsonb) AS accounts,
    (SELECT jsonb_build_object(
      'settled_lifetime_shannons',COALESCE(SUM(amount_shannons) FILTER(WHERE state='paid'),0)::text,
      'approved_unpaid_shannons',COALESCE(SUM(amount_shannons) FILTER(WHERE state='approved_unpaid'),0)::text,
      'payout_pending_shannons',COALESCE(SUM(amount_shannons) FILTER(WHERE state='payout_pending'),0)::text,
      'needs_reconciliation_shannons',COALESCE(SUM(amount_shannons) FILTER(WHERE state='ambiguous'),0)::text
    ) FROM member_rewards WHERE member_id=$1) AS rewards`,[memberId]);
  if(!result.rowCount)throw new Error('Member account summary unavailable');
  return result.rows[0];
}
