// Drives the guided Receive-ready journey in a real Chromium against the real web and verifier code.
// SIMULATED: the Fiber network, the browser node, the faucet balance and Twillby. No payment happens.
import assert from 'node:assert/strict';
import {createHash, randomBytes} from 'node:crypto';
import {copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {openVerifier} from '../../../examples/receive-ready/verifier.mjs';
import {createApp} from '../../../examples/receive-ready/web.mjs';

const PUDGE = '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606';
const VERIFIER = '02' + '1'.repeat(64), CUSTOMER = '03' + '2'.repeat(64), CODE = 'pilot-access-code';
const port = Number(process.env.PORT ?? 19077), base = 'http://127.0.0.1:' + port;
const shots = process.env.RR_SHOTS;
const directory = mkdtempSync(join(tmpdir(), 'rr-guided-'));
const nodeDir = join(directory, 'browser');
const invite = randomBytes(32).toString('base64url');
const invitationFile = join(directory, 'invitations.json');
writeFileSync(invitationFile, JSON.stringify({[createHash('sha256').update(invite).digest('hex')]: Date.now() + 60000}));
mkdirSync(nodeDir);
copyFileSync(fileURLToPath(new URL('../../../examples/receive-ready/browser-node/receive-ready-node.js', import.meta.url)), join(nodeDir, 'receive-ready-node.js'));
writeFileSync(join(nodeDir, 'config.mjs'), `export default ${JSON.stringify({ckbRpc: '/sim/ckb', verifierPubkey: VERIFIER, verifierPeer: 'sim', maxFee: '0', invoiceSeconds: 1800})};`);
writeFileSync(join(nodeDir, 'fiber.js'), `
const call = (method, body) => fetch('/sim/' + method, {method: 'POST', body: JSON.stringify(body ?? {})}).then(r => r.json());
export const randomSecretKey = () => crypto.getRandomValues(new Uint8Array(32));
export class Fiber {
  getDefaultConfig() { return ''; }
  async start() {}
  async stop() {}
  async nodeInfo() { return {chain_hash: '${PUDGE}', pubkey: '${CUSTOMER}', default_funding_lock_script: {code_hash: '0x${'9'.repeat(64)}', hash_type: 'type', args: '0x${'1'.repeat(40)}'}}; }
  async listPeers() { return {peers: [{pubkey: '${VERIFIER}'}]}; }
  async connectPeer() {}
  async listChannels() { return call('channels'); }
  async openChannel(p) { return call('open', p); }
  async parseInvoice(p) { return call('parse', p); }
  async sendPayment(p) { return call('pay', p); }
  async getPayment(p) { return call('payment', p); }
  async newInvoice(p) { return call('invoice', p); }
}
`);

const sim = {pendingHash: null, paymentReads: 0, funded: false, channel: null, polls: 0, invoices: new Map(), paid: new Set(), sends: {customer: 0, verifier: 0}, count: 0};
function issue(payee, amount, description) {
  const hash = '0x' + createHash('sha256').update(String(++sim.count)).digest('hex');
  const address = 'fibt-' + sim.count;
  sim.invoices.set(address, {amount, currency: 'Fibt', signature: 'sim', data: {timestamp: Date.now(), payment_hash: hash, attrs: [{description}, {payee_public_key: payee}, {expiry_time: '0x708'}]}});
  return {invoice_address: address, hash};
}
const rpc = async (method, [p] = []) => {
  if (method === 'node_info') return {pubkey: VERIFIER, chain_hash: PUDGE};
  if (method === 'new_invoice') return issue(VERIFIER, p.amount, p.description);
  if (method === 'parse_invoice') return {invoice: sim.invoices.get(p.invoice)};
  if (method === 'get_invoice') return {status: sim.paid.has(p.payment_hash) ? 'Paid' : 'Open'};
  if (method === 'list_channels') return {channels: [{state: {state_name: 'ChannelReady'}}]};
  if (method === 'send_payment') { sim.sends.verifier++; sim.paid.add(sim.invoices.get(p.invoice).data.payment_hash); return {}; }
  if (method === 'get_payment') {
    if (!sim.paid.has(p.payment_hash)) throw Object.assign(Error(), {code: 'payment_not_found'});
    return {payment_hash: p.payment_hash, status: 'Success', fee: '0x0'};
  }
  throw Error(method);
};
let accepted = false;
const sponsor = async (path, body) => {
  if (path === 'handoff/status') {
    if (!accepted) throw Object.assign(Error(), {code: 'twillby_rejected_404'});
    return {accepted: true, case_id: 'case-1'};
  }
  if (path === 'session') { accepted = true; return {caseId: 'case-1', url: base + '/#case'}; }
  return {case_id: body.caseId, event_id: body.eventId, evidence: body.evidence, observed_at: new Date().toISOString()};
};
const browserNode = {
  channels: () => {
    if (sim.channel === 'opening' && ++sim.polls >= 2) sim.channel = 'ChannelReady';
    return {channels: sim.channel ? [{pubkey: VERIFIER, state: {state_name: sim.channel}, local_balance: '0xba43b7400', remote_balance: '0x2540be400'}] : []};
  },
  open: () => { sim.channel = 'opening'; return {}; },
  parse: p => ({invoice: sim.invoices.get(p.invoice)}),
  pay: p => { sim.sends.customer++; sim.pendingHash = sim.invoices.get(p.invoice).data.payment_hash; return {status: 'Created'}; },
  payment: ({payment_hash}) => {
    assert.equal(payment_hash, sim.pendingHash);
    sim.paymentReads++;
    return {status: sim.paid.has(payment_hash) ? 'Success' : 'Inflight'};
  },
  invoice: p => issue(CUSTOMER, p.amount, p.description),
  ckb: () => ({result: {capacity: sim.funded ? '0x1176592e00' : '0x0'}}),
};

const settings = {twillbyOrigin: base, issue: 'Receive-ready', outboundAmount: '100000000', inboundAmount: '150000000', maxFee: '0', invoiceSeconds: 1800, acceptAfterSettlement: true};
const verifier = await openVerifier({rpc, sponsor, settings, database: join(directory, 'cases.sqlite')});
const web = createApp({verifier, sponsor, settings, database: join(directory, 'web.sqlite'), accessCode: CODE, invitationFile, origin: base, programme: 'Example Sponsor', browserNodeDir: nodeDir, browserNodeConnect: 'ws:'});
const handler = web.listeners('request')[0];
const server = createServer(async (request, response) => {
  if (!request.url.startsWith('/sim/')) return handler(request, response);
  let raw = '';
  for await (const chunk of request) raw += chunk;
  response.writeHead(200, {'content-type': 'application/json'});
  response.end(JSON.stringify(browserNode[request.url.slice(5)](raw ? JSON.parse(raw) : {})));
});
await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));

const browser = await chromium.launch(process.env.TWILLBY_CHROMIUM_EXECUTABLE ? {executablePath: process.env.TWILLBY_CHROMIUM_EXECUTABLE} : {channel: 'chrome'});
const errors = [];
try {
  const context = await browser.newContext({viewport: {width: 375, height: 812}, colorScheme: 'dark'});
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !/favicon|404/.test(message.text())) errors.push(message.text()); });
  // Each state is captured as a phone and a laptop see it.
  const shot = async name => {
    if (!shots) return;
    await page.screenshot({path: join(shots, name + '.png'), fullPage: true});
    await page.setViewportSize({width: 1440, height: 810});
    await page.screenshot({path: join(shots, name + '-desktop.png')});
    await page.setViewportSize({width: 375, height: 812});
  };
  const press = name => page.getByRole('button', {name, exact: true}).click();
  const visible = text => page.getByText(text).first().waitFor({timeout: 40_000});

  await page.goto(base);
  await visible('You need an invitation');
  await shot('receive-ready-1-without-invitation');

  await page.goto('about:blank');
  await page.goto(base + '/#invite=' + invite);
  await page.waitForURL(base + '/');
  await page.getByRole('button', {name: 'Create test wallet'}).waitFor();
  assert.equal(await page.getByText('You need an invitation').count(), 0);
  assert.equal(await page.getByLabel("Your node's public key").isVisible(), false, 'the key form is folded away');
  await shot('receive-ready-2-invited');

  await press('Create test wallet');
  await visible('Add free test money');
  assert.equal(await page.getByRole('button', {name: 'Open channel'}).isDisabled(), true);
  await shot('receive-ready-3-add-funds');

  // Help is available while funding is the problem, in a new tab so the wallet keeps running.
  const [helpTab] = await Promise.all([context.waitForEvent('page'), press('Stuck? Get free expert help')]);
  await helpTab.waitForURL(/#case/);
  await helpTab.close();
  assert.equal(sim.count, 0, 'asking for help creates no invoice');

  sim.funded = true;
  await visible(' arrived.');
  await press('Open channel');
  await visible('Send and get paid');
  assert.equal(sim.count, 0, 'no invoice exists before the node can pay');
  await shot('receive-ready-4-ready-to-run');

  // A reload stops the node; it must come back by itself with the channel intact.
  await page.reload();
  await visible('Send and get paid');

  const sendResponse = page.waitForResponse(response => response.url() === base + '/sim/pay');
  await press('Run the check');
  await sendResponse;
  const originalHash = sim.pendingHash;
  assert.ok(originalHash);
  assert.equal(sim.paid.has(originalHash), false);

  // Reload while the original send is pending and prove the browser reads its status.
  await page.reload();
  await visible('Send and get paid');
  const statusResponse = page.waitForResponse(response => response.url() === base + '/sim/payment');
  await press('Continue my check');
  assert.equal((await (await statusResponse).json()).status, 'Inflight');
  assert.equal(sim.paymentReads, 1);
  assert.deepEqual(sim.sends, {customer: 1, verifier: 0});
  sim.paid.add(originalHash);

  await visible('Verified: your node received our payment');
  assert.deepEqual(sim.sends, {customer: 1, verifier: 1});
  await shot('receive-ready-5-verified');

  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no sideways scroll on a phone');
  assert.deepEqual(errors, []);
  console.log('Guided journey passed (simulated network): invite, node, funds, channel, pending reconnect to verified; sends', sim.sends);
} catch (error) {
  if (errors.length) console.log('Page errors:', errors);
  throw error;
} finally {
  await browser.close();
  server.close();
  verifier.close();
  web.emit('close');
  rmSync(directory, {recursive: true, force: true});
}
