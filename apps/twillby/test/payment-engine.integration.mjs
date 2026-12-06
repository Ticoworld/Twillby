import {test,after} from 'node:test';
import {strict as assert} from 'node:assert';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {reserve} from '../build/reserve.js';
import {bindInvoice,dispatchOnce,reconcileOrder} from '../build/payment-engine.js';

const pool=new pg.Pool({host:process.env.PGHOST,port:Number(process.env.PGPORT),database:process.env.PGDATABASE,user:process.env.PGUSER});
const safeTestDatabase=process.env.TWILLBY_TEST_DATABASE==='1'&&/(^|[_-])test([_-]|$)/i.test(process.env.PGDATABASE||'');
const proof=()=>({available:'1000',reserved:'0',observedAt:new Date().toISOString()});
after(async()=>{await pool.end();});

async function fixture(){
 const [user,community,treasury,programme,provider,offering,pass]=Array.from({length:7},randomUUID);
 await pool.query('INSERT INTO users(id,display_name,email) VALUES($1,$2,$3)',[user,'Member',`${user}@test.invalid`]);
 await pool.query('INSERT INTO communities VALUES($1,$2,$3)',[community,'C',user]);
 await pool.query("INSERT INTO memberships VALUES($1,$2,'member')",[community,user]);
 await pool.query("INSERT INTO treasury_accounts VALUES($1,$2,'test',$3)",[treasury,community,treasury]);
 await pool.query("INSERT INTO programmes(id,community_id,treasury_id,name,status,allocation) VALUES($1,$2,$3,'P','published',100)",[programme,community,treasury]);
 await pool.query("INSERT INTO providers VALUES($1,'Provider','https://example.invalid')",[provider]);
 await pool.query("INSERT INTO offerings VALUES($1,$2,'Guide','Useful','dest','CKB',60,true)",[offering,provider]);
 await pool.query('INSERT INTO programme_offerings VALUES($1,$2)',[programme,offering]);
 await pool.query("INSERT INTO passes(id,programme_id,member_id,offering_id,destination,asset,max_price,spending_limit,expires_at) VALUES($1,$2,$3,$4,'dest','CKB',60,100,now()+interval '1 day')",[pass,programme,user,offering]);
 return {user,community,treasury,programme,provider,offering,pass,async cleanup(){
  await pool.query('DELETE FROM settlement_receipts WHERE order_id IN (SELECT id FROM orders WHERE programme_id=$1)',[programme]);
  await pool.query('DELETE FROM entitlements WHERE order_id IN (SELECT id FROM orders WHERE programme_id=$1)',[programme]);
  await pool.query('DELETE FROM payment_attempts WHERE order_id IN (SELECT id FROM orders WHERE programme_id=$1)',[programme]);
  await pool.query('DELETE FROM orders WHERE programme_id=$1',[programme]);
  await pool.query('DELETE FROM passes WHERE programme_id=$1',[programme]);
  await pool.query('DELETE FROM programme_offerings WHERE programme_id=$1',[programme]);
  await pool.query('DELETE FROM offerings WHERE provider_id=$1',[provider]);
  await pool.query('DELETE FROM providers WHERE id=$1',[provider]);
  await pool.query('DELETE FROM programmes WHERE id=$1',[programme]);
  await pool.query('DELETE FROM treasury_accounts WHERE id=$1',[treasury]);
  await pool.query('DELETE FROM memberships WHERE community_id=$1',[community]);
  await pool.query('DELETE FROM communities WHERE id=$1',[community]);
  await pool.query('DELETE FROM users WHERE id=$1',[user]);
 }};
}

test('ambiguous dispatch retains funds until independent settlement and finalizes once',{skip:!safeTestDatabase},async()=>{
 const f=await fixture(),hash='0x'+'ab'.repeat(32);let calls=0,settled=false,providerPaid=false;const enqueued=[];
 const adapter={
  decodeInvoice:async()=>({paymentHash:hash,destination:'dest',asset:'CKB',amount:'60',expiresAt:new Date(Date.now()+30000).toISOString()}),
  payAuthorized:async()=>{calls++;return {state:'ambiguous'};},
  reconcile:async()=>settled?{state:'settled',fee:'2'}:{state:'pending'},
 };
 const verifier={verify:async()=>providerPaid?{state:'paid',receipt:{hash},delivery:'provider://delivery'}:{state:'unpaid'}};
 const queue={enqueue:async(_client,id)=>{enqueued.push(id);}};
 try{
  const order=await reserve(pool,f.user,f.pass,f.offering,'key','5',proof());
  await bindInvoice(pool,adapter,order.id,'invoice');
  await pool.query('UPDATE passes SET revoked_at=now() WHERE id=$1',[f.pass]);
  await assert.rejects(dispatchOnce(pool,adapter,order.id,queue));
  assert.equal(calls,0);assert.equal(enqueued.length,0);
  await pool.query('UPDATE passes SET revoked_at=NULL WHERE id=$1',[f.pass]);
  const dispatches=await Promise.allSettled([dispatchOnce(pool,adapter,order.id,queue),dispatchOnce(pool,adapter,order.id,queue)]);
  assert.equal(dispatches.filter(x=>x.status==='fulfilled').length,1);assert.equal(calls,1);assert.deepEqual(enqueued,[order.id]);
  assert.equal((await reconcileOrder(pool,adapter,verifier,order.id)).state,'pending');
  let totals=(await pool.query('SELECT reserved,spent FROM programmes WHERE id=$1',[f.programme])).rows[0];
  assert.deepEqual(totals,{reserved:'65',spent:'0'});assert.equal(calls,1);
  settled=true;assert.equal((await reconcileOrder(pool,adapter,verifier,order.id)).state,'awaiting_provider');
  assert.equal((await pool.query('SELECT state FROM orders WHERE id=$1',[order.id])).rows[0].state,'ambiguous');assert.equal(calls,1);
  providerPaid=true;assert.equal((await reconcileOrder(pool,adapter,verifier,order.id)).state,'delivered');
  totals=(await pool.query('SELECT reserved,spent FROM programmes WHERE id=$1',[f.programme])).rows[0];
  assert.deepEqual(totals,{reserved:'0',spent:'62'});
  assert.equal((await pool.query('SELECT count(*) FROM entitlements WHERE order_id=$1',[order.id])).rows[0].count,'1');assert.equal(calls,1);
 }finally{await f.cleanup();}
});

test('known no-dispatch and terminal failed outcomes release reservations exactly once',{skip:!safeTestDatabase},async()=>{
 const f=await fixture();let currentHash='0x'+'ef'.repeat(32),mode='rejected',verifyCalls=0;const enqueued=[];
 const adapter={
  decodeInvoice:async()=>({paymentHash:currentHash,destination:'dest',asset:'CKB',amount:'60',expiresAt:new Date(Date.now()+30000).toISOString()}),
  payAuthorized:async()=>mode==='rejected'?{state:'failed',evidence:{notDispatched:true}}:{state:'ambiguous'},
  reconcile:async()=>({state:'failed'}),
 };
 const verifier={verify:async()=>{verifyCalls++;return {state:'unpaid'};}};
 const queue={enqueue:async(_client,id)=>{enqueued.push(id);}};
 try{
  const first=await reserve(pool,f.user,f.pass,f.offering,'not-sent','5',proof());
  await bindInvoice(pool,adapter,first.id,'invoice');assert.equal((await dispatchOnce(pool,adapter,first.id,queue)).state,'failed');
  let state=(await pool.query('SELECT o.state,a.state AS attempt,p.reserved AS programme_reserved,p.spent,x.reserved AS pass_reserved FROM orders o JOIN payment_attempts a ON a.order_id=o.id JOIN programmes p ON p.id=o.programme_id JOIN passes x ON x.id=o.pass_id WHERE o.id=$1',[first.id])).rows[0];
  assert.deepEqual(state,{state:'failed',attempt:'failed',programme_reserved:'0',spent:'0',pass_reserved:'0'});
  mode='ambiguous';currentHash='0x'+'01'.repeat(32);
  const second=await reserve(pool,f.user,f.pass,f.offering,'terminal-fail','5',proof());
  await bindInvoice(pool,adapter,second.id,'invoice');assert.equal((await dispatchOnce(pool,adapter,second.id,queue)).state,'ambiguous');
  assert.equal((await reconcileOrder(pool,adapter,verifier,second.id)).state,'failed');assert.equal(verifyCalls,0);assert.deepEqual(enqueued,[first.id,second.id]);
  state=(await pool.query('SELECT o.state,a.state AS attempt,p.reserved AS programme_reserved,p.spent,x.reserved AS pass_reserved FROM orders o JOIN payment_attempts a ON a.order_id=o.id JOIN programmes p ON p.id=o.programme_id JOIN passes x ON x.id=o.pass_id WHERE o.id=$1',[second.id])).rows[0];
  assert.deepEqual(state,{state:'failed',attempt:'failed',programme_reserved:'0',spent:'0',pass_reserved:'0'});
 }finally{await f.cleanup();}
});

test('queue enqueue failure rolls back dispatch claim and never calls Fiber',{skip:!safeTestDatabase},async()=>{
 const f=await fixture(),hash='0x'+'cd'.repeat(32);let calls=0;
 const adapter={decodeInvoice:async()=>({paymentHash:hash,destination:'dest',asset:'CKB',amount:'60',expiresAt:new Date(Date.now()+30000).toISOString()}),payAuthorized:async()=>{calls++;return {state:'success'};}};
 const queue={enqueue:async()=>{throw new Error('queue unavailable');}};
 try{
  const order=await reserve(pool,f.user,f.pass,f.offering,'queue-failure','5',proof());await bindInvoice(pool,adapter,order.id,'invoice');
  await assert.rejects(dispatchOnce(pool,adapter,order.id,queue));assert.equal(calls,0);
  assert.equal((await pool.query('SELECT state FROM orders WHERE id=$1',[order.id])).rows[0].state,'invoice_bound');
 }finally{await f.cleanup();}
});
