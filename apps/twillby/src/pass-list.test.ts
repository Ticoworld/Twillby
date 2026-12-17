import assert from 'node:assert/strict';
import test from 'node:test';
import {passesDisplay} from './ui/passes.js';

test('failed pass loads show an error or mark previously loaded progress as stale', () => {
  assert.equal(passesDisplay(undefined, true), 'error');
  assert.equal(passesDisplay(0, true), 'error');
  assert.equal(passesDisplay(2, true), 'stale');
  assert.equal(passesDisplay(0, false), 'empty');
});
