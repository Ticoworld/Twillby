import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash, randomBytes} from 'node:crypto';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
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
    start: async (_customer, pending) => { calls.pending = pending; return terms; },
    handoff: async (key, extra) => { calls.handoff++; calls.requestKey = key; calls.shared = extra?.details; return {caseId: 'c', url: 'http://127.0.0.1:9/app/sponsored#handoff=x'}; },
    verify: async () => {
      calls.verify++;
      if (typeof state.result === 'string') throw failure(state.result);
      return state.result;
    },
  };
  if (state.earlyHelp) verifier.prepare = () => terms.requestKey;
  if (state.observe) verifier.observe = async () => { if (state.observe === 'broken') throw failure('fiber_unavailable'); const [outbound, inbound = 'NotStarted'] = state.observe;
    return {outbound: {hash: '0xout', status: outbound}, inbound: {hash: inbound === 'NotStarted' ? null : '0xin', status: inbound}, milestoneRecorded: false, caseRequired: state.caseRequired}; };
  if (state.acceptsDetails) verifier.acceptsDetails = true;
  const origin = 'http://receive.test';
  const invitationFile = join(directory, 'invitations.json');
  const invite = randomBytes(32).toString('base64url');
  writeFileSync(invitationFile, JSON.stringify({[createHash('sha256').update(invite).digest('hex')]: clock + 60000}));
  const server = createApp({verifier, sponsor: async () => ({accepted: state.accepted}), settings: {outboundAmount: '100000000', inboundAmount: terms.inboundAmount, invoiceSeconds: 3600}, database: join(directory, 'web.db'), accessCode: CODE, invitationFile, origin, now: () => clock, ...options});
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  let cookie = '';
  const request = async (path, form, headers = {}) => {
    const response = await fetch(base + path, {method: form ? 'POST' : 'GET', redirect: 'manual', headers: {cookie, ...(form ? {origin, 'content-type': 'application/x-www-form-urlencoded'} : {}), ...headers}, body: form ? new URLSearchParams(form) : undefined});
    cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return {status: response.status, location: response.headers.get('location'), headers: Object.fromEntries(response.headers), text: await response.text()};
  };
  return {state, calls, invite, request, tick: () => { clock += 5000; }, forget: () => { cookie = ''; }, stop: () => new Promise(resolve => server.close(() => { rmSync(directory, {recursive: true, force: true}); resolve(); }))};
}

test('amounts are shown exactly, without floating point', () => {
  assert.equal(formatAmount('150000000'), '1.5 CKB');
  assert.equal(formatAmount('1'), '0.00000001 CKB');
  assert.match(formatAmount('5', {args: '0x'}), /base units/);
});

test('the page promises more back only when more really comes back', async () => {
  for (const [outboundAmount, words] of [[terms.inboundAmount, 'get the same amount back'], ['100000000', 'get more back'], ['200000000', 'receive a little back']]) {
    const app = await start({}, {settings: {outboundAmount, inboundAmount: terms.inboundAmount, invoiceSeconds: 3600}});
    const page = (await app.request('/')).text;
    assert.ok(page.includes(words), words);
    await app.stop();
  }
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
  assert.doesNotMatch(page, /Verified:/);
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
  assert.match(page, /Verified: your node received our payment/);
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

test('the receiving invoice is asked for only after the verifier reports our payment as received', async () => {
  const app = await start({observe: ['Open'], caseRequired: false});
  await app.request('/start', {code: CODE, node: NODE});
  let page = (await app.request('/')).text;
  assert.match(page, /has not seen your payment yet/);
  assert.doesNotMatch(page, /name="invoice"/);
  assert.doesNotMatch(page, /Open your case/, 'no case step when the verifier does not need one');

  app.state.observe = 'broken';
  page = (await app.request('/')).text;
  assert.match(page, /cannot read the payment status/);
  assert.doesNotMatch(page, /name="invoice"/);

  app.state.observe = ['Paid'];
  page = (await app.request('/')).text;
  assert.match(page, /verifier received your payment/);
  assert.match(page, /name="invoice"/);

  app.state.observe = ['Paid', 'Inflight'];
  page = (await app.request('/')).text;
  assert.match(page, /on its way/);
  assert.match(page, /Check again/);
  assert.doesNotMatch(page, /name="invoice"/, 'a second invoice is never requested once one is being paid');
  assert.doesNotMatch(page, /Verified:/);

  app.state.observe = ['Paid', 'Unknown'];
  page = (await app.request('/')).text;
  assert.match(page, /will not be sent again/);
  assert.doesNotMatch(page, /name="invoice"/);
  await app.stop();
});

test('an expired or failed check shown by the verifier can be restarted', async () => {
  for (const observe of [['Expired'], ['Paid', 'Failed']]) {
    const app = await start({observe});
    await app.request('/start', {code: CODE, node: NODE});
    assert.match((await app.request('/')).text, /Start a new check/);
    assert.equal((await app.request('/start', {code: CODE, node: NODE})).status, 303);
    await app.stop();
  }
});

test('the diagnostic summary reaches the expert only with consent, and only at first opening', async () => {
  const refused = await start({acceptsDetails: true});
  await refused.request('/start', {code: CODE, node: NODE});
  assert.match((await refused.request('/')).text, /Share this summary with my expert/);
  await refused.request('/help', {});
  assert.equal(refused.calls.shared, undefined);
  assert.doesNotMatch((await refused.request('/')).text, /name="share"/);
  await refused.request('/help', {share: 'yes'});
  assert.equal(refused.calls.shared, undefined);
  await refused.stop();

  const app = await start({acceptsDetails: true});
  await app.request('/start', {code: CODE, node: NODE});
  await app.request('/help', {share: 'yes'});
  assert.match(app.calls.shared, /Receive-ready diagnostic/);
  assert.ok(app.calls.shared.includes(NODE));
  assert.ok(app.calls.shared.length < 600);
  assert.ok(!app.calls.shared.includes(terms.requestKey) && !app.calls.shared.includes('fibt'));
  await app.stop();
});

test('a browser node directory is served with isolation headers and nothing outside it', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'rr-node-'));
  writeFileSync(join(directory, 'receive-ready-node.js'), 'export {};');
  writeFileSync(join(directory, 'secret.txt'), 'no');
  const app = await start({}, {browserNodeDir: directory});
  const page = await app.request('/');
  assert.equal(page.headers['cross-origin-embedder-policy'], 'require-corp');
  assert.match(page.headers['content-security-policy'], /wasm-unsafe-eval/);
  assert.match(page.text, /src="\/node\/receive-ready-node\.js"/);
  assert.match(page.text, /receive-ready:updated/);
  assert.equal((await app.request('/node/receive-ready-node.js')).headers['content-type'], 'text/javascript');
  assert.match(page.text, /id="node-loading"/, 'a visitor is told the node is still loading');
  const served = await app.request('/node/receive-ready-node.js');
  assert.match(served.headers['cache-control'], /no-cache/);
  assert.doesNotMatch(served.headers['cache-control'], /no-store/);
  assert.equal(served.text, 'export {};');
  assert.equal((await app.request('/node/receive-ready-node.js', undefined, {'if-none-match': served.headers.etag})).status, 304);
  assert.equal((await app.request('/node/secret.txt')).status, 404);
  assert.equal((await app.request('/node/..%2fweb.mjs')).status, 404);
  await app.stop();
  rmSync(directory, {recursive: true, force: true});

  const plain = await start();
  const bare = await plain.request('/');
  assert.equal(bare.headers['cross-origin-embedder-policy'], undefined);
  assert.doesNotMatch(bare.text, /keepNode/);
  await plain.stop();
});

test('an invitation admits the browser once, so no code is typed with the node key', async () => {
  const app = await start();
  assert.equal((await app.request('/admit', {code: 'wrong'})).status, 400);
  assert.equal((await app.request('/admit', {code: CODE})).status, 303);
  assert.doesNotMatch((await app.request('/')).text, /name="code"/);
  assert.equal((await app.request('/start', {node: NODE})).status, 303);
  app.forget();
  assert.match((await app.request('/start', {node: NODE})).text, /access code is not right/);
  await app.stop();
});

test('a single-use invitation opens a sponsored case before payment setup and carries it into the check', async () => {
  const app = await start({earlyHelp: true, acceptsDetails: true}, {maxPerVisitor: 1, maxCases: 1});
  try {
    assert.equal((await app.request('/help', {})).status, 403);
    assert.equal((await app.request('/admit', {invite: CODE})).status, 400);
    assert.equal((await app.request('/admit', {invite: app.invite})).status, 303);
    assert.equal((await app.request('/help', {share: 'yes'})).status, 303);
    assert.equal(app.calls.requestKey, terms.requestKey);
    assert.match(app.calls.shared, /No check run yet/);
    assert.equal((await app.request('/verify', {})).status, 400);
    assert.equal((await app.request('/start', {node: NODE})).status, 303);
    assert.equal(app.calls.pending, terms.requestKey);
    app.forget();
    assert.equal((await app.request('/admit', {invite: app.invite})).status, 400);
  } finally {
    await app.stop();
  }
});
