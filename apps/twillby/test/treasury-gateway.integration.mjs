import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import pg from 'pg';
import {biscuitRuntime} from '../build/biscuit-runtime.js';
import {RemoteTreasury} from '../build/remote-treasury.js';
import {ledgerIdentity} from '../build/treasury-admission.js';
import {reserve} from '../build/reserve.js';
import {bindInvoice,dispatchOnce,reconcileOrder} from '../build/payment-engine.js';

const eligible=process.env.TWILLBY_TEST_DATABASE==='1'&&process.env.PGDATABASE==='twillby_integration_test';
test('scoped gateway consumes one SQL claim, survives interrupted dispatch, reconciles fenced and finalizes once',{skip:!eligible,timeout:60000},async()=>{
 const pool=new pg.Pool(),registry=new pg.Pool({database:'twillby_integration_provider_test'});
 const [user,community,physical,treasury,programme,provider,offering,pass]=Array.from({length:8},randomUUID);
 const identity={genesis:'fixture-'+physical,publicKey:'02'+'12'.repeat(32),asset:'CKB'};
 const runtime=await biscuitRuntime(),keys=new runtime.KeyPair(0),secret=keys.getPrivateKey(),publicKey=keys.getPublicKey();
 const issue=code=>{const b=new runtime.BiscuitBuilder();b.addCode(code);const parent=b.build(secret);const block=new runtime.BlockBuilder();block.addCode('check if audience("twillby-treasury-gateway");');const t=parent.appendBlock(block);try{return t.toBase64();}finally{t.free();parent.free();}};
 const observer=issue('read("node"); read("channels"); read("payments"); read("invoices");'),payer=issue('write("payments");');
 let child,port,adapter;
 const start=async()=>{
  child=fork(new URL('./treasury-gateway-fixture.mjs',import.meta.url),[],{env:{...process.env,GATEWAY_FIXTURE_PHYSICAL_ID:physical,GATEWAY_FIXTURE_PUBLIC_KEY:publicKey.toString()},stdio:['ignore','ignore','ignore','ipc']});
  const [message]=await Promise.race([once(child,'message'),once(child,'exit').then(()=>{throw Error('Gateway fixture exited');})]);
  port=message.port;adapter=new RemoteTreasury('http://127.0.0.1:'+port,observer,payer,'sponsored_order');
 };
 const stop=async()=>{if(child?.exitCode===null){const done=once(child,'exit');child.kill();await done;}};
 const post=async(path,token,body)=>fetch('http://127.0.0.1:'+port+path,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify(body)});
 try{
  await registry.query(readFileSync(new URL('../sql/authority_registry_001.sql',import.meta.url),'utf8').replace('CREATE TABLE treasury_ledger_admissions','CREATE TABLE IF NOT EXISTS treasury_ledger_admissions').replace('CREATE TABLE treasury_authority_events','CREATE TABLE IF NOT EXISTS treasury_authority_events'));
  const local=await ledgerIdentity(pool);
  await registry.query("INSERT INTO treasury_ledger_admissions(network_genesis,node_public_key,asset,ledger_id,database_fingerprint,state) VALUES($1,$2,'CKB',$3,$4,'active')",[identity.genesis,identity.publicKey,local.ledgerId,local.databaseFingerprint]);
  await pool.query('CREATE TABLE IF NOT EXISTS treasury_gateway_fixture_dispatches(physical_id uuid,payment_hash text,status text,calls integer NOT NULL DEFAULT 0,PRIMARY KEY(physical_id,payment_hash))');
  await pool.query('INSERT INTO users(id,display_name,email) VALUES($1,$2,$3)',[user,'Gateway fixture',user+'@test.invalid']);
  await pool.query('INSERT INTO communities VALUES($1,$2,$3)',[community,'Gateway fixture',user]);
  await pool.query("INSERT INTO memberships VALUES($1,$2,'member')",[community,user]);
  await pool.query("INSERT INTO physical_treasury_accounts(id,network_genesis,node_public_key,asset,observed_available,observed_at,enabled) VALUES($1,$2,$3,'CKB',1000,now(),true)",[physical,identity.genesis,identity.publicKey]);
  await pool.query("INSERT INTO treasury_accounts(id,community_id,custody_description,adapter_reference,physical_account_id) VALUES($1,$2,'fixture',$4,$3)",[treasury,community,physical,treasury]);
  await pool.query("INSERT INTO programmes(id,community_id,treasury_id,name,status,allocation) VALUES($1,$2,$3,'Programme','published',1000)",[programme,community,treasury]);
  await pool.query("INSERT INTO providers VALUES($1,'Provider','https://example.invalid')",[provider]);
  await pool.query("INSERT INTO offerings VALUES($1,$2,'Service','Fixture',$3,'CKB',60,true)",[offering,provider,identity.publicKey]);
  await pool.query('INSERT INTO programme_offerings VALUES($1,$2)',[programme,offering]);
  await pool.query("INSERT INTO passes(id,programme_id,member_id,offering_id,destination,asset,max_price,spending_limit,expires_at) VALUES($1,$2,$3,$4,$5,'CKB',60,1000,now()+interval '1 day')",[pass,programme,user,offering,identity.publicKey]);
  await start();
  assert.equal((await post('/payment',observer,{})).status,403);
  assert.equal((await post('/capacity',payer,{kind:'sponsored_order'})).status,403);
  assert.equal((await post('/recover-dispatch',observer,{})).status,403);
  assert.equal((await post('/rpc',payer,{method:'shutdown_channel'})).status,404);
  const proof=await adapter.capacity();assert.equal(proof.available,'1000');
  const hash='0x'+randomBytes(32).toString('hex'),invoice='fixture-invoice-'+randomUUID();
  const order=await reserve(pool,user,pass,offering,'interrupted','5',proof);
  await bindInvoice(pool,{decodeInvoice:async()=>({paymentHash:hash,destination:identity.publicKey,asset:'CKB',amount:'60',expiresAt:new Date(Date.now()+60000).toISOString()})},order.id,invoice);
  await pool.query("INSERT INTO treasury_gateway_fixture_dispatches VALUES($1,$2,'interrupt',0)",[physical,hash]);
  const dispatch=dispatchOnce(pool,adapter,order.id,{enqueue:async()=>{}});
  for(let attempt=0;attempt<100;attempt++){
   if((await pool.query('SELECT calls FROM treasury_gateway_fixture_dispatches WHERE physical_id=$1 AND payment_hash=$2',[physical,hash])).rows[0].calls===1)break;
   await new Promise(resolve=>setTimeout(resolve,20));
  }
  assert.equal((await pool.query('SELECT calls FROM treasury_gateway_fixture_dispatches WHERE physical_id=$1',[physical])).rows[0].calls,1);
  await stop();assert.equal((await dispatch).state,'ambiguous');await start();
  assert.equal((await pool.query('SELECT reserved FROM programmes WHERE id=$1',[programme])).rows[0].reserved,'65');
  const claim=(await pool.query('SELECT * FROM treasury_dispatch_claims WHERE source_id=$1',[order.id])).rows[0];
  const input={invoice,paymentHash:hash,reference:order.id,destination:identity.publicKey,asset:'CKB',amount:'60',maxFee:'5',expiresAt:new Date(claim.authorization_expires_at).toISOString()};
  assert.equal((await adapter.payAuthorized({...input,maxFee:'6'})).state,'ambiguous');
  const repeated=await Promise.all(Array.from({length:8},()=>adapter.payAuthorized(input)));
  assert.ok(repeated.every(result=>result.state==='ambiguous'));
  assert.equal((await pool.query('SELECT calls FROM treasury_gateway_fixture_dispatches WHERE physical_id=$1',[physical])).rows[0].calls,1,'restart and concurrent duplicate requests never resend');
  await registry.query("UPDATE treasury_ledger_admissions SET state='fenced' WHERE network_genesis=$1",[identity.genesis]);
  const fencedDuplicate=await adapter.payAuthorized(input);assert.equal(fencedDuplicate.state,'ambiguous');assert.notEqual(fencedDuplicate.evidence?.notDispatched,true,'fencing an already-claimed payment never releases its funds');
  await assert.rejects(adapter.capacity());
  assert.equal((await adapter.reconcile(order.id,hash)).state,'pending','status recovery remains available while fenced');
  await pool.query('UPDATE physical_treasury_accounts SET observed_available=0 WHERE id=$1',[physical]);
  await pool.query("UPDATE treasury_gateway_fixture_dispatches SET status='settled' WHERE physical_id=$1",[physical]);
  let paid=false;const verifier={verify:async()=>paid?{state:'paid',receipt:{fixture:true,hash},delivery:'fixture://resource'}:{state:'unpaid'}};
  assert.equal((await reconcileOrder(pool,adapter,verifier,order.id)).state,'awaiting_provider');
  assert.equal((await pool.query('SELECT observed_available FROM physical_treasury_accounts WHERE id=$1',[physical])).rows[0].observed_available,'1000','terminal recovery refreshes liquidity excluded while a payment was held');
  assert.equal((await pool.query('SELECT reserved FROM programmes WHERE id=$1',[programme])).rows[0].reserved,'65');
  paid=true;
  await Promise.all([reconcileOrder(pool,adapter,verifier,order.id),reconcileOrder(pool,adapter,verifier,order.id)]);
  assert.deepEqual((await pool.query('SELECT reserved,spent FROM programmes WHERE id=$1',[programme])).rows[0],{reserved:'0',spent:'62'});
  assert.equal((await pool.query('SELECT count(*) FROM settlement_receipts WHERE order_id=$1',[order.id])).rows[0].count,'1');
  assert.equal((await pool.query('SELECT state FROM treasury_dispatch_claims WHERE source_id=$1',[order.id])).rows[0].state,'settled');
  // A second interruption before the gateway is contacted has a durable,
  // provable no-dispatch outcome. Recovery retires it rather than paying it.
  await registry.query("UPDATE treasury_ledger_admissions SET state='active' WHERE network_genesis=$1",[identity.genesis]);
  const secondProof=await adapter.capacity(),secondHash='0x'+randomBytes(32).toString('hex');
  const second=await reserve(pool,user,pass,offering,'before-gateway','5',secondProof);
  await bindInvoice(pool,{decodeInvoice:async()=>({paymentHash:secondHash,destination:identity.publicKey,asset:'CKB',amount:'60',expiresAt:new Date(Date.now()+60000).toISOString()})},second.id,'fixture-before-gateway');
  await dispatchOnce(pool,{payAuthorized:async()=>{throw Error('Interrupted before gateway contact');}},second.id,{enqueue:async()=>{}});
  assert.equal((await pool.query('SELECT state FROM treasury_dispatch_claims WHERE source_id=$1',[second.id])).rows[0].state,'prepared');
  await registry.query("UPDATE treasury_ledger_admissions SET state='fenced' WHERE network_genesis=$1",[identity.genesis]);
  assert.equal((await reconcileOrder(pool,adapter,verifier,second.id)).state,'failed');
  assert.deepEqual((await pool.query('SELECT reserved,spent FROM programmes WHERE id=$1',[programme])).rows[0],{reserved:'0',spent:'62'});
  assert.equal((await pool.query('SELECT state FROM treasury_dispatch_claims WHERE source_id=$1',[second.id])).rows[0].state,'failed');
  assert.equal((await pool.query('SELECT SUM(calls)::int AS calls FROM treasury_gateway_fixture_dispatches WHERE physical_id=$1',[physical])).rows[0].calls,1);
 }finally{
  await stop();
  await registry.query('DELETE FROM treasury_ledger_admissions WHERE network_genesis=$1',[identity.genesis]);
  await pool.query('DELETE FROM treasury_gateway_fixture_dispatches WHERE physical_id=$1',[physical]);
  for(const table of ['settlement_receipts','entitlements','payment_attempts'])await pool.query(`DELETE FROM ${table} WHERE order_id IN(SELECT id FROM orders WHERE programme_id=$1)`,[programme]);
  await pool.query('DELETE FROM treasury_dispatch_claims WHERE physical_account_id=$1',[physical]);
  await pool.query('DELETE FROM orders WHERE programme_id=$1',[programme]);await pool.query('DELETE FROM passes WHERE programme_id=$1',[programme]);
  await pool.query('DELETE FROM programme_offerings WHERE programme_id=$1',[programme]);await pool.query('DELETE FROM offerings WHERE provider_id=$1',[provider]);await pool.query('DELETE FROM providers WHERE id=$1',[provider]);
  await pool.query('DELETE FROM programmes WHERE id=$1',[programme]);await pool.query('DELETE FROM treasury_accounts WHERE id=$1',[treasury]);await pool.query('DELETE FROM physical_treasury_accounts WHERE id=$1',[physical]);
  await pool.query('DELETE FROM memberships WHERE community_id=$1',[community]);await pool.query('DELETE FROM communities WHERE id=$1',[community]);await pool.query('DELETE FROM users WHERE id=$1',[user]);
  await pool.end();await registry.end();publicKey.free();secret.free();keys.free();
 }
});
