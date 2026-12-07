// Initialize only the fresh queue schema using its restricted owner; no database CREATE grant.
import pg from 'pg';import {getConstructionPlans} from 'pg-boss';import assert from 'node:assert/strict';import {writeFileSync} from 'node:fs';
if(process.env.PGUSER!=='twillby_test_admin'||process.env.PGHOST!=='127.0.0.1'||process.env.PGPORT!=='55433'||!process.argv.includes('--bootstrap-new-pudge-queues'))throw Error('Private fresh Pudge queue preparation required');
const pool=new pg.Pool({database:'twillby_pudge_test'}),client=await pool.connect(),path='../../.runtime/transactions/TW-WO-005B-pudge-queue-bootstrap-r1.json';
try{
 assert.equal((await client.query("SELECT to_regclass('twillby_jobs.version') AS existing")).rows[0].existing,null);
 assert.equal((await client.query('SELECT COALESCE(SUM(reserved+task_reserved),0)::text AS held FROM programmes')).rows[0].held,'0');
 assert.equal((await client.query("SELECT 1 FROM treasury_dispatch_claims WHERE state IN ('prepared','claimed')")).rowCount,0);
 writeFileSync(path,JSON.stringify({state:'preparing',network:'pudge-testnet'}),{flag:'wx'});
 await client.query('SET ROLE twillby_pudge_app');
 await client.query(getConstructionPlans('twillby_jobs',{createSchema:false}));
 const rights=(await client.query("SELECT has_database_privilege(current_user,current_database(),'CREATE') AS can_create_schema,has_table_privilege(current_user,'physical_treasury_accounts','UPDATE') AS can_mutate_physical")).rows[0];assert.equal(rights.can_create_schema,false);assert.equal(rights.can_mutate_physical,false);
 writeFileSync(path,JSON.stringify({state:'prepared',network:'pudge-testnet',...rights})+'\n');console.log(JSON.stringify(rights));
}finally{await client.query('RESET ROLE');client.release();await pool.end();}
