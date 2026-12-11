import {test} from 'node:test';
import assert from 'node:assert/strict';
import {settlementAmountInput} from './settlement-assets.js';

test('canonical and legacy commerce inputs share one signed bigint limit',()=>{
 assert.equal(settlementAmountInput('9223372036854775807',undefined),'9223372036854775807');
 assert.equal(settlementAmountInput(undefined,'100'),'100');
 assert.equal(settlementAmountInput('100','100'),'100');
 assert.throws(()=>settlementAmountInput('100','101'),/Conflicting settlement amounts/);
 for(const invalid of ['9223372036854775808','0','00','1.00',1,null]){
  assert.throws(()=>settlementAmountInput(invalid,undefined));
 }
});

