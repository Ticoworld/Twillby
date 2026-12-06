import pg from 'pg';
import assert from 'node:assert/strict';
import {openSync,closeSync,writeFileSync,copyFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {applyTestMigrations} from '../build/migrate-test-database.js';
if(process.env.PGUSER!=='twillby_test_admin'||process.env.PGHOST!=='127.0.0.1'||process.env.PGPORT!=='55433'||process.env.TWILLBY_TEST_DATABASE!=='1'||!process.argv.includes('--harden-isolated-devnet-commerce'))throw Error('Explicit operator migration required');
const path='../../.runtime/transactions/TW-WO-004-commerce-terms-hardening-r1.json';closeSync(openSync(path,'wx',0o600));
const record={state:'in-progress',network:'isolated-devnet',startedAt:new Date().toISOString()},save=()=>writeFileSync(path,JSON.stringify(record,null,2)+'\n');save();
const ledger=new pg.Pool({database:'twillby_economy_test'}),registry=new pg.Pool({database:'twillby_treasury_authority_test'});
try{
 assert.equal((await ledger.query('SELECT COALESCE(SUM(reserved+task_reserved),0)::text AS held FROM programmes')).rows[0].held,'0');
 assert.equal((await ledger.query("SELECT 1 FROM treasury_dispatch_claims WHERE state IN ('prepared','claimed')")).rowCount,0);
 await registry.query("UPDATE treasury_ledger_admissions SET state='fenced' WHERE state='active'");await ledger.query('UPDATE physical_treasury_accounts SET enabled=false WHERE enabled');
 assert.equal((await ledger.query('SELECT COALESCE(SUM(reserved+task_reserved),0)::text AS held FROM programmes')).rows[0].held,'0');
 copyFileSync('../../scripts/backup-commerce-checkpoint.py','\\\\wsl.localhost\\Ubuntu\\home\\timot\\twillby-work\\backup-commerce-checkpoint-r1.py');
 record.backups=JSON.parse(execFileSync('wsl.exe',['-d','Ubuntu','--cd','/home/timot','--exec','python3','/home/timot/twillby-work/backup-commerce-checkpoint-r1.py'],{input:JSON.stringify({password:process.env.PGPASSWORD}),encoding:'utf8',stdio:['pipe','pipe','pipe']}));assert.ok(record.backups.every(b=>b.readable));save();
 record.migrations=await applyTestMigrations(ledger,'twillby_economy_test',fileURLToPath(new URL('../sql',import.meta.url)));
 await ledger.query("UPDATE physical_treasury_accounts SET enabled=true WHERE id='ae269cf1-59f0-409c-af46-bb418bb17e4a'");await registry.query("UPDATE treasury_ledger_admissions SET state='active' WHERE node_public_key='02a64b8993f33b2ebd37a4de1c9441f491291a4e779da8e519bcfb7c1f3f56c9c0'");
 record.state='completed';record.finishedAt=new Date().toISOString();save();console.log(JSON.stringify(record));
}catch(error){record.state='stopped-preserving-fence';record.code=error.code??error.name;save();throw Error('Terms hardening stopped; preserve authority fence and inspect exclusive receipt');}
finally{await ledger.end();await registry.end();}
