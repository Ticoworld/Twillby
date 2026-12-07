import pg from 'pg';
import assert from 'node:assert/strict';
import {openSync,closeSync,writeFileSync,copyFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {applyTestMigrations} from '../build/migrate-test-database.js';
import {migrateCommerceProvider} from '../build/commerce-provider-migration.js';
if(process.env.PGUSER!=='twillby_test_admin'||process.env.PGHOST!=='127.0.0.1'||process.env.PGPORT!=='55433'||process.env.TWILLBY_TEST_DATABASE!=='1'||!process.argv.includes('--prepare-005a-isolated-devnet'))throw Error('Explicit protected operator action required');
const path='../../.runtime/transactions/TW-WO-005A-migration-r1.json';closeSync(openSync(path,'wx',0o600));
const record={state:'in-progress',network:'isolated-devnet',commit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),startedAt:new Date().toISOString(),migrations:[]},save=()=>writeFileSync(path,JSON.stringify(record,null,2)+'\n');save();
const registry=new pg.Pool({database:'twillby_treasury_authority_test'}),provider=new pg.Pool({database:'twillby_commerce_provider_test'}),ledgers=['twillby_economy_test','twillby_owner_authority_test'].map(database=>({database,pool:new pg.Pool({database}),physical:[]}));
try{
 for(const l of ledgers){l.physical=(await l.pool.query('SELECT id,node_public_key FROM physical_treasury_accounts WHERE enabled')).rows;assert.equal(l.physical.length,1);const a=l.physical[0];assert.equal((await l.pool.query('SELECT held::text AS held FROM physical_budget_totals($1)',[a.id])).rows[0].held,'0');assert.equal((await l.pool.query("SELECT 1 FROM treasury_dispatch_claims WHERE state IN ('prepared','claimed')")).rowCount,0);await registry.query("UPDATE treasury_ledger_admissions SET state='fenced' WHERE node_public_key=$1 AND state='active'",[a.node_public_key]);await l.pool.query('UPDATE physical_treasury_accounts SET enabled=false WHERE id=$1',[a.id]);assert.equal((await l.pool.query('SELECT held::text AS held FROM physical_budget_totals($1)',[a.id])).rows[0].held,'0');}
 copyFileSync('../../scripts/backup-generalized-economy.py','//wsl.localhost/Ubuntu/home/timot/twillby-work/backup-generalized-economy.py');
 record.backups=JSON.parse(execFileSync('wsl.exe',['-d','Ubuntu','--cd','/home/timot','--exec','python3','/home/timot/twillby-work/backup-generalized-economy.py'],{input:JSON.stringify({password:process.env.PGPASSWORD}),encoding:'utf8',stdio:['pipe','pipe','pipe'],timeout:60000}));assert.ok(record.backups.every(b=>b.readable));save();
 for(const l of ledgers){record.migrations.push({database:l.database,...await applyTestMigrations(l.pool,l.database,fileURLToPath(new URL('../sql',import.meta.url)))});save();}
 record.provider=await migrateCommerceProvider(provider);save();
 await ledgers[0].pool.query('GRANT SELECT,INSERT ON treasury_enrollments,commerce_provider_enrollments,commerce_provider_profiles TO twillby_app');
 await provider.query('GRANT SELECT,INSERT ON provider_digital_resources TO twillby_commerce_provider');
 for(const l of ledgers){const a=l.physical[0];await l.pool.query('UPDATE physical_treasury_accounts SET enabled=true WHERE id=$1',[a.id]);await registry.query("UPDATE treasury_ledger_admissions SET state='active' WHERE node_public_key=$1 AND state='fenced'",[a.node_public_key]);}
 record.state='completed';record.finishedAt=new Date().toISOString();save();console.log(JSON.stringify(record));
}catch(error){record.state='stopped-preserving-fence';record.code=error.code??error.name;save();throw Error('005A migration stopped; inspect exclusive receipt and preserve fence');}
finally{await registry.end();await provider.end();for(const l of ledgers)await l.pool.end();}
