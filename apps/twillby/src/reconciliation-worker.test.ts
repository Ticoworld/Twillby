import {test} from 'node:test';
import assert from 'node:assert/strict';
import {processReconciliationOrder,processReconciliationRewardPayout} from './reconciliation-worker.js';

function statePool(state:string|null){
  return {query:async()=>({rowCount:state===null?0:1,rows:state===null?[]:[{state}]})} as never;
}

test('terminal orders are ignored without calling Fiber or provider reconciliation',async()=>{
  for(const state of ['delivered','failed']){
    let reconciliations=0;
    assert.equal(await processReconciliationOrder(statePool(state),'order',async()=>{reconciliations++;return {state:'pending'};}),'terminal');
    assert.equal(reconciliations,0);
  }
});

test('orders that have not dispatched are not reconciled',async()=>{
  let reconciliations=0;
  assert.equal(await processReconciliationOrder(statePool('invoice_bound'),'order',async()=>{reconciliations++;return {state:'pending'};}),'not-dispatched');
  assert.equal(reconciliations,0);
});

test('missing orders complete harmlessly',async()=>{
  let reconciliations=0;
  assert.equal(await processReconciliationOrder(statePool(null),'order',async()=>{reconciliations++;return {state:'pending'};}),'terminal');
  assert.equal(reconciliations,0);
});

test('unresolved settlement throws so durable queue retries without redispatch',async()=>{
  let reconciliations=0;
  await assert.rejects(
    processReconciliationOrder(statePool('ambiguous'),'order',async()=>{reconciliations++;return {state:'awaiting_provider'};}),
    /remains unresolved/,
  );
  assert.equal(reconciliations,1);
});

test('settled status completes the status-only work item',async()=>{
  let reconciliations=0;
  assert.equal(await processReconciliationOrder(statePool('dispatching'),'order',async()=>{reconciliations++;return {state:'delivered'};}),'delivered');
  assert.equal(reconciliations,1);
});

test('settled and failed reward attempts are terminal without another status query',async()=>{
  for(const state of ['settled','failed']){
    let reconciliations=0;
    const pool={query:async()=>({rowCount:1,rows:[{state}]})} as never;
    assert.equal(await processReconciliationRewardPayout(pool,'attempt',async()=>{reconciliations++;return {state:'ambiguous'};}),'terminal');
    assert.equal(reconciliations,0);
  }
});

test('prepared reward attempts are never dispatched or reconciled by the status worker',async()=>{
  let reconciliations=0;
  const pool={query:async()=>({rowCount:1,rows:[{state:'prepared'}]})} as never;
  assert.equal(await processReconciliationRewardPayout(pool,'attempt',async()=>{reconciliations++;return {state:'pending'};}),'not-dispatched');
  assert.equal(reconciliations,0);
});

test('ambiguous reward attempts retry only status reconciliation until terminal',async()=>{
  let reconciliations=0;
  const pool={query:async()=>({rowCount:1,rows:[{state:'ambiguous'}]})} as never;
  await assert.rejects(processReconciliationRewardPayout(pool,'attempt',async()=>{reconciliations++;return {state:'ambiguous'};}),/remains unresolved/);
  assert.equal(reconciliations,1);
  assert.equal(await processReconciliationRewardPayout(pool,'attempt',async()=>{reconciliations++;return {state:'settled'};}),'settled');
  assert.equal(reconciliations,2);
});
