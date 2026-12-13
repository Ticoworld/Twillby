import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp, formatAmount} from './web.mjs';

const NODE = '02' + 'a'.repeat(64);
const CODE = 'pilot-access-code';
const terms = {requestKey: 'r'.repeat(43), outboundInvoice: 'fibt-outbound', inboundDescription: 'receive-ready:abc', inboundAmount: '150000000', udtTypeScript: null};
const failure = code => Object.assign(Error(code), {code});

async function start(overrides = {}, options = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'rr-'));
  const calls = {verify: 0, handoff: 0};
  let clock = 1_000_000;
  const state = {accepted: false, result: null, ...overrides};
  const verifier = {
    start: async () => terms,
    handoff: async () => { calls.handoff++; return {caseId: 'c', url: 'http://127.0.0.1:9/app/sponsored#handoff=x'}; },
    verify: async () => {
      calls.verify++;
      if (typeof state.result === 'string') throw failure(state.result);
      return state.result;
    },
  };
  const origin = 'http://receive.test';
  const server = createApp({verifier, sponsor: async () => ({accepted: state.accepted}), settings: {outboundAmount: '100000000', invoiceSeconds: 3600}, database: join(directory, 'web.db'), accessCode: CODE, origin, now: () => clock, ...options});
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const request = async (path, form, headers = {}) => {
    const response = await fetch(base + path, {method: form ? 'POST' : 'GET', redirect: 'manual', headers: {cookie, ...(form ? {origin, 'content-type': 'application/x-www-form-urlencoded'} : {}), ...headers}, body: form ? new URLSearchParams(form) : undefined});
    cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return {status: response.status, location: response.headers.get('location'), headers: Object.fromEntries(response.headers), text: await response.text()};
  };
  return {state, calls, request, tick: () => { clock += 5000; }, forget: () => { cookie = ''; }, stop: () => new Promise(resolve => server.close(() => { rmSync(directory, {recursive: true, force: true}); resolve(); }))};
}

test('amounts are shown exactly, without floating point', () => {
  assert.equal(formatAmount('150000000'), '1.5 CKB');
  assert.equal(formatAmount('1'), '0.00000001 CKB');
  assert.match(formatAmount('5', {args: '0x'}), /base units/);
});

test('a wrong access code, a bad key or a cross-site post starts nothing', async () => {
  const app = await start();
  assert.match((await app.request('/start', {code: 'wrong', node: NODE})).text, /access code is not right/);
  assert.match((await app.request('/start', {code: CODE, node: 'abc'})).text, /66 character/);
  assert.equal((await app.request('/start', {code: CODE, node: NODE}, {origin: 'https://evil.example'})).status, 403);
  assert.doesNotMatch((await app.request('/')).text, /fibt-outbound/);
  await app.stop();
});

test('success appears only from a verifier receipt, and diagnostics stay accurate before it', async () => {
  const app = await start();
  assert.equal((await app.request('/start', {code: CODE, node: NODE})).status, 303);
  let page = (await app.request('/')).text;
  assert.match(page, /fibt-outbound/);
  assert.match(page, /1\.5 CKB/);
  assert.doesNotMatch(page, /Verified: your node/);
  assert.ok(!page.includes(terms.requestKey), 'the case credential never reaches the browser');

  app.state.result = 'outbound_payment_pending';
  await app.request('/verify', {invoice: 'fibt-mine'});
  page = (await app.request('/')).text;
  assert.match(page, /Your payment has not arrived/);
  assert.match(page, /outbound_payment_pending/);
  assert.match((await app.request('/verify', {invoice: 'fibt-mine'})).text, /wait a few seconds/);
  assert.equal(app.calls.verify, 1);

  app.tick();
  app.state.result = {observed_at: '2026-12-13T10:00:00Z', evidence: JSON.stringify({outboundHash: '0xout', inboundHash: '0xin', inboundAmount: '150000000', inboundFee: '0'})};
  await app.request('/verify', {invoice: 'fibt-mine'});
  page = (await app.request('/')).text;
  assert.match(page, /Verified: your node can pay and receive/);
  assert.match(page, /0xin/);
  await app.stop();
});

test('help redirects to a fresh private case link', async () => {
  const app = await start();
  await app.request('/start', {code: CODE, node: NODE});
  const help = await app.request('/help', {});
  assert.equal(help.status, 303);
  assert.match(help.location, /#handoff=/);
  assert.equal(app.calls.handoff, 1);
  await app.stop();
});

test('a second check is allowed only after a final failure, within the visitor and pilot limits', async () => {
  const app = await start({}, {maxPerVisitor: 2});
  await app.request('/start', {code: CODE, node: NODE});
  assert.match((await app.request('/start', {code: CODE, node: NODE})).text, /already have a check/);
  app.state.result = 'routing_failure';
  await app.request('/verify', {invoice: 'fibt-mine'});
  assert.match((await app.request('/')).text, /Start a new check/);
  assert.doesNotMatch((await app.request('/')).text, /Verify both payments/);
  assert.equal((await app.request('/start', {code: CODE, node: NODE})).status, 303);
  app.tick();
  await app.request('/verify', {invoice: 'fibt-mine'});
  assert.match((await app.request('/start', {code: CODE, node: NODE})).text, /all the checks available/);
  await app.stop();

  const full = await start({}, {maxCases: 1});
  await full.request('/start', {code: CODE, node: NODE});
  full.forget();
  assert.match((await full.request('/start', {code: CODE, node: NODE})).text, /All pilot places are used/);
  await full.stop();
});

test('the page lets the browser name its origin on form posts', async () => {
  // With "no-referrer" a browser sends "Origin: null" and every form is refused.
  const app = await start();
  const response = await app.request('/');
  assert.equal(response.headers['referrer-policy'], 'same-origin');
  await app.stop();
});
