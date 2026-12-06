import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { createTask, publishTask, submitTask, reviewSubmission, closeTask, listMemberRewards } from '../build/task-engine.js';

const database = process.env.PGDATABASE || '';
const safeTestDatabase = process.env.TWILLBY_TEST_DATABASE === '1' && /(^|[_-])test([_-]|$)/i.test(database);
const proof = () => ({ available: '1000', reserved: '0', observedAt: new Date().toISOString() });

test('funded task reservations serialize, approvals become unpaid rewards, and close releases unused budget', { skip: !safeTestDatabase }, async () => {
  const pool = new pg.Pool({ host: process.env.PGHOST, port: Number(process.env.PGPORT), database, user: process.env.PGUSER });
  const [organizer, memberOne, memberTwo, community, treasury, programme] = Array.from({ length: 6 }, randomUUID);
  const taskIds = [];
  try {
    await pool.query('INSERT INTO users(id,display_name,email) VALUES($1,$2,$3),($4,$5,$6),($7,$8,$9)', [organizer, 'Organizer', `${organizer}@test.invalid`, memberOne, 'Member One', `${memberOne}@test.invalid`, memberTwo, 'Member Two', `${memberTwo}@test.invalid`]);
    await pool.query('INSERT INTO communities(id,name,organizer_id) VALUES($1,$2,$3)', [community, 'Task test community', organizer]);
    await pool.query("INSERT INTO memberships(community_id,user_id,role) VALUES($1,$2,'organizer'),($1,$3,'member'),($1,$4,'member')", [community, organizer, memberOne, memberTwo]);
    await pool.query('INSERT INTO treasury_accounts(id,community_id,custody_description,adapter_reference) VALUES($1,$2,$3,$4)', [treasury, community, 'Disposable test treasury', treasury]);
    await pool.query("INSERT INTO programmes(id,community_id,treasury_id,name,status,allocation) VALUES($1,$2,$3,$4,'published',300)", [programme, community, treasury, 'Task test programme']);

    const mainTask = await createTask(pool, organizer, programme, { title: 'Write a useful guide', description: 'Create a practical learning resource.', rewardEach: '50', maxAwards: 2 });
    taskIds.push(mainTask.id);
    const cappedTask = await createTask(pool, organizer, programme, { title: 'Review a lesson', description: 'Review and improve a learning lesson.', rewardEach: '25', maxAwards: 1 });
    taskIds.push(cappedTask.id);
    const overflowTask = await createTask(pool, organizer, programme, { title: 'Overflow task', description: 'A task that cannot be fully funded.', rewardEach: '176', maxAwards: 1 });
    taskIds.push(overflowTask.id);

    const concurrentPublish = await Promise.allSettled([
      publishTask(pool, organizer, mainTask.id, proof(), treasury),
      publishTask(pool, organizer, cappedTask.id, proof(), treasury),
    ]);
    assert.equal(concurrentPublish.filter(x => x.status === 'fulfilled').length, 2);
    await assert.rejects(publishTask(pool, organizer, overflowTask.id, proof(), treasury), /Programme allocation exceeded/);

    const [first, retry] = await Promise.all([
      submitTask(pool, memberOne, mainTask.id, { idempotencyKey: 'main-one', contribution: 'A complete guide with examples and a tested exercise.' }),
      submitTask(pool, memberOne, mainTask.id, { idempotencyKey: 'main-one', contribution: 'A complete guide with examples and a tested exercise.' }),
    ]);
    assert.equal(first.id, retry.id);
    const second = await submitTask(pool, memberTwo, mainTask.id, { idempotencyKey: 'main-two', contribution: 'A second complete guide with examples and a tested exercise.' });
    const decisions = await Promise.all([
      reviewSubmission(pool, organizer, first.id, 'approve'),
      reviewSubmission(pool, organizer, second.id, 'reject'),
    ]);
    assert.equal(decisions.filter(x => x.state === 'approved').length, 1);
    assert.equal(decisions.filter(x => x.state === 'rejected').length, 1);
    const mainClosed = await closeTask(pool, organizer, mainTask.id);
    assert.equal(mainClosed.reservedForUnpaidRewards, '50');
    assert.equal(mainClosed.releasedShannons, '50');
    const mainLedger = (await pool.query('SELECT reserved_shannons::text,released_shannons::text FROM tasks WHERE id=$1', [mainTask.id])).rows[0];
    assert.deepEqual(mainLedger, { reserved_shannons: '50', released_shannons: '50' });

    const capOne = await submitTask(pool, memberOne, cappedTask.id, { idempotencyKey: 'cap-one', contribution: 'A tested review with a specific suggested improvement.' });
    const capTwo = await submitTask(pool, memberTwo, cappedTask.id, { idempotencyKey: 'cap-two', contribution: 'Another tested review with a specific suggested improvement.' });
    const cappedApprovals = await Promise.allSettled([
      reviewSubmission(pool, organizer, capOne.id, 'approve'),
      reviewSubmission(pool, organizer, capTwo.id, 'approve'),
    ]);
    assert.equal(cappedApprovals.filter(x => x.status === 'fulfilled').length, 1);
    assert.equal(cappedApprovals.filter(x => x.status === 'rejected').length, 1);
    const capSubmissions = (await pool.query('SELECT id,state FROM task_submissions WHERE task_id=$1 ORDER BY id', [cappedTask.id])).rows;
    const remaining = capSubmissions.find(x => x.state === 'submitted');
    await reviewSubmission(pool, organizer, remaining.id, 'reject');
    await closeTask(pool, organizer, cappedTask.id);

    const programmeLedger = (await pool.query('SELECT task_reserved::text FROM programmes WHERE id=$1', [programme])).rows[0];
    assert.equal(programmeLedger.task_reserved, '75');
    const rewardRows = await listMemberRewards(pool, memberOne);
    assert.ok(rewardRows.some(x => x.state === 'approved_unpaid'));
    assert.equal((await pool.query("SELECT count(*)::int AS count FROM member_rewards WHERE task_id=ANY($1::uuid[]) AND state='paid'", [taskIds])).rows[0].count, 0);
  } finally {
    if (taskIds.length) {
      await pool.query('DELETE FROM reward_payout_attempts WHERE reward_id IN (SELECT id FROM member_rewards WHERE task_id=ANY($1::uuid[]))', [taskIds]);
      await pool.query('DELETE FROM member_rewards WHERE task_id=ANY($1::uuid[])', [taskIds]);
      await pool.query('DELETE FROM task_submissions WHERE task_id=ANY($1::uuid[])', [taskIds]);
      await pool.query('DELETE FROM tasks WHERE id=ANY($1::uuid[])', [taskIds]);
    }
    await pool.query('DELETE FROM activity WHERE community_id=$1', [community]);
    await pool.query('DELETE FROM programmes WHERE id=$1', [programme]);
    await pool.query('DELETE FROM treasury_accounts WHERE id=$1', [treasury]);
    await pool.query('DELETE FROM memberships WHERE community_id=$1', [community]);
    await pool.query('DELETE FROM communities WHERE id=$1', [community]);
    await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [[organizer, memberOne, memberTwo]]);
    await pool.end();
  }
});
