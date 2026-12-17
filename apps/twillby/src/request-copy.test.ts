import assert from 'node:assert/strict';
import test from 'node:test';
import {explain} from './ui/explain.js';

test('request errors use known wording and never echo unknown details', () => {
  assert.equal(explain('Programme allocation exceeded'), 'This is more than the campaign budget has left.');
  assert.equal(explain('internal failure: table detail', 'Try loading the page again.'), 'Try loading the page again.');
  assert.equal(explain('toString'), 'We couldn’t complete that. Try again.');
});
