import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isUnresolvedFiberTlc} from './fiber-tlc-state.js';
test('only exact acknowledged removal is excluded; unknown and intermediate TLC states retain holds',()=>{
 for(const direction of ['Inbound','Outbound'])assert.equal(isUnresolvedFiberTlc({status:{[direction]:'RemoveAckConfirmed'}}),false);
 for(const status of [undefined,null,'RemoveAckConfirmed',{},[],{Unknown:'RemoveAckConfirmed'},{Inbound:'Committed'},{Outbound:'RemoveWaitAck'},{Outbound:'RemoveWaitPrevAck'},{Inbound:'LocalRemoved'},{Inbound:'RemoveAckConfirmed',Outbound:'Committed'}])assert.equal(isUnresolvedFiberTlc({status}),true);
});
