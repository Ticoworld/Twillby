import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatShannons, remainingProgramme,ckbToShannons } from './money.js';

test('shannon formatting preserves exact integer amounts', () => {
  assert.equal(formatShannons('0'), '0.0 CKB');
  assert.equal(formatShannons('99999999'), '0.99999999 CKB');
  assert.equal(formatShannons('100000001'), '1.00000001 CKB');
});

test('CKB entry preserves eight decimal places and refuses rounding, exponent and overflow',()=>{
 assert.equal(ckbToShannons('0.00000001'),'1');
 assert.equal(ckbToShannons('21.12345678'),'2112345678');
 assert.equal(ckbToShannons('92233720368.54775807'),'9223372036854775807');
 for(const input of ['0','-1','01','1e2','0.000000001','1.','NaN','92233720368.54775808'])assert.throws(()=>ckbToShannons(input));
});

test('uncommitted programme funds subtract sponsored and task reservations', () => {
  assert.equal(remainingProgramme('200', '10', '20', '100'), '70');
  assert.equal(remainingProgramme('30', '10', '20', '1'), '0');
});
