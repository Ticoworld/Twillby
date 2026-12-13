import {Fiber, randomSecretKey} from './fiber.js';

import config from './config.mjs';
const genesis = '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606';
const hex = value => '0x' + BigInt(value).toString(16);
const bytes = value => Uint8Array.from(value.match(/../g), part => parseInt(part, 16));
const encoded = value => Array.from(value, byte => byte.toString(16).padStart(2, '0')).join('');
const panel = document.createElement('section');
const heading = document.createElement('h2');
heading.textContent = 'Browser Fiber node';
const status = document.createElement('p');
status.setAttribute('role', 'status');
const storageNotice = document.createElement('p');
storageNotice.textContent = 'Pudge testnet only. This browser stores unencrypted test keys. Clearing site data or switching profiles can make the channel and its funds unrecoverable. Use a dedicated profile and test funds only.';
panel.append(heading, storageNotice, status);
document.querySelector('main header').after(panel);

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

const start = button('Start and connect', async () => {
  status.textContent = 'Starting the node. This can take a minute.';
  if (!crossOriginIsolated || !navigator.locks) throw Error('Open the HTTPS pilot in a browser that supports shared memory.');
  if (!fiber) {
    let ready;
    let failed;
    const started = new Promise((resolve, reject) => { ready = resolve; failed = reject; });
    void navigator.locks.request('receive-ready-fiber-pudge', {ifAvailable: true}, async lock => {
      if (!lock) return failed(Error('The node is active in another tab.'));
      const namespace = 'receive-ready-fiber-pudge';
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
  running.hidden = false;
  address.textContent = fundingAddress(node.default_funding_lock_script);
  refresh();
  status.textContent = 'Connecting to the verifier.';
  const direct = (await fiber.listPeers()).peers.some(peer => peer.pubkey === config.verifierPubkey);
  if (!direct) await fiber.connectPeer({address: config.verifierPeer});
  for (let attempt = 0; attempt < 15; attempt++) {
    if ((await fiber.listPeers()).peers.some(peer => peer.pubkey === config.verifierPubkey)) {
      start.hidden = true;
      status.textContent = 'Connected to the verifier.';
      await showChannel();
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw Error('The verifier has not answered yet. Try connecting again.');
});

const requireNode = () => {
  if (!fiber || !node) throw Error('Start the browser node first.');
};
const channels = async () => (await fiber.listChannels({})).channels.filter(channel => channel.pubkey === config.verifierPubkey);

// Everything below appears once the node is running.
const running = make('div', '', panel);
running.hidden = true;
const channelLine = make('p', '', running);
channelLine.setAttribute('role', 'status');
const funding = make('div', '', running);
make('p', 'To open a channel this node needs a little more than ' + ckb(channelAmount) + ' of free testnet funds. Send them to this address:', funding);
const address = make('pre', '', funding);
address.tabIndex = 0;
const copy = button('Copy address', async () => {
  await navigator.clipboard.writeText(address.textContent);
  copy.textContent = 'Copied';
}, funding);
const faucet = make('a', 'Open the Pudge testnet faucet', make('p', '', funding));
faucet.href = 'https://faucet.nervos.org/';
faucet.target = '_blank';
faucet.rel = 'noopener noreferrer';
const balance = make('p', '', funding);
balance.setAttribute('role', 'status');
button('Check funds', async () => {
  requireNode();
  const lock = node.default_funding_lock_script;
  const response = await fetch(config.ckbRpc, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({id: 1, jsonrpc: '2.0', method: 'get_cells_capacity',
    params: [{script: {code_hash: lock.code_hash, hash_type: lock.hash_type, args: lock.args}, script_type: 'lock'}]})});
  const result = (await response.json()).result;
  if (!response.ok || result === undefined) throw Error('The funds could not be read. Try again shortly.');
  const capacity = BigInt(result?.capacity ?? 0);
  balance.textContent = capacity > BigInt(channelAmount) ? 'This address holds ' + ckb(capacity) + '. You can open the channel.'
    : 'This address holds ' + ckb(capacity) + '. More is needed. A faucet payment takes a minute or two to show.';
}, funding, balance);
button('Open channel', async () => {
  requireNode();
  if ((await channels()).length) throw Error('A channel to the verifier already exists.');
  await fiber.openChannel({pubkey: config.verifierPubkey, funding_amount: hex(channelAmount), public: false});
  channelLine.textContent = 'Channel requested. Waiting for confirmation on chain, usually a few minutes.';
  watchChannel();
}, funding, balance);
button('Check channel', async () => { requireNode(); await showChannel(); }, running, channelLine);

async function showChannel() {
  const [channel] = await channels();
  funding.hidden = Boolean(channel);
  const ready = channel?.state.state_name === 'ChannelReady';
  channelLine.textContent = !channel ? 'No channel to the verifier yet.'
    : ready ? 'Channel ready. This node can send ' + ckb(channel.local_balance) + ' and receive ' + ckb(channel.remote_balance) + '.'
      : 'Channel opening (' + channel.state.state_name + '). Waiting for confirmation on chain.';
  if (channel && !ready) watchChannel();
  return ready;
}
function watchChannel() {
  watching ??= setInterval(async () => {
    try { if (await showChannel()) { clearInterval(watching); watching = undefined; } } catch { /* the next tick tries again */ }
  }, 10_000);
}

// The payment actions sit beside the step they belong to on the page.
const payment = make('div');
const paymentStatus = make('p');
paymentStatus.setAttribute('role', 'status');
button('Pay with browser node', async () => {
  requireNode();
  const outbound = find('[data-outbound-invoice]');
  if (!outbound) throw Error('There is no case invoice to pay right now.');
  if (!(await channels()).some(channel => channel.state.state_name === 'ChannelReady')) throw Error('The channel is not ready yet. See the browser node at the top.');
  const invoice = outbound.textContent.trim();
  if (!invoice.startsWith('fibt')) throw Error('Pudge case invoice required.');
  const parsed = await fiber.parseInvoice({invoice});
  const hash = parsed.invoice.data.payment_hash;
  const key = 'receive-ready-fiber-pudge:send:' + hash;
  if (lastOutbound === hash || localStorage.getItem(key)) {
    paymentStatus.textContent = 'Already sent once. Status: ' + (await fiber.getPayment({payment_hash: hash})).status + '.';
    return;
  }
  lastOutbound = hash;
  localStorage.setItem(key, 'submitted');
  const sent = await fiber.sendPayment({invoice, max_fee_amount: hex(config.maxFee), keysend: false, allow_self_payment: false});
  paymentStatus.textContent = 'Payment sent. Status: ' + sent.status + '. Use "Check payment status" below.';
}, payment, paymentStatus);
payment.append(paymentStatus);

const receiving = make('div');
const receivingStatus = make('p');
receivingStatus.setAttribute('role', 'status');
button('Create invoice with browser node', async () => {
  requireNode();
  const incoming = find('[data-inbound-amount]');
  const invoiceField = find('textarea[name=invoice]');
  if (!incoming || !invoiceField) throw Error('The page is not asking for an invoice yet.');
  if (lastDescription !== incoming.dataset.inboundDescription) lastInvoice = undefined;
  lastInvoice ??= await fiber.newInvoice({
    currency: 'Fibt', amount: hex(incoming.dataset.inboundAmount), description: incoming.dataset.inboundDescription,
    expiry: hex(config.invoiceSeconds), hash_algorithm: 'sha256', payment_preimage: '0x' + encoded(randomSecretKey()),
    ...(incoming.dataset.assetScript ? {udt_type_script: JSON.parse(incoming.dataset.assetScript)} : {}),
  });
  lastDescription = incoming.dataset.inboundDescription;
  invoiceField.value = lastInvoice.invoice_address;
  receivingStatus.textContent = 'Invoice created. Now press "Verify both payments".';
}, receiving, receivingStatus);
receiving.append(receivingStatus);

// Put each action next to its field whenever the page content changes.
function refresh() {
  const field = find('input[name=node]');
  if (field && node) field.value = node.pubkey;
  const outbound = find('[data-outbound-invoice]');
  if (node && outbound) (outbound.closest('.code') ?? outbound).after(payment);
  else payment.remove();
  const invoiceField = find('textarea[name=invoice]');
  if (node && invoiceField) (invoiceField.closest('label') ?? invoiceField).before(receiving);
  else receiving.remove();
}
addEventListener('receive-ready:updated', refresh);
refresh();
