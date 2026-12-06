import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import pg from 'pg';
const eligible=process.env.TWILLBY_TEST_DATABASE==='1'&&process.env.PGDATABASE==='twillby_integration_test'&&!!process.env.TWILLBY_AUTHORITY_OPERATOR_PASSWORD;
test('operator-owned compatibility fence blocks legacy financial writes while preserving reads and identity operations',{skip:!eligible},async()=>{
 const runtime=new pg.Pool(),operator=new pg.Pool({user:'twillby_test_admin',password:process.env.TWILLBY_AUTHORITY_OPERATOR_PASSWORD});
 const [user,community,treasury,programme]=Array.from({length:4},randomUUID);
 try{
  await runtime.query('INSERT INTO users(id,display_name,email) VALUES($1,$2,$3)',[user,'Fence fixture',user+'@test.invalid']);
  await runtime.query('INSERT INTO communities(id,name,organizer_id) VALUES($1,$2,$3)',[community,'Read-preserving cutover',user]);
  await runtime.query("INSERT INTO treasury_accounts(id,community_id,custody_description,adapter_reference) VALUES($1,$2,'fixture',$3)",[treasury,community,treasury]);
  await runtime.query("INSERT INTO programmes(id,community_id,treasury_id,name,status,allocation) VALUES($1,$2,$3,'Fixture','published',100)",[programme,community,treasury]);
  const connection=await operator.connect();
  try{
   await connection.query('BEGIN');
   await connection.query('LOCK TABLE treasury_accounts,programmes,passes,orders,payment_attempts,tasks,member_rewards,reward_payout_attempts IN SHARE ROW EXCLUSIVE MODE');
   await connection.query(readFileSync('sql/ops_financial_fence_001.sql','utf8'));
   await connection.query("INSERT INTO financial_account_fences(treasury_id,fenced,reason) VALUES($1,true,'Integration cutover fixture')",[treasury]);
   await connection.query('COMMIT');
  }catch(error){await connection.query('ROLLBACK');throw error;}finally{connection.release();}
  assert.equal((await runtime.query('SELECT name FROM programmes WHERE id=$1',[programme])).rows[0].name,'Fixture');
  await runtime.query("UPDATE users SET display_name='Identity remains usable' WHERE id=$1",[user]);
  await assert.rejects(runtime.query('UPDATE programmes SET reserved=1 WHERE id=$1',[programme]),/financial writes are fenced/);
  await assert.rejects(runtime.query('UPDATE treasury_accounts SET adapter_reference=$2 WHERE id=$1',[treasury,'bypass-'+treasury]),/financial writes are fenced/);
  await assert.rejects(runtime.query('UPDATE programmes SET treasury_id=$2 WHERE id=$1',[programme,randomUUID()]),/financial writes are fenced/);
  await assert.rejects(runtime.query('UPDATE financial_account_fences SET fenced=false WHERE treasury_id=$1',[treasury]),/permission denied/);
  assert.equal((await runtime.query('SELECT reserved::text FROM programmes WHERE id=$1',[programme])).rows[0].reserved,'0');
 }finally{
  await operator.query('DELETE FROM financial_account_fences WHERE treasury_id=$1',[treasury]).catch(()=>{});
  await runtime.query('DELETE FROM programmes WHERE id=$1',[programme]);await runtime.query('DELETE FROM treasury_accounts WHERE id=$1',[treasury]);await runtime.query('DELETE FROM communities WHERE id=$1',[community]);await runtime.query('DELETE FROM users WHERE id=$1',[user]);
  await runtime.end();await operator.end();
 }
});
