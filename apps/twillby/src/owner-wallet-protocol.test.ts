import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {OwnerReceiptSigner,verifyOwnerMessage,ownerTerms} from './owner-wallet-protocol.js';
test('owner signatures bind exact purpose, key and payload; capabilities separate observation from payment',()=>{
 const a=new OwnerReceiptSigner(randomBytes(32)),b=new OwnerReceiptSigner(randomBytes(32)),id=randomUUID(),message=a.message('grant',{id,cap:'315'});
 assert.deepEqual(verifyOwnerMessage(a.publicKey,message,'grant'),{id,cap:'315'});
 assert.throws(()=>verifyOwnerMessage(b.publicKey,message,'grant'));assert.throws(()=>verifyOwnerMessage(a.publicKey,message,'receipt'));
 assert.throws(()=>verifyOwnerMessage(a.publicKey,{...message,payload:Buffer.from('tampered').toString('base64url')},'grant'));
 assert.notEqual(a.token(id,'dispatch'),a.token(id,'observe'));assert.equal(a.token(id,'dispatch'),a.token(id,'dispatch'));assert.notEqual(a.token(randomUUID(),'dispatch'),a.token(id,'dispatch'));
});
test('owner authorization cap includes fees and validates service/network-independent integer terms',()=>{
 const terms={id:randomUUID(),origin:'http://127.0.0.1:18884',memberId:randomUUID(),providerKey:'02'+'12'.repeat(32),kind:'session',rate:'100',maxFee:'5',cap:'315',maxUnits:3,unitSeconds:5,expiresAt:new Date(Date.now()+60000).toISOString()};
 assert.equal(ownerTerms(terms).cap,'315');for(const patch of [{cap:'104'},{rate:'0'},{rate:'1.2'},{maxUnits:241},{kind:'review',maxUnits:2},{expiresAt:'invalid'},{origin:'https://example.invalid/path'}])assert.throws(()=>ownerTerms({...terms,...patch}));
});
