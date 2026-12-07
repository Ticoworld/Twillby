import {test} from 'node:test';import assert from 'node:assert/strict';import {signerActor} from './signer-actor.mjs';
test('async signer borrows and close are serialized; identity and transport reads do not reenter Rust',async()=>{
 let busy=false,closed=false,registered=false;const calls=[];
 const work=async name=>{assert.equal(busy,false);assert.equal(closed,false);busy=true;calls.push(name);await new Promise(r=>setTimeout(r,5));busy=false;};
 const raw={tenantId:'tenant',identityPublicKey:'public',tenantTokenForTransport(){assert.equal(busy,false);if(!registered)throw Error('not registered');return 'private-test-token';},async finishRegistration(){await work('register');registered=true;},async processChannelSigningStatus(){await work('prepare');},async confirmSigningRequest(){await work('confirm');},close(){assert.equal(busy,false);closed=true;calls.push('close');}};
 const actor=signerActor(raw);await actor.finishRegistration();const first=actor.processChannelSigningStatus(),second=actor.confirmSigningRequest();assert.equal(actor.tenantId,'tenant');assert.equal(actor.tenantTokenForTransport(),'private-test-token');const close=actor.close();await assert.rejects(actor.confirmSigningRequest(),/closing/);await Promise.all([first,second,close]);assert.deepEqual(calls,['register','prepare','confirm','close']);assert.equal(closed,true);
});
test('failed signer operation does not poison later status reconciliation',async()=>{
 const actor=signerActor({tenantId:'tenant',identityPublicKey:'public',tenantTokenForTransport(){throw Error('unregistered');},async processChannelSigningStatus(){throw Error('unsafe request');},async openingRecoveryState(){return 'public recovery facts';},close(){}});await assert.rejects(actor.processChannelSigningStatus(),/unsafe/);assert.equal(await actor.openingRecoveryState(),'public recovery facts');await actor.close();
});
