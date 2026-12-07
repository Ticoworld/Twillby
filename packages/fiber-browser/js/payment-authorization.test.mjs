import {test} from 'node:test';import assert from 'node:assert/strict';import {exactOutgoingAuthorization} from './payment-authorization.mjs';
const now=1000,approved={payment_hash:'0x'+'a'.repeat(64),hash_algorithm:'sha256',invoice_amount_shannons:'1000000',fee_budget_shannons:'1000000',expires_at_ms:2000,max_tlc_expiry_ms:86401000},payment={payment_hash:approved.payment_hash,status:'Inflight',fee:'0x1388'};
test('RC2 exact authorization binds actual first-hop debit rather than maximum fee allowance',()=>{const result=exactOutgoingAuthorization(approved,payment,now);assert.equal(result.amount,1005000);assert.equal(result.hash_algorithm,'sha256');assert.equal(result.payment_hash,approved.payment_hash);});
test('substitution, unknown/negative fees, excess caps, stale quotes and unsafe integers fail closed',()=>{
 for(const changes of [{payment_hash:'0x'+'b'.repeat(64)},{fee:'0xf4241'},{fee:'-1'},{fee:undefined},{status:'Failed'}])assert.throws(()=>exactOutgoingAuthorization(approved,{...payment,...changes},now));
 assert.throws(()=>exactOutgoingAuthorization({...approved,expires_at_ms:now},payment,now));assert.throws(()=>exactOutgoingAuthorization({...approved,invoice_amount_shannons:'9007199254740991'},payment,now));
 assert.throws(()=>exactOutgoingAuthorization({...approved,max_tlc_expiry_ms:now+86400001},payment,now));
});
