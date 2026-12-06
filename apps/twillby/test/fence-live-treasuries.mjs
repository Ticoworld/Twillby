// Explicit, additive financial-authority cutover guard. No payment RPCs.
import pg from 'pg';
import {readFileSync,writeFileSync,openSync,closeSync,fsyncSync} from 'node:fs';
import assert from 'node:assert/strict';
if(!process.argv.includes('--fence-isolated-devnet-ledgers')||process.env.TWILLBY_TEST_DATABASE!=='1'||process.env.PGHOST!=='127.0.0.1'||process.env.PGPORT!=='55433'||process.env.PGUSER!=='twillby_test_admin'||process.env.NODE_ENV==='production')throw Error('Explicit dedicated devnet authority cutover required');
const path=process.env.TWILLBY_AUTHORITY_FENCE_RECEIPT;if(!path)throw Error('Exclusive cutover receipt required');closeSync(openSync(path,'wx',0o600));
const reference='twillby-devnet-20261206-a92db8bb006596a880892be8e80b1e8d40a9005e048e032e0744bbc7bb0d019e';
const record={network:'isolated-devnet',operation:'additive financial writer fence; no payment, balance or receipt mutation',startedAt:new Date().toISOString(),databases:[],result:'in-progress'};
function save(){writeFileSync(path,JSON.stringify(record,null,2)+'\n');const fd=openSync(path,'r+');fsyncSync(fd);closeSync(fd);}save();
try{
 const request=await fetch('http://127.0.0.1:18314',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'node_info',params:[]})});const node=(await request.json()).result;
 assert.equal(node.chain_hash,'0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19');assert.equal(node.pubkey,'02a64b8993f33b2ebd37a4de1c9441f491291a4e779da8e519bcfb7c1f3f56c9c0');
 record.physicalIdentity={genesis:node.chain_hash,publicKey:node.pubkey,asset:'CKB'};save();
 for(const database of ['twillby_test','twillby_economy_test']){
  const pool=new pg.Pool({database,max:1}),client=await pool.connect();
  try{
   await client.query('BEGIN');await client.query("SET LOCAL lock_timeout='5s'");await client.query("SET LOCAL statement_timeout='15s'");
   const current=(await client.query('SELECT current_database() AS name,inet_server_port() AS port')).rows[0];assert.equal(current.name,database);assert.equal(current.port,55433);
   await client.query('LOCK TABLE treasury_accounts,programmes,passes,orders,payment_attempts,tasks,member_rewards,reward_payout_attempts IN SHARE ROW EXCLUSIVE MODE');
   const accounts=(await client.query('SELECT id FROM treasury_accounts WHERE adapter_reference=$1',[reference])).rows;assert.equal(accounts.length,1,'exact retained physical treasury mapping required');const ids=accounts.map(row=>row.id);
   const before=(await client.query(`SELECT COALESCE(SUM(reserved),0)::text AS reserved,COALESCE(SUM(task_reserved),0)::text AS task_reserved,COALESCE(SUM(spent),0)::text AS spent FROM programmes WHERE treasury_id=ANY($1::uuid[])`,[ids])).rows[0];assert.equal(before.reserved,'0');assert.equal(before.task_reserved,'0');
   const orders=(await client.query(`SELECT o.state,count(*)::int AS count FROM orders o JOIN programmes p ON p.id=o.programme_id WHERE p.treasury_id=ANY($1::uuid[]) GROUP BY o.state`,[ids])).rows;assert.ok(orders.every(row=>['delivered','failed'].includes(row.state)));
   const pending=(await client.query(`SELECT count(*)::int AS count FROM member_rewards r JOIN tasks t ON t.id=r.task_id JOIN programmes p ON p.id=t.programme_id WHERE p.treasury_id=ANY($1::uuid[]) AND r.state IN ('approved_unpaid','payout_pending','ambiguous')`,[ids])).rows[0].count;assert.equal(pending,0);
   await client.query(readFileSync('sql/ops_financial_fence_001.sql','utf8'));
   for(const id of ids)await client.query(`INSERT INTO financial_account_fences(treasury_id,fenced,reason) VALUES($1,true,'PM priority amendment: exclusive physical-ledger authority cutover') ON CONFLICT(treasury_id) DO UPDATE SET fenced=true,reason=EXCLUDED.reason,changed_at=now()`,[id]);
   const after=(await client.query(`SELECT COALESCE(SUM(reserved),0)::text AS reserved,COALESCE(SUM(task_reserved),0)::text AS task_reserved,COALESCE(SUM(spent),0)::text AS spent FROM programmes WHERE treasury_id=ANY($1::uuid[])`,[ids])).rows[0];assert.deepEqual(after,before);
   await client.query('COMMIT');record.databases.push({database,treasuryIds:ids,before,after,orders,financialWritesFenced:true,authenticationAndReadsPreserved:true});save();
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();await pool.end();}
 }
 record.result='both-product-writers-fenced';record.finishedAt=new Date().toISOString();save();console.log(JSON.stringify(record));
}catch(error){record.result='stopped-preserving-any-committed-fence';record.errorName=error?.name||'Error';save();throw Error('Financial authority cutover stopped; inspect its protected receipt before proceeding');}
