import assert from 'node:assert/strict';
import test from 'node:test';
import {openSponsoredCase, type LinkAttempt} from './ui/sponsored-link.js';

const failure = (status: number) => Object.assign(new Error('Request failed'), {status});
const unavailable = async () => { throw failure(503); };

test('a temporary failure leaves the link available for retry', async () => {
  const result = await openSponsoredCase('code', unavailable, async () => assert.fail('exchange before session check'), {}, () => {});
  assert.deepEqual(result, {gate: 'unavailable'});
});

test('retry restores a confirmed case without exchanging the code again', async () => {
  let attempt: LinkAttempt | null = null;
  const read = unavailable;
  const remember = (value: LinkAttempt) => { attempt = value; };
  assert.deepEqual(await openSponsoredCase('code', read, async () => ({caseId: 'expected'}), attempt, remember), {gate: 'unavailable'});
  const value = {caseId: 'expected'};
  assert.deepEqual(await openSponsoredCase('code', async () => value, async () => assert.fail('code exchanged twice'), attempt, remember), {gate: 'ready', value});
});

test('retry never opens an unrelated session after an ambiguous exchange', async () => {
  const result = await openSponsoredCase('code', async () => ({caseId: 'other'}), async () => assert.fail('exchange with an existing session'), {}, () => {});
  assert.deepEqual(result, {gate: 'unavailable'});
});

test('an explicitly rejected link shows the ended-link screen', async () => {
  const result = await openSponsoredCase('code', async () => { throw failure(401); }, async () => { throw failure(404); }, null, () => {});
  assert.deepEqual(result, {gate: 'link'});
});
