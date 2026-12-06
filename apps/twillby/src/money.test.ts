import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatShannons, remainingProgramme } from './money.js';

test('shannon formatting preserves exact integer amounts', () => {
  assert.equal(formatShannons('0'), '0.0 CKB');
  assert.equal(formatShannons('99999999'), '0.99999999 CKB');
  assert.equal(formatShannons('100000001'), '1.00000001 CKB');
});

test('uncommitted programme funds subtract sponsored and task reservations', () => {
  assert.equal(remainingProgramme('200', '10', '20', '100'), '70');
  assert.equal(remainingProgramme('30', '10', '20', '1'), '0');
});
