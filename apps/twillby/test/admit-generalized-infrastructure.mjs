import pg from 'pg';
import assert from 'node:assert/strict';
import {openSync,closeSync,writeFileSync,readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {ledgerIdentity} from '../build/treasury-admission.js';
import {migrateCommerceProvider} from '../build/commerce-provider-migration.js';
if(process.env.PGUSER!=='twillby_test_admin'||process.env.PGHOST!=='127.0.0.1'||process.env.PGPORT!=='55433'||!process.argv.includes('--admit-005a-infrastructure'))throw Error('Explicit infrastructure admission required');
const confirmation=JSON.parse(readFileSync('../../.runtime/transactions/TW-WO-005A-organizer-two-provider-b-confirmation-r1.json','utf8'));assert.equal(confirmation.state,'both-peers-ready');
const path='../../.runtime/transactions/TW-WO-005A-infrastructure-r1.json';closeSync(openSync(path,'wx',0o600));const record={network:'isolated-devnet',state:'preparing',physicalId:randomUUID(),nodeKey:confirmation.sender,channelId:confirmation.channelId,providerKey:confirmation.receiver},save=()=>writeFileSync(path,JSON.stringify(record,null,2)+'\n');save();
const admin=new pg.Pool({database:'postgres'}),ledger=new pg.Pool({database:'twillby_economy_test'}),registry=new pg.Pool({database:'twillby_treasury_authority_test'});let provider;
try{
 assert.equal((await registry.query('SELECT 1 FROM treasury_ledger_admissions WHERE node_public_key=$1',[record.nodeKey])).rowCount,0,'Existing admissions must never be replaced');
 assert.equal((await ledger.query('SELECT 1 FROM physical_treasury_accounts WHERE node_public_key=$1',[record.nodeKey])).rowCount,0);
 const genesis='0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19',identity=await ledgerIdentity(ledger);
 await ledger.query("INSERT INTO physical_treasury_accounts(id,network_genesis,node_public_key,asset,observed_available,observed_at,enabled) VALUES($1,$2,$3,'CKB',0,now(),true)",[record.physicalId,genesis,record.nodeKey]);
 await registry.query("INSERT INTO treasury_ledger_admissions(network_genesis,node_public_key,asset,ledger_id,database_fingerprint,state) VALUES($1,$2,'CKB',$3,$4,'active')",[genesis,record.nodeKey,identity.ledgerId,identity.databaseFingerprint]);
 assert.equal((await admin.query("SELECT 1 FROM pg_database WHERE datname='twillby_generalized_provider_b_test'")).rowCount,0);
 await admin.query('CREATE DATABASE twillby_generalized_provider_b_test OWNER twillby_test_admin');provider=new pg.Pool({database:'twillby_generalized_provider_b_test'});record.providerMigration=await migrateCommerceProvider(provider);
 await provider.query('REVOKE ALL ON DATABASE twillby_generalized_provider_b_test FROM PUBLIC; GRANT CONNECT ON DATABASE twillby_generalized_provider_b_test TO twillby_commerce_provider; REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE ON SCHEMA public TO twillby_commerce_provider; GRANT SELECT,INSERT,UPDATE,DELETE ON provider_commerce_agreements,provider_commerce_units,provider_media_events TO twillby_commerce_provider; GRANT SELECT,INSERT ON provider_digital_resources TO twillby_commerce_provider');
 record.state='admitted';record.ledger=identity;save();console.log(JSON.stringify(record));
}catch(error){record.state='stopped-preserving-state';record.code=error.code??error.name;save();throw Error('Infrastructure admission stopped; inspect receipt without rerunning');}finally{await admin.end();await ledger.end();await registry.end();await provider?.end();}
