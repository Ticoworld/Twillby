// Additive, backed-up cutover preparation. Does not activate payments or un-fence a legacy writer.
import pg from 'pg';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,copyFileSync,openSync,closeSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {applyTestMigrations} from '../build/migrate-test-database.js';
import {ledgerIdentity} from '../build/treasury-admission.js';
if(!process.argv.includes('--prepare-isolated-devnet-authority')||process.env.PGHOST!=='127.0.0.1'||process.env.PGPORT!=='55433'||process.env.PGUSER!=='twillby_test_admin'||process.env.TWILLBY_TEST_DATABASE!=='1')throw Error('Explicit isolated preparation required');
const path=process.env.TWILLBY_AUTHORITY_PREPARE_RECEIPT;closeSync(openSync(path,'wx',0o600));
const record={network:'isolated-devnet',startedAt:new Date().toISOString(),state:'in-progress',steps:[]};
const save=()=>writeFileSync(path,JSON.stringify(record,null,2)+'\n');save();
const admin=new pg.Pool({database:'postgres'}),ledger=new pg.Pool({database:'twillby_economy_test'});
const identity={genesis:'0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19',publicKey:'02a64b8993f33b2ebd37a4de1c9441f491291a4e779da8e519bcfb7c1f3f56c9c0',asset:'CKB'};
let registry;
try{
 for(const database of ['twillby_test','twillby_economy_test']){
  const inspection=new pg.Pool({database});try{
   const fence=await inspection.query('SELECT fenced FROM financial_account_fences');assert.ok(fence.rowCount>0&&fence.rows.every(row=>row.fenced));
   assert.equal((await inspection.query('SELECT COALESCE(SUM(reserved+task_reserved),0)::text AS total FROM programmes')).rows[0].total,'0');
  }finally{await inspection.end();}
 }
 copyFileSync('../../scripts/backup-authority-ledger.py','\\\\wsl.localhost\\Ubuntu\\home\\timot\\twillby-work\\wo004-protected-ledger-backup.py');
 const backup=JSON.parse(execFileSync('wsl.exe',['-d','Ubuntu','--cd','/home/timot','--exec','python3','/home/timot/twillby-work/wo004-protected-ledger-backup.py'],{input:JSON.stringify({password:process.env.PGPASSWORD}),encoding:'utf8',stdio:['pipe','pipe','pipe']}));
 assert.ok(backup.archiveReadable&&backup.backupBytes>0);record.backup=backup;record.steps.push('protected-custom-format-backup');save();
 for(const [role,variable] of [['twillby_authority_reader','TWILLBY_NEW_AUTHORITY_READER_PASSWORD'],['twillby_treasury_gateway','TWILLBY_NEW_GATEWAY_PASSWORD']]){
  const password=process.env[variable];assert.ok(password&&/^[A-Za-z0-9+/_=-]{32,}$/.test(password));
  assert.equal((await admin.query('SELECT 1 FROM pg_roles WHERE rolname=$1',[role])).rowCount,0,'existing role credentials must not be replaced');
  await admin.query(`CREATE ROLE ${role} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD '${password.replaceAll("'","''")}'`);
 }
 record.steps.push('new-separate-database-capabilities');save();
 assert.equal((await admin.query("SELECT 1 FROM pg_database WHERE datname='twillby_treasury_authority_test'")).rowCount,0);
 await admin.query('CREATE DATABASE twillby_treasury_authority_test OWNER twillby_test_admin');
 registry=new pg.Pool({database:'twillby_treasury_authority_test'});
 await registry.query(readFileSync('sql/authority_registry_001.sql','utf8'));
 await registry.query('REVOKE ALL ON DATABASE twillby_treasury_authority_test FROM PUBLIC; GRANT CONNECT ON DATABASE twillby_treasury_authority_test TO twillby_authority_reader; REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO twillby_authority_reader; GRANT SELECT ON treasury_ledger_admissions TO twillby_authority_reader');
 const migrations=await applyTestMigrations(ledger,'twillby_economy_test',fileURLToPath(new URL('../sql',import.meta.url)));
 record.migrations=migrations;record.steps.push('additive-retained-ledger-migrations');save();
 const physicalId=randomUUID(),treasuryId='85a94067-7f9f-4e56-b527-797f974563b5';
 const client=await ledger.connect();try{
  await client.query('BEGIN');await client.query("SET LOCAL lock_timeout='5s'");
  await client.query('LOCK TABLE treasury_accounts,programmes,financial_account_fences IN SHARE ROW EXCLUSIVE MODE');
  assert.equal((await client.query('SELECT fenced FROM financial_account_fences WHERE treasury_id=$1',[treasuryId])).rows[0].fenced,true);
  const before=(await client.query('SELECT COALESCE(SUM(reserved+task_reserved),0)::text AS held,COALESCE(SUM(spent),0)::text AS spent FROM programmes')).rows[0];assert.equal(before.held,'0');
  await client.query("INSERT INTO physical_treasury_accounts(id,network_genesis,node_public_key,asset,observed_available,observed_spent,observed_at,enabled) VALUES($1,$2,$3,'CKB',0,$4,now(),false)",[physicalId,identity.genesis,identity.publicKey,before.spent]);
  // The compatibility trigger runs even for an operator. Open only inside this
  // locked transaction, bind the zero-liability ledger, and re-fence before commit.
  await client.query('UPDATE financial_account_fences SET fenced=false WHERE treasury_id=$1',[treasuryId]);
  await client.query('UPDATE treasury_accounts SET physical_account_id=$2 WHERE id=$1',[treasuryId,physicalId]);
  await client.query('UPDATE financial_account_fences SET fenced=true WHERE treasury_id=$1',[treasuryId]);
  await client.query('UPDATE treasury_authority_policy SET enforce_binding=true');
  const financial=['treasury_accounts','programmes','passes','orders','payment_attempts','tasks','task_submissions','member_rewards','reward_payout_attempts','settlement_receipts','entitlements'];
  for(const table of financial){await client.query(`ALTER TABLE ${table} OWNER TO twillby_test_admin; GRANT SELECT,INSERT,UPDATE,DELETE ON ${table} TO twillby_app; GRANT SELECT ON ${table} TO twillby_treasury_gateway`);}
  for(const table of ['physical_treasury_accounts','treasury_authority_policy','treasury_dispatch_claims','treasury_ledger_identity','twillby_schema_migrations']){
   await client.query(`ALTER TABLE ${table} OWNER TO twillby_test_admin; REVOKE ALL ON ${table} FROM twillby_app; GRANT SELECT ON ${table} TO twillby_app,twillby_treasury_gateway`);
  }
  await client.query('ALTER DATABASE twillby_economy_test OWNER TO twillby_test_admin; REVOKE CREATE ON DATABASE twillby_economy_test FROM PUBLIC,twillby_app; GRANT CONNECT ON DATABASE twillby_economy_test TO twillby_app,twillby_treasury_gateway; ALTER SCHEMA public OWNER TO twillby_test_admin; REVOKE CREATE ON SCHEMA public FROM PUBLIC,twillby_app; GRANT USAGE ON SCHEMA public TO twillby_app,twillby_treasury_gateway');
  await client.query('GRANT UPDATE(observed_available,observed_spent,observed_at) ON physical_treasury_accounts TO twillby_treasury_gateway; GRANT UPDATE(state,dispatch_claimed_at) ON treasury_dispatch_claims TO twillby_treasury_gateway');
  for(const fn of ['enforce_physical_treasury_budget','create_sponsored_physical_dispatch','create_reward_physical_dispatch','bind_physical_dispatch_expiry'])await client.query(`ALTER FUNCTION ${fn}() SECURITY DEFINER; ALTER FUNCTION ${fn}() SET search_path=pg_catalog,public,pg_temp; REVOKE ALL ON FUNCTION ${fn}() FROM PUBLIC`);
  await client.query('COMMIT');record.before=before;
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 const local=await ledgerIdentity(ledger);
 await registry.query("INSERT INTO treasury_ledger_admissions(network_genesis,node_public_key,asset,ledger_id,database_fingerprint,state) VALUES($1,$2,'CKB',$3,$4,'fenced')",[identity.genesis,identity.publicKey,local.ledgerId,local.databaseFingerprint]);
 await registry.query("INSERT INTO treasury_authority_events(event_type,evidence) VALUES('prepared-not-active',$1)",[JSON.stringify({identity,local,physicalId,legacyDatabasesFenced:true})]);
 Object.assign(record,{state:'prepared-fenced',identity,physicalId,treasuryId,ledger:local,finishedAt:new Date().toISOString()});save();
 console.log(JSON.stringify(record));
}catch(error){record.state='stopped-preserving-committed-fences';record.errorCode=error?.code??error?.name??'Error';save();throw Error('Authority preparation stopped; inspect protected receipt before any retry');}
finally{await admin.end();await ledger.end();await registry?.end();}
