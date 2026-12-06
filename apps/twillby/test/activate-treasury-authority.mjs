// Admit the prepared authoritative ledger after verifying fences and capabilities.
// No payment, invoice or channel mutation occurs in this operation.
import pg from 'pg';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,openSync,closeSync} from 'node:fs';
import {ledgerIdentity} from '../build/treasury-admission.js';
if(!process.argv.includes('--activate-isolated-devnet-authority')||process.env.PGHOST!=='127.0.0.1'||process.env.PGPORT!=='55433'||process.env.PGUSER!=='twillby_test_admin'||process.env.TWILLBY_TEST_DATABASE!=='1')throw Error('Explicit isolated activation required');
const prepared=JSON.parse(readFileSync(process.env.TWILLBY_AUTHORITY_PREPARE_RECEIPT,'utf8'));assert.equal(prepared.state,'prepared-fenced');
const path=process.env.TWILLBY_AUTHORITY_ACTIVATE_RECEIPT;closeSync(openSync(path,'wx',0o600));
const record={network:'isolated-devnet',startedAt:new Date().toISOString(),state:'in-progress',steps:[]};
const save=()=>writeFileSync(path,JSON.stringify(record,null,2)+'\n');save();
const ledger=new pg.Pool({database:'twillby_economy_test'}),legacy=new pg.Pool({database:'twillby_test'}),registry=new pg.Pool({database:'twillby_treasury_authority_test'});
try{
 assert.deepEqual(await ledgerIdentity(ledger),prepared.ledger);
 assert.ok((await legacy.query('SELECT fenced FROM financial_account_fences')).rows.every(row=>row.fenced));
 assert.equal((await ledger.query('SELECT fenced FROM financial_account_fences WHERE treasury_id=$1',[prepared.treasuryId])).rows[0].fenced,true);
 assert.equal((await ledger.query('SELECT COALESCE(SUM(reserved+task_reserved),0)::text AS held FROM programmes')).rows[0].held,'0');
 const permissions=(await ledger.query(`SELECT
  has_table_privilege('twillby_app','physical_treasury_accounts','UPDATE') AS app_capacity_write,
  has_table_privilege('twillby_app','treasury_dispatch_claims','INSERT') AS app_claim_insert,
  has_table_privilege('twillby_app','treasury_dispatch_claims','UPDATE') AS app_claim_update,
  has_column_privilege('twillby_treasury_gateway','physical_treasury_accounts','enabled','UPDATE') AS gateway_enable,
  has_column_privilege('twillby_treasury_gateway','physical_treasury_accounts','observed_available','UPDATE') AS gateway_observe,
  has_table_privilege('twillby_treasury_gateway','orders','INSERT') AS gateway_create_order,
  pg_get_userbyid((SELECT datdba FROM pg_database WHERE datname=current_database())) AS database_owner`)).rows[0];
 assert.deepEqual(permissions,{app_capacity_write:false,app_claim_insert:false,app_claim_update:false,gateway_enable:false,gateway_observe:true,gateway_create_order:false,database_owner:'twillby_test_admin'});
 const registryPermissions=(await registry.query(`SELECT has_table_privilege('twillby_authority_reader','treasury_ledger_admissions','SELECT') AS observe,has_table_privilege('twillby_authority_reader','treasury_ledger_admissions','UPDATE') AS mutate,has_database_privilege('twillby_app',current_database(),'CONNECT') AS app_connect`)).rows[0];
 assert.deepEqual(registryPermissions,{observe:true,mutate:false,app_connect:false});record.permissions={ledger:permissions,registry:registryPermissions};
 const scopeRoot='\\\\wsl.localhost\\Ubuntu\\home\\timot\\twillby-work\\tw-wo004-authority\\secrets\\';
 const observer=readFileSync(scopeRoot+'observer.biscuit','utf8').trim(),payer=readFileSync(scopeRoot+'payer.biscuit','utf8').trim();
 const request=async(path,token,body)=>fetch('http://127.0.0.1:18887'+path,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 assert.equal((await request('/capacity',observer,{kind:'sponsored_order'})).status,503,'fenced admission denies real capacity');
 assert.equal((await request('/payment',observer,{})).status,403);assert.equal((await request('/capacity',payer,{})).status,403);assert.equal((await request('/rpc',payer,{method:'shutdown_channel'})).status,404);
 record.steps.push('known-legacy-writer-fenced-and-capabilities-enforced');save();
 const rpc=async(method,params)=>{const response=await fetch('http://127.0.0.1:18314',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+observer},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(10000)});const body=await response.json();assert.equal(body.error,undefined);return body.result;};
 const node=await rpc('node_info',[]);assert.equal(node.chain_hash,prepared.identity.genesis);assert.equal(node.pubkey,prepared.identity.publicKey);
 const channels=(await rpc('list_channels',[{only_pending:false}])).channels;
 const clean=channels.filter(channel=>channel.state?.state_name==='ChannelReady'&&channel.enabled&&!(channel.pending_tlcs||[]).length&&!channel.udt_type_script);
 const available=clean.reduce((sum,channel)=>sum+BigInt(channel.local_balance),0n).toString();
 const baseline=(await ledger.query('SELECT SUM(spent)::text AS spent FROM programmes')).rows[0].spent;assert.equal(baseline,prepared.before.spent);
 await ledger.query('UPDATE physical_treasury_accounts SET observed_available=$2,observed_spent=$3,observed_at=now(),enabled=true WHERE id=$1',[prepared.physicalId,available,baseline]);
 await registry.query("UPDATE treasury_ledger_admissions SET state='active',admitted_at=now() WHERE network_genesis=$1 AND ledger_id=$2 AND database_fingerprint=$3",[prepared.identity.genesis,prepared.ledger.ledgerId,prepared.ledger.databaseFingerprint]);
 const ready=await request('/capacity',observer,{kind:'sponsored_order'});assert.equal(ready.status,200);record.capacity=await ready.json();assert.ok(BigInt(record.capacity.available)>0n);
 // Only the new source process is running on 18884. The original database
 // remains permanently fenced; the authority registry has no automatic lease.
 await ledger.query("UPDATE financial_account_fences SET fenced=false,reason='Authoritative guarded ledger active; original database remains fenced',changed_at=now() WHERE treasury_id=$1",[prepared.treasuryId]);
 await registry.query("INSERT INTO treasury_authority_events(event_type,evidence) VALUES('admitted',$1)",[JSON.stringify({identity:prepared.identity,ledger:prepared.ledger,physicalId:prepared.physicalId,capacity:record.capacity})]);
 Object.assign(record,{state:'active',physicalId:prepared.physicalId,ledger:prepared.ledger,physicalAvailableShannons:available,spentBaselineShannons:baseline,legacyWriterStillFenced:true,nativeRpcBoundary:'Native Biscuit scopes enforced on private devnet RPC; public deployment and container network isolation remain unqualified',finishedAt:new Date().toISOString()});save();console.log(JSON.stringify(record));
}catch(error){record.state='stopped-inspect-committed-stages';record.errorCode=error?.code??error?.name??'Error';save();throw Error('Authority activation stopped; inspect the exclusive receipt before proceeding');}
finally{await ledger.end();await legacy.end();await registry.end();}
