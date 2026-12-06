import {test} from 'node:test';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {prepareRewardPayout,dispatchRewardPayout,reconcileRewardPayout} from '../build/reward-payout-engine.js';

const database=process.env.PGDATABASE||'';
const safeTestDatabase=process.env.TWILLBY_TEST_DATABASE==='1'&&/(^|[_-])test([_-]|$)/i.test(database);

test('member reward payout binds a verified account, dispatches once, and reconciles without releasing ambiguity',{skip:!safeTestDatabase},async()=>{
  const pool=new pg.Pool({host:process.env.PGHOST,port:Number(process.env.PGPORT),database,user:process.env.PGUSER});
  const [organizer,memberOne,memberTwo,community,treasury,programme,task,submissionOne,submissionTwo,rewardOne,rewardTwo,accountOne,accountTwo]=Array.from({length:13},randomUUID);
  const keyOne='12'.repeat(32),keyTwo='34'.repeat(32);
  const hashOne='0x'+'ab'.repeat(32),hashTwo='0x'+'cd'.repeat(32),hashThree='0x'+'ef'.repeat(32);
  const invoiceData=new Map([
    ['member-invoice-one',{paymentHash:hashOne,destination:'02'+keyOne,asset:'CKB',amount:'1000000',expiresAt:new Date(Date.now()+3_600_000).toISOString()}],
    ['member-invoice-two',{paymentHash:hashTwo,destination:'03'+keyTwo,asset:'CKB',amount:'1000000',expiresAt:new Date(Date.now()+3_600_000).toISOString()}],
    ['member-invoice-retry',{paymentHash:hashThree,destination:'03'+keyTwo,asset:'CKB',amount:'1000000',expiresAt:new Date(Date.now()+3_600_000).toISOString()}],
  ]);
  const adapter={
    capacity:async()=>({available:'1000000',reserved:'2000000',observedAt:new Date().toISOString()}),
    decodeInvoice:async(invoice)=>{const result=invoiceData.get(invoice);if(!result)throw Error('unknown test invoice');return result;},
  };
  const sends=[];
  const sendResults=[
    {state:'ambiguous',evidence:{paymentHash:hashOne}},
    {state:'failed',evidence:{notDispatched:true}},
    {state:'pending',evidence:{paymentHash:hashThree}},
  ];
  adapter.payAuthorized=async(input)=>{sends.push(input);return sendResults.shift()??{state:'ambiguous'};};
  const statuses=[];
  adapter.reconcile=async(_reference,paymentHash)=>statuses.shift()??{state:'ambiguous',evidence:{paymentHash}};
  await pool.query('CREATE TABLE IF NOT EXISTS reward_payout_test_jobs(attempt_id uuid PRIMARY KEY)');
  await pool.query('TRUNCATE reward_payout_test_jobs');
  try{
    await pool.query('INSERT INTO users(id,display_name,email) VALUES($1,$2,$3),($4,$5,$6),($7,$8,$9)',[
      organizer,'Payout organizer',`${organizer}@test.invalid`,memberOne,'Payout member one',`${memberOne}@test.invalid`,memberTwo,'Payout member two',`${memberTwo}@test.invalid`,
    ]);
    await pool.query('INSERT INTO communities(id,name,organizer_id) VALUES($1,$2,$3)',[community,'Reward payout test',organizer]);
    await pool.query("INSERT INTO memberships(community_id,user_id,role) VALUES($1,$2,'organizer'),($1,$3,'member'),($1,$4,'member')",[community,organizer,memberOne,memberTwo]);
    await pool.query('INSERT INTO treasury_accounts(id,community_id,custody_description,adapter_reference) VALUES($1,$2,$3,$4)',[treasury,community,'Isolated integration fixture',treasury]);
    await pool.query("INSERT INTO programmes(id,community_id,treasury_id,name,status,allocation,task_reserved) VALUES($1,$2,$3,$4,'published',3000000,2000000)",[programme,community,treasury,'Payout programme']);
    await pool.query(`INSERT INTO tasks(id,programme_id,created_by,title,description,reward_each,max_awards,reward_budget,reserved_shannons,approved_awards,state)
      VALUES($1,$2,$3,'Useful contribution','Create a useful learning resource.',1000000,2,2000000,2000000,2,'published')`,[task,programme,organizer]);
    await pool.query(`INSERT INTO task_submissions(id,task_id,member_id,idempotency_key,contribution,state,reviewed_by,reviewed_at)
      VALUES($1,$2,$3,'submission-one','A useful contribution with evidence and a tested result.','approved',$4,now()),
            ($5,$2,$6,'submission-two','A second useful contribution with evidence and a tested result.','approved',$4,now())`,[
      submissionOne,task,memberOne,organizer,submissionTwo,memberTwo,
    ]);
    await pool.query(`INSERT INTO member_payment_accounts(id,member_id,network,fiber_public_key,state,inbound_capacity_shannons,verification_evidence,verified_at,control_verified_at)
      VALUES($1,$2,'isolated-devnet',$3,'ready',2000000,'{"source":"test fixture"}',now(),now()),
            ($4,$5,'isolated-devnet',$6,'ready',2000000,'{"source":"test fixture"}',now(),now())`,[
      accountOne,memberOne,'02'+keyOne,accountTwo,memberTwo,'03'+keyTwo,
    ]);
    await pool.query(`INSERT INTO member_rewards(id,task_id,submission_id,member_id,member_account_id,amount_shannons,state,approved_by)
      VALUES($1,$2,$3,$4,$5,1000000,'approved_unpaid',$6),($7,$2,$8,$9,$10,1000000,'approved_unpaid',$6)`,[
      rewardOne,task,submissionOne,memberOne,accountOne,organizer,rewardTwo,submissionTwo,memberTwo,accountTwo,
    ]);

    await pool.query('UPDATE member_payment_accounts SET control_verified_at=NULL WHERE id=$1',[accountOne]);
    await assert.rejects(prepareRewardPayout(pool,adapter,memberOne,rewardOne,'missing-control','member-invoice-one','10000','isolated-devnet',await adapter.capacity(),treasury),/not found/);
    await pool.query('UPDATE member_payment_accounts SET control_verified_at=now() WHERE id=$1',[accountOne]);
    const prep=async()=>prepareRewardPayout(pool,adapter,memberOne,rewardOne,'reward-one-key','member-invoice-one','10000','isolated-devnet',await adapter.capacity(),treasury);
    await assert.rejects(prepareRewardPayout(pool,adapter,memberTwo,rewardOne,'wrong-owner','member-invoice-one','10000','isolated-devnet',await adapter.capacity(),treasury),/not found/);
    await assert.rejects(prepareRewardPayout(pool,adapter,memberOne,rewardOne,'wrong-destination','member-invoice-two','10000','isolated-devnet',await adapter.capacity(),treasury),/Invoice does not match/);
    await assert.rejects(prepareRewardPayout(pool,adapter,memberOne,rewardOne,'wrong-treasury','member-invoice-one','10000','isolated-devnet',await adapter.capacity(),'different-treasury'),/not found/);
    const duplicate=await Promise.all([prep(),prep()]);
    assert.equal(duplicate[0].id,duplicate[1].id,'concurrent idempotent preparation returns the original attempt');
    const attemptOne=duplicate[0];
    await assert.rejects(prepareRewardPayout(pool,adapter,memberTwo,rewardOne,'reward-one-key','member-invoice-one','10000','isolated-devnet',await adapter.capacity(),treasury),/not found/);
    await assert.rejects(reconcileRewardPayout(pool,adapter,attemptOne.id,memberTwo),/not found/);
    assert.equal((await pool.query('SELECT reserved::text FROM programmes WHERE id=$1',[programme])).rows[0].reserved,'10000');

    let failQueue=true;
    const queue={enqueueReward:async(client,attemptId)=>{
      if(failQueue){failQueue=false;throw Error('isolated queue failure');}
      await client.query('INSERT INTO reward_payout_test_jobs(attempt_id) VALUES($1)',[attemptId]);
    }};
    await assert.rejects(dispatchRewardPayout(pool,adapter,attemptOne.id,queue),/isolated queue failure/);
    assert.equal((await pool.query('SELECT state FROM reward_payout_attempts WHERE id=$1',[attemptOne.id])).rows[0].state,'prepared');
    assert.equal(sends.length,0,'queue failure rolls back the dispatch claim and prevents network I/O');

    assert.deepEqual(await dispatchRewardPayout(pool,adapter,attemptOne.id,queue),{state:'ambiguous'});
    assert.deepEqual(await dispatchRewardPayout(pool,adapter,attemptOne.id,queue),{state:'ambiguous'});
    assert.equal(sends.length,1,'an ambiguous payment is never dispatched a second time');
    statuses.push({state:'pending',evidence:{paymentHash:hashOne}});
    assert.deepEqual(await reconcileRewardPayout(pool,adapter,attemptOne.id,memberOne),{state:'dispatching'});
    assert.equal((await pool.query('SELECT state FROM member_rewards WHERE id=$1',[rewardOne])).rows[0].state,'ambiguous');
    assert.equal((await pool.query('SELECT reserved::text,task_reserved::text,spent::text FROM programmes WHERE id=$1',[programme])).rows[0].reserved,'10000');
    // Kill a separate worker process after queue startup, then recover using
    // a new process. Both processes can query mock status only; neither can send.
    async function child(result){
      const process=fork(new URL('./reward-worker-child.mjs',import.meta.url),[],{env:{...globalThis.process.env,TWILLBY_WORKER_FIXTURE_RESULT:result},stdio:['ignore','ignore','pipe','ipc']});
      const ready=once(process,'message');
      await Promise.race([ready,new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error('worker child startup timed out')),15000);timer.unref();})]);
      return process;
    }
    let worker=await child('ambiguous');
    const killed=once(worker,'exit');worker.kill('SIGKILL');await killed;
    worker=await child('settled');
    try{
      const deadline=Date.now()+25000;
      while(Date.now()<deadline){
        const state=(await pool.query('SELECT state FROM reward_payout_attempts WHERE id=$1',[attemptOne.id])).rows[0].state;
        if(state==='settled')break;
        await new Promise(resolve=>setTimeout(resolve,250));
      }
      assert.equal((await pool.query('SELECT state FROM reward_payout_attempts WHERE id=$1',[attemptOne.id])).rows[0].state,'settled','new worker process recovers the stored attempt after process death');
      assert.equal(sends.length,1,'worker restart never redispatches');
    }finally{const stopped=once(worker,'exit');worker.kill('SIGKILL');await stopped;}
    assert.deepEqual(await reconcileRewardPayout(pool,adapter,attemptOne.id,memberOne),{state:'settled'});
    assert.deepEqual((await pool.query('SELECT state,paid_at IS NOT NULL AS has_paid_at FROM member_rewards WHERE id=$1',[rewardOne])).rows[0],{state:'paid',has_paid_at:true});
    assert.deepEqual((await pool.query('SELECT reserved::text,task_reserved::text,spent::text FROM programmes WHERE id=$1',[programme])).rows[0],{reserved:'0',task_reserved:'1000000',spent:'1004000'});
    assert.deepEqual((await pool.query('SELECT reserved_shannons::text FROM tasks WHERE id=$1',[task])).rows[0],{reserved_shannons:'1000000'});
    assert.equal((await pool.query("SELECT count(*)::int AS count FROM activity WHERE community_id=$1 AND kind='member_reward_paid'",[community])).rows[0].count,1);

    const attemptTwo=await prepareRewardPayout(pool,adapter,memberTwo,rewardTwo,'reward-two-key','member-invoice-two','10000','isolated-devnet',await adapter.capacity(),treasury);
    assert.deepEqual(await dispatchRewardPayout(pool,adapter,attemptTwo.id,queue),{state:'failed'});
    assert.deepEqual((await pool.query('SELECT state FROM member_rewards WHERE id=$1',[rewardTwo])).rows[0],{state:'approved_unpaid'});
    assert.equal((await pool.query('SELECT reserved::text FROM programmes WHERE id=$1',[programme])).rows[0].reserved,'0');
    await assert.rejects(prepareRewardPayout(pool,adapter,memberTwo,rewardTwo,'replay-used-hash','member-invoice-two','10000','isolated-devnet',await adapter.capacity(),treasury),/payment hash was already used/);

    const retry=await prepareRewardPayout(pool,adapter,memberTwo,rewardTwo,'reward-two-retry','member-invoice-retry','10000','isolated-devnet',await adapter.capacity(),treasury);
    assert.deepEqual(await dispatchRewardPayout(pool,adapter,retry.id,queue),{state:'dispatching'});
    statuses.push({state:'failed',evidence:{paymentHash:hashThree,confirmed:true}});
    assert.deepEqual(await reconcileRewardPayout(pool,adapter,retry.id,memberTwo),{state:'failed'});
    assert.deepEqual((await pool.query('SELECT state FROM member_rewards WHERE id=$1',[rewardTwo])).rows[0],{state:'approved_unpaid'});
    assert.equal((await pool.query('SELECT reserved::text FROM programmes WHERE id=$1',[programme])).rows[0].reserved,'0');
    assert.equal(sends.length,3,'each dispatch claim is sent once; confirmed failures do not reuse a hash');
  } finally {
    await pool.query('DELETE FROM reward_payout_test_jobs');
    await pool.query('DELETE FROM reward_payout_attempts WHERE reward_id=ANY($1::uuid[])',[[rewardOne,rewardTwo]]);
    await pool.query('DELETE FROM member_rewards WHERE id=ANY($1::uuid[])',[[rewardOne,rewardTwo]]);
    await pool.query('DELETE FROM activity WHERE community_id=$1',[community]);
    await pool.query('DELETE FROM task_submissions WHERE id=ANY($1::uuid[])',[[submissionOne,submissionTwo]]);
    await pool.query('DELETE FROM tasks WHERE id=$1',[task]);
    await pool.query('DELETE FROM member_payment_accounts WHERE id=ANY($1::uuid[])',[[accountOne,accountTwo]]);
    await pool.query('DELETE FROM programmes WHERE id=$1',[programme]);
    await pool.query('DELETE FROM treasury_accounts WHERE id=$1',[treasury]);
    await pool.query('DELETE FROM memberships WHERE community_id=$1',[community]);
    await pool.query('DELETE FROM communities WHERE id=$1',[community]);
    await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])',[[organizer,memberOne,memberTwo]]);
    await pool.query('DROP TABLE IF EXISTS reward_payout_test_jobs');
    await pool.end();
  }
});
