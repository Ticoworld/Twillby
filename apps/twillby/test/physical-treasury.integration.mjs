import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {refreshPhysicalTreasuryObservation} from '../build/physical-treasury.js';
import {assertTreasuryAdmission,ledgerIdentity} from '../build/treasury-admission.js';
const eligible=process.env.TWILLBY_TEST_DATABASE==='1'&&process.env.PGDATABASE==='twillby_integration_test';
test('physical aliases serialize holds, retain ambiguous reservations and debit finalized spending',{skip:!eligible},async()=>{
 const pool=new pg.Pool(),[user,community,physical,ta,tb,pa,pb]=Array.from({length:7},randomUUID);
 try{
  await pool.query('INSERT INTO users(id,display_name,email) VALUES($1,$2,$3)',[user,'Physical authority fixture',user+'@test.invalid']);
  await pool.query('INSERT INTO communities(id,name,organizer_id) VALUES($1,$2,$3)',[community,'Authority fixture',user]);
  await pool.query(`INSERT INTO physical_treasury_accounts(id,network_genesis,node_public_key,asset,observed_available,observed_at,enabled) VALUES($1,$2,$3,'CKB',100,now(),true)`,[physical,'fixture-'+physical,'02'+physical.replaceAll('-','').repeat(2)]);
  await pool.query(`INSERT INTO treasury_accounts(id,community_id,custody_description,adapter_reference,physical_account_id) VALUES($1,$2,'fixture',$3,$4),($5,$2,'fixture',$6,$4)`,[ta,community,ta,physical,tb,tb]);
  await pool.query(`INSERT INTO programmes(id,community_id,treasury_id,name,status,allocation) VALUES($1,$2,$3,'A','published',1000),($4,$2,$5,'B','published',1000)`,[pa,community,ta,pb,tb]);
  const attempts=await Promise.allSettled([pool.query('UPDATE programmes SET reserved=60 WHERE id=$1',[pa]),pool.query('UPDATE programmes SET task_reserved=60 WHERE id=$1',[pb])]);
  assert.equal(attempts.filter(result=>result.status==='fulfilled').length,1,'same physical funds cannot satisfy both aliases');
  assert.equal(attempts.filter(result=>result.status==='rejected').length,1);
  const retained=(await pool.query('SELECT SUM(reserved+task_reserved)::text AS total FROM programmes WHERE id=ANY($1::uuid[])',[[pa,pb]])).rows[0].total;assert.equal(retained,'60');
  // A new connection/recovery operation must see the same retained hold.
  const recovery=new pg.Pool();try{assert.equal((await recovery.query('SELECT SUM(reserved+task_reserved)::text AS total FROM programmes WHERE id=ANY($1::uuid[])',[[pa,pb]])).rows[0].total,'60');}finally{await recovery.end();}
  await pool.query('UPDATE programmes SET spent=reserved+task_reserved,reserved=0,task_reserved=0 WHERE id=ANY($1::uuid[])',[[pa,pb]]);
  await assert.rejects(pool.query('UPDATE programmes SET reserved=41 WHERE id=$1',[pa]),/reservation limit/);
  await pool.query('UPDATE programmes SET reserved=40 WHERE id=$1',[pa]);
  await assert.rejects(pool.query('UPDATE programmes SET spent=0 WHERE spent>0 AND id=ANY($1::uuid[])',[[pa,pb]]),/cannot be reassigned or reversed/);
  // Confirmed no-dispatch release; no counter is credited to personal funds.
  await pool.query('UPDATE programmes SET reserved=0 WHERE id=$1',[pa]);
  await refreshPhysicalTreasuryObservation(pool,physical,async()=>({availableShannons:'40',observedAt:new Date().toISOString()}));
  await pool.query('UPDATE programmes SET task_reserved=40 WHERE id=$1',[pb]);
  await assert.rejects(pool.query('UPDATE programmes SET reserved=1 WHERE id=$1',[pa]),/reservation limit/);
  await pool.query("UPDATE physical_treasury_accounts SET observed_at=now()-interval '1 minute' WHERE id=$1",[physical]);
  await pool.query('UPDATE programmes SET task_reserved=0 WHERE id=$1',[pb]);
  await assert.rejects(pool.query('UPDATE programmes SET reserved=1 WHERE id=$1',[pa]),/observation is stale/);
 }finally{
  await pool.query('DELETE FROM programmes WHERE id=ANY($1::uuid[])',[[pa,pb]]);
  await pool.query('DELETE FROM treasury_accounts WHERE id=ANY($1::uuid[])',[[ta,tb]]);
  await pool.query('DELETE FROM physical_treasury_accounts WHERE id=$1',[physical]);
  await pool.query('DELETE FROM communities WHERE id=$1',[community]);await pool.query('DELETE FROM users WHERE id=$1',[user]);await pool.end();
 }
});

test('actual independent PostgreSQL database is rejected even with a cloned ledger identity',{skip:!eligible},async()=>{
 const first=new pg.Pool(),second=new pg.Pool({database:'twillby_integration_provider_test'});
 const ledger=await first.connect(),foreign=await second.connect();
 try{
  const local=await ledgerIdentity(ledger);
  await ledger.query(`CREATE TEMP TABLE treasury_ledger_admissions(network_genesis text,node_public_key text,asset text,ledger_id uuid,database_fingerprint text,state text)`);
  const identity={genesis:'integration-fixture',publicKey:'02'+'12'.repeat(32),asset:'CKB'};
  await ledger.query("INSERT INTO treasury_ledger_admissions VALUES($1,$2,'CKB',$3,$4,'active')",[identity.genesis,identity.publicKey,local.ledgerId,local.databaseFingerprint]);
  await foreign.query('CREATE TEMP TABLE treasury_ledger_identity(singleton boolean,ledger_id uuid)');
  await foreign.query('INSERT INTO treasury_ledger_identity VALUES(true,$1)',[local.ledgerId]);
  await assertTreasuryAdmission(ledger,ledger,identity);
  await assert.rejects(assertTreasuryAdmission(ledger,foreign,identity),/not admitted/);
  await ledger.query("UPDATE treasury_ledger_admissions SET state='fenced'");
  await assert.rejects(assertTreasuryAdmission(ledger,ledger,identity),/not admitted/);
 }finally{ledger.release();foreign.release();await first.end();await second.end();}
});
