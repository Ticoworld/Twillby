import assert from 'node:assert/strict';
import test from 'node:test';
import {durationText, sessionRate} from './ui/terms.js';

test('session controls describe time at both standard and custom intervals', () => {
  assert.equal(sessionRate(30), 'per half-minute');
  assert.equal(sessionRate(60), 'per 1 minute');
  assert.equal(durationText(120), '2 minutes');
  assert.equal(durationText(90), '90 seconds');
});
