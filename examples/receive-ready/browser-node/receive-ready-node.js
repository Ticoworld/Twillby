// Runs inside Fiber's Browser Node runtime (https://www.fiber.world/labs/browser-node), which provides ./fiber.js. Supply your own ./config.mjs.
import {Fiber, randomSecretKey} from './fiber.js';

import config from './config.mjs';
const genesis = '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606';
const hex = value => '0x' + BigInt(value).toString(16);
const bytes = value => Uint8Array.from(value.match(/../g), part => parseInt(part, 16));
const encoded = value => Array.from(value, byte => byte.toString(16).padStart(2, '0')).join('');
const panel = document.createElement('section');
const heading = document.createElement('h2');
heading.textContent = 'Create your test wallet';
const status = document.createElement('p');
status.setAttribute('role', 'status');
status.textContent = 'It lives in this browser. Nothing to install.';
const storageNotice = document.createElement('p');
storageNotice.className = 'small';
storageNotice.textContent = 'Test money only. Its keys are stored unencrypted here: clearing site data loses the wallet and its money.';
panel.append(heading, status, storageNotice);
panel.className = 'card';
document.querySelector('#node-mount').append(panel);

const namespace = 'receive-ready-fiber-pudge';
let fiber;
let node;
let lastInvoice;
let lastDescription;
let lastOutbound;
let watching;
// The page replaces its content in place once this node is running, so look elements up when they are used.
const find = selector => document.querySelector(selector);
const make = (tag, text, parent) => {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  parent?.append(element);
  return element;
};
const ckb = shannons => {
  const n = BigInt(shannons), part = String(n % 100000000n).padStart(8, '0').replace(/0+$/, '');
  return String(n / 100000000n) + (part ? '.' + part : '') + ' CKB';
};
const channelAmount = config.fundingShannons ?? '50000000000';
// One step at a time: the card's title and the list beside it move together.
function step(number, title) {
  document.documentElement.dataset.step = String(number);
  const reached = find('input[name=step]');
  if (reached) reached.value = String(number);
  heading.textContent = title;
  storageNotice.hidden = number > 2;
}
const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

function fundingAddress(lock) {
  const data = '00' + lock.code_hash.slice(2) + ({data: '00', type: '01', data1: '02', data2: '04'}[lock.hash_type]) + lock.args.slice(2);
  const words = Array.from(bytes(data), byte => byte.toString(2).padStart(8, '0')).join('').match(/.{1,5}/g)
    .map(word => parseInt(word.padEnd(5, '0'), 2));
  const prefix = 'ckt';
  const hrp = Array.from(prefix, letter => letter.charCodeAt(0));
  const generators = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let checksum = 1;
  for (const word of [...hrp.map(code => code >> 5), 0, ...hrp.map(code => code & 31), ...words, 0, 0, 0, 0, 0, 0]) {
    const top = checksum >> 25;
    checksum = ((checksum & 0x1ffffff) << 5) ^ word;
    generators.forEach((generator, index) => { if ((top >> index) & 1) checksum ^= generator; });
  }
  checksum ^= 0x2bc830a3;
  const alphabet = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
  return prefix + '1' + [...words, ...Array.from({length: 6}, (_, index) => (checksum >> (5 * (5 - index))) & 31)]
    .map(word => alphabet[word]).join('');
}

let busy = false;
function button(label, work, parent = panel, output = status) {
  const control = make('button', label, parent);
  control.type = 'button';
  control.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    control.disabled = true;
    control.setAttribute('aria-busy', 'true');
    try { await work(); }
    catch (error) { output.textContent = String(error.message ?? error).slice(0, 260); }
    finally { busy = false; control.disabled = false; control.removeAttribute('aria-busy'); }
  });
  return control;
}

const start = button('Create test wallet', async () => {
  status.textContent = 'Starting. This can take a minute.';
  if (!crossOriginIsolated || !navigator.locks) throw Error('Open this page over HTTPS in a current desktop or mobile browser.');
  if (!fiber) {
    let ready;
    let failed;
    const started = new Promise((resolve, reject) => { ready = resolve; failed = reject; });
    void navigator.locks.request(namespace, {ifAvailable: true}, async lock => {
      if (!lock) return failed(Error('Your node is already running in another tab. Use that tab, or close it and try again.'));
      const key = suffix => {
        const name = namespace + ':' + suffix;
        const saved = localStorage.getItem(name);
        if (saved) return bytes(saved);
        const created = randomSecretKey();
        localStorage.setItem(name, encoded(created));
        return created;
      };
      const candidate = new Fiber();
      try {
        await candidate.start(candidate.getDefaultConfig('testnet', config.ckbRpc), key('node'), key('funding'), undefined, 'error', namespace);
        const info = await candidate.nodeInfo();
        if (info.chain_hash !== genesis) throw Error('Pudge node required.');
        fiber = candidate;
        node = info;
        ready();
        await new Promise(resolve => window.addEventListener('pagehide', resolve, {once: true}));
      } catch (error) { failed(error); }
      finally { await candidate.stop().catch(() => {}); }
    }).catch(failed);
    await started;
  }
  // Keep this page loaded from now on: leaving it stops the node.
  document.documentElement.dataset.keepNode = 'yes';
  address.textContent = fundingAddress(node.default_funding_lock_script);
  status.textContent = 'Connecting.';
  const direct = (await fiber.listPeers()).peers.some(peer => peer.pubkey === config.verifierPubkey);
  if (!direct) await fiber.connectPeer({address: config.verifierPeer});
  for (let attempt = 0; attempt < 15; attempt++) {
    if ((await fiber.listPeers()).peers.some(peer => peer.pubkey === config.verifierPubkey)) {
      start.hidden = true;
      running.hidden = false;
      status.hidden = true;
      await showChannel();
      return;
    }
    await pause(500);
  }
  throw Error('The verifier has not answered yet. Press the button to try again.');
});
start.className = 'main';

const requireNode = () => {
  if (!fiber || !node) throw Error('Set up your test node first.');
};
const channels = async () => (await fiber.listChannels({})).channels.filter(channel => channel.pubkey === config.verifierPubkey);

// Everything below appears once the node is running.
const running = make('div', '', panel);
running.hidden = true;
const channelLine = make('p', '', running);
channelLine.setAttribute('role', 'status');

const funding = make('div', '', running);
make('p', 'Copy your wallet address and open the free Pudge faucet. Paste the address into Send CKB to, choose an amount above ' + ckb(channelAmount) + ', then select Claim.', funding);
const address = make('pre', '', funding);
address.className = 'address';
address.tabIndex = 0;
const copy = button('Copy address', async () => {
  await navigator.clipboard.writeText(address.textContent);
  copy.textContent = 'Copied';
}, funding);
const faucet = make('a', 'Open the free faucet', make('p', '', funding));
faucet.href = 'https://faucet.nervos.org/';
faucet.target = '_blank';
faucet.rel = 'noopener noreferrer';
const balance = make('p', 'After claiming, come back to this tab. Your balance updates automatically and Open channel becomes available when you have enough.', funding);
balance.setAttribute('role', 'status');
const open = button('Open channel', async () => {
  requireNode();
  if ((await channels()).length) throw Error('A channel to the verifier already exists.');
  await fiber.openChannel({pubkey: config.verifierPubkey, funding_amount: hex(channelAmount), public: false});
  funding.hidden = true;
  step(3, 'Opening your channel');
  channelLine.textContent = 'Keep this tab open while the channel confirms. This can take a few minutes.';
  watch();
}, funding, balance);
open.className = 'main';
open.disabled = true;
make('p', 'This locks ' + ckb(channelAmount) + ' of test money in the channel.', funding).className = 'small';

async function checkFunds() {
  const lock = node.default_funding_lock_script;
  const response = await fetch(config.ckbRpc, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({id: 1, jsonrpc: '2.0', method: 'get_cells_capacity',
    params: [{script: {code_hash: lock.code_hash, hash_type: lock.hash_type, args: lock.args}, script_type: 'lock'}]})});
  const result = (await response.json()).result;
  if (!response.ok || result === undefined) throw Error('The funds could not be read.');
  const capacity = BigInt(result?.capacity ?? 0);
  const enough = capacity > BigInt(channelAmount);
  if (!busy) open.disabled = !enough;
  balance.textContent = enough ? ckb(capacity) + ' arrived. Select Open channel to continue.'
    : capacity ? ckb(capacity) + ' arrived. You need more.' : 'After claiming, come back to this tab. Your balance updates automatically and Open channel becomes available when you have enough.';
}

// The one action that matters once the channel is ready.
const runner = make('div', '', running);
runner.hidden = true;
const runNote = make('p', '', runner);
const runStatus = make('p', '', runner);
runStatus.setAttribute('role', 'status');
const run = button('Run the check', runCheck, runner, runStatus);
run.className = 'main';
const stuck = make('p', '', panel);
stuck.hidden = true;
const stuckLink = make('a', '', stuck);
stuckLink.href = '#help';
stuckLink.addEventListener('click', event => {
  event.preventDefault();
  find('[data-help]')?.scrollIntoView({behavior: 'smooth'});
});

async function showChannel() {
  const [channel] = await channels();
  const ready = channel?.state.state_name === 'ChannelReady';
  funding.hidden = Boolean(channel);
  runner.hidden = !ready;
  if (ready) step(4, 'Send and get paid');
  else if (channel) step(3, 'Opening your channel');
  else step(2, 'Add free test money');
  channelLine.textContent = !channel ? ''
    : ready ? 'Channel ready.'
      : 'Keep this tab open while the channel confirms. This can take a few minutes.';
  if (!ready) watch();
  if (!channel) void checkFunds().catch(() => {});
  return ready;
}
// Funds and channel both confirm on chain: look again without being asked.
function watch() {
  watching ??= setInterval(async () => {
    try {
      if (await showChannel()) { clearInterval(watching); watching = undefined; }
      else if (!funding.hidden) await checkFunds();
    } catch { /* the next tick tries again */ }
  }, 10_000);
}

const state = () => find('[data-check]')?.dataset ?? {};
const send = form => window.receiveReady.update(form.getAttribute('action'), {method: 'POST', body: new URLSearchParams(new FormData(form))});
const reload = () => window.receiveReady.update('/');
const pageSays = () => (find('#app [data-notice]') ?? find('#app .problem h2'))?.textContent.trim();

/** Sends the invoice on the page once. A second run only reports what happened to the first. */
async function payOutbound() {
  const outbound = find('[data-outbound-invoice]');
  if (!outbound) return;
  const invoice = outbound.textContent.trim();
  if (!invoice.startsWith('fibt')) throw Error('Pudge case invoice required.');
  const parsed = await fiber.parseInvoice({invoice});
  const hash = parsed.invoice.data.payment_hash;
  const key = namespace + ':send:' + hash;
  if (lastOutbound === hash || localStorage.getItem(key)) {
    const previous = (await fiber.getPayment({payment_hash: hash})).status;
    if (previous === 'Failed') throw Error('Your payment failed and is not sent again. Ask for expert help below.');
    return;
  }
  lastOutbound = hash;
  localStorage.setItem(key, 'submitted');
  await fiber.sendPayment({invoice, max_fee_amount: hex(config.maxFee), keysend: false, allow_self_payment: false});
}

/** Takes the check from wherever it is to its result. The server decides what succeeded. */
async function runCheck() {
  requireNode();
  if (!await showChannel()) throw Error('The channel is not ready yet.');
  if (state().check === 'none' || state().check === 'final') {
    if (state().admitted !== '1') throw Error('Open your invitation link first, or enter its code below.');
    const form = find('form[action="/start"]');
    form.querySelector('input[name=node]').value = node.pubkey;
    form.querySelector('input[name=own]').value = '0';
    runStatus.textContent = 'Preparing your check.';
    await send(form);
    if (state().check !== 'open') throw Error(pageSays() ?? 'The check could not be started.');
  }
  if (state().check === 'verified') return;
  if (state().node !== node.pubkey) throw Error('The check in progress is for a different node. Finish it with that node, or ask the team.');
  if (find('[data-case=needed]')) throw Error('Open your case below first, then press the button again.');
  if (find('[data-outbound-invoice]')) {
    runStatus.textContent = 'Sending your payment.';
    await payOutbound();
  }
  const waiting = () => !find('textarea[name=invoice]') && !find('form[data-recheck]');
  for (let attempt = 0; attempt < 20 && waiting(); attempt++) {
    runStatus.textContent = 'Waiting for your payment to arrive.';
    await pause(3000);
    await reload();
  }
  if (waiting()) throw Error('Your payment has not arrived yet. Press the button to check again. It is not sent twice.');
  const incoming = find('[data-inbound-amount]');
  const field = find('textarea[name=invoice]');
  if (field) {
    runStatus.textContent = 'Receiving the payment back.';
    if (lastDescription !== incoming.dataset.inboundDescription) lastInvoice = undefined;
    lastInvoice ??= await fiber.newInvoice({
      currency: 'Fibt', amount: hex(incoming.dataset.inboundAmount), description: incoming.dataset.inboundDescription,
      expiry: hex(config.invoiceSeconds), hash_algorithm: 'sha256', payment_preimage: '0x' + encoded(randomSecretKey()),
      ...(incoming.dataset.assetScript ? {udt_type_script: JSON.parse(incoming.dataset.assetScript)} : {}),
    });
    lastDescription = incoming.dataset.inboundDescription;
    field.value = lastInvoice.invoice_address;
    await send(field.form);
  }
  for (let attempt = 0; attempt < 12 && state().check === 'open' && find('form[data-recheck]'); attempt++) {
    runStatus.textContent = 'Confirming the result.';
    await pause(5000);
    await send(find('form[data-recheck]'));
  }
  runStatus.textContent = state().check === 'verified' ? 'Done.' : pageSays() ?? 'No result yet. Press the button to check again.';
}

function refresh() {
  const current = state();
  const reached = find('input[name=step]');
  if (reached) reached.value = document.documentElement.dataset.step ?? '1';
  panel.hidden = current.check === 'verified' || (current.check === 'none' && current.admitted !== '1');
  run.textContent = current.check === 'final' ? 'Start a new check' : current.check === 'open' ? 'Continue my check' : 'Run the check';
  runNote.textContent = 'Sends ' + current.sending + '. You get ' + current.receiving + ' back.';
  stuck.hidden = !find('[data-help]');
  stuckLink.textContent = 'Stuck? Get free expert help';
}
addEventListener('receive-ready:updated', refresh);
refresh();
// Returning visitors already have a node in this browser: bring it back without being asked.
if (localStorage.getItem(namespace + ':node')) start.click();
