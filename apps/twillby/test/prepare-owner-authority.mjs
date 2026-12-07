// Additive cutover: preserve the accepted ledger and admit a distinct owner identity.
import pg from 'pg';
import assert from 'node:assert/strict';
import {openSync,closeSync,writeFileSync,copyFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {applyTestMigrations} from '../build/migrate-test-database.js';
import {ledgerIdentity} from '../build/treasury-admission.js';
if(process.env.PGUSER!=='twillby_test_admin'||process.env.PGHOST!=='127.0.0.1'||process.env.PGPORT!=='55433'||process.env.TWILLBY_TEST_DATABASE!=='1'||!process.argv.includes('--prepare-isolated-owner-authority'))throw Error('Explicit protected operator preparation required');
const path='../../.runtime/transactions/TW-WO-004-owner-prepare-r1.json';closeSync(openSync(path,'wx',0o600));
const record={state:'in-progress',network:'isolated-devnet',startedAt:new Date().toISOString()},save=()=>writeFileSync(path,JSON.stringify(record,null,2)+'\n');save();
const admin=new pg.Pool({database:'postgres'}),ledger=new pg.Pool({database:'twillby_economy_test'}),registry=new pg.Pool({database:'twillby_treasury_authority_test'});let owner;
try{
 const treasury=(await ledger.query('SELECT * FROM physical_treasury_accounts WHERE enabled')).rows;assert.equal(treasury.length,1);
 const zero=async()=>{assert.equal((await ledger.query('SELECT COALESCE(SUM(reserved+task_reserved),0)::text AS held FROM programmes')).rows[0].held,'0');assert.equal((await ledger.query("SELECT 1 FROM treasury_dispatch_claims WHERE state IN ('prepared','claimed')")).rowCount,0);};await zero();
 await registry.query("UPDATE treasury_ledger_admissions SET state='fenced' WHERE node_public_key=$1 AND state='active'",[treasury[0].node_public_key]);await ledger.query('UPDATE physical_treasury_accounts SET enabled=false WHERE id=$1',[treasury[0].id]);await zero();
 copyFileSync('../../scripts/backup-owner-checkpoint.py','\\\\wsl.localhost\\Ubuntu\\home\\timot\\twillby-work\\backup-owner-checkpoint.py');
 record.backups=JSON.parse(execFileSync('wsl.exe',['-d','Ubuntu','--cd','/home/timot','--exec','python3','/home/timot/twillby-work/backup-owner-checkpoint.py'],{input:JSON.stringify({password:process.env.PGPASSWORD}),encoding:'utf8',stdio:['pipe','pipe','pipe']}));assert.ok(record.backups.every(b=>b.readable));save();
 const directory=fileURLToPath(new URL('../sql',import.meta.url));record.productMigrations=await applyTestMigrations(ledger,'twillby_economy_test',directory);save();
 for(const table of ['member_wallet_challenges','member_wallet_connections','commerce_owner_grants'])await ledger.query(`GRANT SELECT,INSERT ON ${table} TO twillby_app`);
 await ledger.query('GRANT UPDATE(consumed_at) ON member_wallet_challenges TO twillby_app; GRANT UPDATE(revoked_at) ON member_wallet_connections TO twillby_app; GRANT UPDATE(settled_fee) ON treasury_dispatch_claims TO twillby_treasury_gateway');
 const password=process.env.TWILLBY_NEW_OWNER_DB_PASSWORD;assert.match(password,/^[A-Za-z0-9+/_=-]{32,}$/);
 assert.equal((await admin.query("SELECT 1 FROM pg_roles WHERE rolname='twillby_owner_authority'")).rowCount,0);assert.equal((await admin.query("SELECT 1 FROM pg_database WHERE datname='twillby_owner_authority_test'")).rowCount,0);
 await admin.query(`CREATE ROLE twillby_owner_authority LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD '${password}'`);await admin.query('CREATE DATABASE twillby_owner_authority_test OWNER twillby_test_admin');owner=new pg.Pool({database:'twillby_owner_authority_test'});
 record.ownerMigrations=await applyTestMigrations(owner,'twillby_owner_authority_test',directory);
 await owner.query('REVOKE ALL ON DATABASE twillby_owner_authority_test FROM PUBLIC; GRANT CONNECT ON DATABASE twillby_owner_authority_test TO twillby_owner_authority; REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO twillby_owner_authority');
 await owner.query('GRANT SELECT,INSERT,UPDATE ON owner_wallet_authorizations,owner_wallet_units TO twillby_owner_authority; GRANT SELECT ON physical_treasury_accounts,treasury_dispatch_claims,treasury_ledger_identity TO twillby_owner_authority; GRANT UPDATE(observed_available,observed_spent,observed_at) ON physical_treasury_accounts TO twillby_owner_authority; GRANT UPDATE(state,dispatch_claimed_at,settled_fee) ON treasury_dispatch_claims TO twillby_owner_authority');
 const identity={genesis:'0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19',publicKey:'03102a92c2376eff7e9c9bfef6ce25c2a62b1f673604d6caf4b2ad07af2d2940bc',asset:'CKB'},physicalId=randomUUID();
 await owner.query("INSERT INTO physical_treasury_accounts(id,network_genesis,node_public_key,asset,observed_available,observed_at,enabled) VALUES($1,$2,$3,'CKB',0,now(),true)",[physicalId,identity.genesis,identity.publicKey]);await owner.query('UPDATE treasury_authority_policy SET enforce_binding=true');
 const local=await ledgerIdentity(owner);await registry.query("INSERT INTO treasury_ledger_admissions(network_genesis,node_public_key,asset,ledger_id,database_fingerprint,state) VALUES($1,$2,'CKB',$3,$4,'active')",[identity.genesis,identity.publicKey,local.ledgerId,local.databaseFingerprint]);
 // Product cannot connect to this ledger; owner cannot connect to product/provider.
 assert.equal((await admin.query("SELECT has_database_privilege('twillby_app','twillby_owner_authority_test','CONNECT') AS allowed")).rows[0].allowed,false);
 await ledger.query('UPDATE physical_treasury_accounts SET enabled=true WHERE id=$1',[treasury[0].id]);await registry.query("UPDATE treasury_ledger_admissions SET state='active' WHERE node_public_key=$1",[treasury[0].node_public_key]);
 Object.assign(record,{state:'prepared',identity,physicalId,ledger:local,finishedAt:new Date().toISOString()});save();console.log(JSON.stringify(record));
}catch(error){record.state='stopped-preserving-fence';record.errorCode=error.code??error.name;save();throw Error('Owner preparation stopped; inspect exclusive receipt and preserve financial state');}
finally{await admin.end();await ledger.end();await registry.end();await owner?.end();}
