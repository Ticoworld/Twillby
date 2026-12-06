import assert from 'node:assert/strict';
import test from 'node:test';
import type {Pool} from 'pg';
import {memberAccountSummary} from './task-engine.js';

test('member account summary separates receiving capacity from reward claims and omits public keys',async()=>{
  const calls:string[]=[];
  const responses=[{rowCount:1,rows:[{
    accounts:[{network:'isolated-devnet',state:'ready',inboundCapacityShannons:'250000000',verifiedAt:'2026-12-06T05:00:00.000Z'}],
    rewards:{settled_lifetime_shannons:'100000000',approved_unpaid_shannons:'25000000',payout_pending_shannons:'5000000',needs_reconciliation_shannons:'0'},
  }]}];
  const pool={query:async(sql:string,values:unknown[])=>{assert.deepEqual(values,['member-1']);calls.push(sql);const result=responses.shift();assert.ok(result);return result;}} as unknown as Pool;

  const summary=await memberAccountSummary(pool,'member-1');

  assert.deepEqual(summary,{
    accounts:[{network:'isolated-devnet',state:'ready',inboundCapacityShannons:'250000000',verifiedAt:'2026-12-06T05:00:00.000Z'}],
    rewards:{settled_lifetime_shannons:'100000000',approved_unpaid_shannons:'25000000',payout_pending_shannons:'5000000',needs_reconciliation_shannons:'0'},
  });
  assert.equal(calls.length,1);
  assert.ok(!calls[0].includes('fiber_public_key'));
  assert.ok(calls[0].includes("FILTER(WHERE state='paid')"));
});
