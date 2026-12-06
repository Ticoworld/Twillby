import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {PreimageVault} from './preimage-vault.js';
import {reviewDeadline} from './review-policy.js';
test('provider vault authenticates unit/hash binding, ciphertext and key',()=>{
 const vault=new PreimageVault(randomBytes(32)),preimage=randomBytes(32),sealed=vault.seal(preimage,'unit:hash');
 assert.deepEqual(vault.open(sealed,'unit:hash'),preimage);
 assert.throws(()=>vault.open(sealed,'different-unit:hash'));
 assert.throws(()=>new PreimageVault(randomBytes(32)).open(sealed,'unit:hash'));
 const corrupt=Buffer.from(sealed,'base64');corrupt[30]^=1;assert.throws(()=>vault.open(corrupt.toString('base64'),'unit:hash'));
 assert.notEqual(vault.seal(preimage,'unit:hash'),sealed,'independent nonces avoid ciphertext reuse');
});
test('review deadline leaves safety margin and rejects insufficient remaining lifetime',()=>{
 const now=Date.now();assert.equal(reviewDeadline(now,now+600000,90).getTime(),now+90000);
 assert.equal(reviewDeadline(now,now+80000,90).getTime(),now+20000);
 assert.throws(()=>reviewDeadline(now,now+70000,90));assert.throws(()=>reviewDeadline(now,now+600000,86400));
});
