// Direct HTTP assertions distinguish a successful authorization from the
// adapter's intentionally ambiguous result on transport/authorization failure.
import pg from 'pg';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
if(!process.argv.includes('--inspect-gateway-audience')||process.env.PGDATABASE!=='twillby_economy_test'||process.env.TWILLBY_TEST_DATABASE!=='1')throw Error('Explicit isolated inspection required');
const root='\\\\wsl.localhost\\Ubuntu\\home\\timot\\twillby-work\\tw-wo004-authority\\secrets\\';
const observer=readFileSync(root+'gateway-observer.biscuit','utf8').trim(),payer=readFileSync(root+'gateway-payer.biscuit','utf8').trim(),pool=new pg.Pool();
try{
 const claim=(await pool.query("SELECT * FROM treasury_dispatch_claims WHERE state='settled' ORDER BY created_at LIMIT 1")).rows[0];assert.ok(claim);
 const before=(await pool.query('SELECT state,count(*)::int AS count FROM treasury_dispatch_claims GROUP BY state ORDER BY state')).rows;
 const results=[];
 const request=async(path,role,body,status,state)=>{
  const response=await fetch('http://127.0.0.1:18887'+path,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+(role==='observer'?observer:payer)},body:JSON.stringify(body)});
  assert.equal(response.status,status);const value=await response.json();if(state)assert.equal(value.state,state);results.push({path,role,httpStatus:response.status,state:value.state??null});
 };
 const payment={invoice:claim.invoice,paymentHash:claim.payment_hash,reference:claim.reference,destination:claim.destination,asset:'CKB',amount:claim.amount,maxFee:claim.max_fee,expiresAt:new Date(claim.authorization_expires_at).toISOString()};
 await request('/payment','payer',payment,200,'ambiguous');
 await request('/recover-dispatch','payer',{reference:claim.reference,paymentHash:claim.payment_hash},200,'settled');
 await request('/recover-dispatch','observer',{reference:claim.reference,paymentHash:claim.payment_hash},403);
 await request('/capacity','payer',{kind:'sponsored_order'},403);
 const after=(await pool.query('SELECT state,count(*)::int AS count FROM treasury_dispatch_claims GROUP BY state ORDER BY state')).rows;assert.deepEqual(after,before);
 const receipt={network:'isolated-devnet',checkedAt:new Date().toISOString(),scope:'Direct gateway HTTP authorization after audience restriction; settled claim is never redispatched; no new payment',results,before,after};
 writeFileSync('../../docs/evidence/receipts/payout-safety-gateway-audience-r1.json',JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(receipt));
}finally{await pool.end();}
