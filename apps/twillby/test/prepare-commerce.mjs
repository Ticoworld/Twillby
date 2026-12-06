// Explicit, exclusive, backed-up additive migration. Failure leaves authority fenced.
import pg from 'pg';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,copyFileSync,openSync,closeSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {applyTestMigrations} from '../build/migrate-test-database.js';
import {migrateCommerceProvider} from '../build/commerce-provider-migration.js';
if(!process.argv.includes('--prepare-isolated-devnet-commerce')||process.env.PGHOST!=='127.0.0.1'||process.env.PGPORT!=='55433'||process.env.PGUSER!=='twillby_test_admin'||process.env.TWILLBY_TEST_DATABASE!=='1')throw Error('Explicit isolated preparation required');
const path=process.env.TWILLBY_COMMERCE_PREPARE_RECEIPT;closeSync(openSync(path,'wx',0o600));
const record={network:'isolated-devnet',state:'in-progress',startedAt:new Date().toISOString(),steps:[]};
const save=()=>writeFileSync(path,JSON.stringify(record,null,2)+'\n');save();
const admin=new pg.Pool({database:'postgres'}),ledger=new pg.Pool({database:'twillby_economy_test'}),registry=new pg.Pool({database:'twillby_treasury_authority_test'});let provider;
try{
 const physical=(await ledger.query('SELECT * FROM physical_treasury_accounts WHERE enabled')).rows;assert.equal(physical.length,1);record.physicalId=physical[0].id;
 assert.equal((await ledger.query('SELECT COALESCE(SUM(reserved+task_reserved),0)::text AS held FROM programmes')).rows[0].held,'0');
 assert.equal((await ledger.query("SELECT 1 FROM treasury_dispatch_claims WHERE state IN ('prepared','claimed') AND source_id NOT IN (SELECT id FROM payment_attempts WHERE state IN ('settled','failed') UNION SELECT id FROM reward_payout_attempts WHERE state IN ('settled','failed'))")).rowCount,0);
 // Fencing prevents dispatch across the migration; no automatic fail-open path.
 await registry.query("UPDATE treasury_ledger_admissions SET state='fenced' WHERE state='active'");
 await ledger.query('UPDATE physical_treasury_accounts SET enabled=false WHERE id=$1',[record.physicalId]);record.steps.push('dispatch-fenced-zero-liabilities');save();
 assert.equal((await ledger.query('SELECT COALESCE(SUM(reserved+task_reserved),0)::text AS held FROM programmes')).rows[0].held,'0','Recheck after fencing; concurrent liabilities must be reconciled first');
 copyFileSync('../../scripts/backup-commerce-ledger.py','\\\\wsl.localhost\\Ubuntu\\home\\timot\\twillby-work\\backup-commerce-ledger-r1.py');
 record.backup=JSON.parse(execFileSync('wsl.exe',['-d','Ubuntu','--cd','/home/timot','--exec','python3','/home/timot/twillby-work/backup-commerce-ledger-r1.py'],{input:JSON.stringify({password:process.env.PGPASSWORD}),encoding:'utf8',stdio:['pipe','pipe','pipe']}));assert.ok(record.backup.archiveReadable);save();
 record.migrations=await applyTestMigrations(ledger,'twillby_economy_test',fileURLToPath(new URL('../sql',import.meta.url)));save();
 const tables=['commerce_offers','commerce_agreements','commerce_sponsorships','commerce_units','commerce_media_events'];
 for(const table of tables)await ledger.query(`GRANT SELECT,INSERT,UPDATE,DELETE ON ${table} TO twillby_app; GRANT SELECT ON ${table} TO twillby_treasury_gateway`);
 await ledger.query('REVOKE ALL ON commerce_provider_profiles FROM twillby_app; GRANT SELECT ON commerce_provider_profiles TO twillby_app,twillby_treasury_gateway');
 const password=process.env.TWILLBY_NEW_COMMERCE_PROVIDER_PASSWORD;assert.match(password,/^[A-Za-z0-9+/_=-]{32,}$/);
 assert.equal((await admin.query("SELECT 1 FROM pg_roles WHERE rolname='twillby_commerce_provider'")).rowCount,0,'Never replace existing credentials');
 assert.equal((await admin.query("SELECT 1 FROM pg_database WHERE datname='twillby_commerce_provider_test'")).rowCount,0,'Never recreate existing databases');
 await admin.query(`CREATE ROLE twillby_commerce_provider LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD '${password}'`);
 await admin.query('CREATE DATABASE twillby_commerce_provider_test OWNER twillby_test_admin');provider=new pg.Pool({database:'twillby_commerce_provider_test'});
 record.providerMigration=await migrateCommerceProvider(provider);
 await provider.query('REVOKE ALL ON DATABASE twillby_commerce_provider_test FROM PUBLIC; GRANT CONNECT ON DATABASE twillby_commerce_provider_test TO twillby_commerce_provider; REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO twillby_commerce_provider; GRANT SELECT,INSERT,UPDATE,DELETE ON provider_commerce_agreements,provider_commerce_units,provider_media_events TO twillby_commerce_provider');
 const original=(await ledger.query('SELECT id FROM providers ORDER BY id LIMIT 1')).rows[0];assert.ok(original);
 record.profileId=randomUUID();await ledger.query("INSERT INTO commerce_provider_profiles(id,provider_id,endpoint,destination,network,enabled) VALUES($1,$2,'http://127.0.0.1:18888','02bcbd0e0d811d13363af1e5998f56e74e6aab8a7aa44005e1ce7d696a4d3f10f6','isolated-devnet',true)",[record.profileId,original.id]);
 await ledger.query('UPDATE physical_treasury_accounts SET enabled=true WHERE id=$1',[record.physicalId]);
 await registry.query("UPDATE treasury_ledger_admissions SET state='active' WHERE node_public_key=$1",[physical[0].node_public_key]);
 record.state='prepared';record.finishedAt=new Date().toISOString();save();console.log(JSON.stringify(record));
}catch(error){record.state='stopped-preserving-fence';record.errorCode=error?.code??error?.name;save();throw Error('Commerce preparation stopped; inspect protected receipt before any retry');}
finally{await admin.end();await ledger.end();await registry.end();await provider?.end();}
