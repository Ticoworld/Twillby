import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { reserve } from '../build/reserve.js';
const pool = new pg.Pool({host: process.env.PGHOST, port: Number(process.env.PGPORT), database: process.env.PGDATABASE, user: process.env.PGUSER});
const safeTestDatabase=process.env.TWILLBY_TEST_DATABASE==='1'&&/(^|[_-])test([_-]|$)/i.test(process.env.PGDATABASE||'');
const proof=()=>({available:'1000',reserved:'0',observedAt:new Date().toISOString()});
test('concurrent reservations respect limits, idempotency, and authorizations', {skip:!safeTestDatabase}, async () => {
  const [u,c,t,p,provider,o,pass,other] = Array.from({length:8},randomUUID);
  try {
    await pool.query('INSERT INTO users(id,display_name,email) VALUES($1,$2,$3)',[u,'Member',`${u}@test.invalid`]);
    await pool.query('INSERT INTO communities VALUES($1,$2,$3)',[c,'Community',u]);
    await pool.query('INSERT INTO memberships VALUES($1,$2,$3)',[c,u,'member']);
    await pool.query('INSERT INTO treasury_accounts VALUES($1,$2,$3,$4)',[t,c,'Test only',t]);
    await pool.query('INSERT INTO programmes(id,community_id,treasury_id,name,status,allocation) VALUES($1,$2,$3,$4,$5,$6)',[p,c,t,'Programme','published','100']);
    await pool.query('INSERT INTO providers VALUES($1,$2,$3)',[provider,'Provider','https://example.invalid']);
    await pool.query('INSERT INTO offerings VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[o,provider,'Service','Description','destination','CKB','60',true]);
    await pool.query('INSERT INTO offerings VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[other,provider,'Other','Description','destination','CKB','60',true]);
    await pool.query('INSERT INTO programme_offerings VALUES($1,$2)',[p,o]);
    await pool.query(`INSERT INTO passes(id,programme_id,member_id,offering_id,destination,asset,max_price,spending_limit,expires_at) VALUES($1,$2,$3,$4,'destination','CKB',60,100,now()+interval '1 day')`,[pass,p,u,o]);
    const results=await Promise.allSettled([reserve(pool,u,pass,o,'one','0',proof()),reserve(pool,u,pass,o,'two','0',proof())]);
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    const winner=results.find(r=>r.status==='fulfilled').value;
    const retry=await reserve(pool,u,pass,o,winner.idempotency_key,'0',proof());
    assert.equal(retry.id,winner.id);
    await assert.rejects(reserve(pool,u,pass,other,'unapproved','0',proof()));
    const totals=(await pool.query('SELECT reserved,spent FROM programmes WHERE id=$1',[p])).rows[0];
    assert.deepEqual(totals,{reserved:'60',spent:'0'});
    await pool.query('UPDATE passes SET revoked_at=now() WHERE id=$1',[pass]);
    await assert.rejects(reserve(pool,u,pass,o,'revoked','0',proof()));
  } finally {
    await pool.query('DELETE FROM orders WHERE programme_id=$1',[p]);
    await pool.query('DELETE FROM passes WHERE programme_id=$1',[p]);
    await pool.query('DELETE FROM programme_offerings WHERE programme_id=$1',[p]);
    await pool.query('DELETE FROM offerings WHERE provider_id=$1',[provider]);
    await pool.query('DELETE FROM providers WHERE id=$1',[provider]);
    await pool.query('DELETE FROM programmes WHERE id=$1',[p]);
    await pool.query('DELETE FROM treasury_accounts WHERE id=$1',[t]);
    await pool.query('DELETE FROM memberships WHERE community_id=$1',[c]);
    await pool.query('DELETE FROM communities WHERE id=$1',[c]);
    await pool.query('DELETE FROM users WHERE id=$1',[u]);
    await pool.end();
  }
});
