import {createHash, randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';

const digest = value => createHash('sha256').update(value).digest('hex');
const hex = value => '0x' + BigInt(value).toString(16);
const publicKey = value => String(value).toLowerCase().replace(/^0x/, '');
const paymentHash = /^0x[0-9a-f]{64}$/;
const nodeKey = /^(02|03)[0-9a-f]{64}$/;
const units = value => typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value);
const pudgeGenesis = '0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606';
const loopback = new Set(['127.0.0.1', '[::1]']);

class VerificationError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
const fail = code => { throw new VerificationError(code); };

function transport(endpoint, headers) {
  return (body, path = '') => fetch(endpoint + path, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
    headers: {'content-type': 'application/json', ...headers},
    body: JSON.stringify(body),
  });
}

export function fiberClient(endpoint, token) {
  const url = new URL(endpoint);
  if (!['http:', 'https:'].includes(url.protocol) || !loopback.has(url.hostname) ||
      url.username || url.password || url.search || url.hash) fail('invalid_fiber_endpoint');
  const post = transport(url.href, token ? {authorization: 'Bearer ' + token} : {});
  return async (method, params = []) => {
    const response = await post({id: 1, jsonrpc: '2.0', method, params}).catch(() => fail('fiber_unavailable'));
    if (!response.ok) fail('fiber_unavailable');
    const payload = await response.json();
    if (payload.error) {
      const message = String(payload.error.message);
      if (payload.error.code === -32000 && message.startsWith('InvalidParameter: Payment session not found:')) {
        fail('payment_not_found');
      }
      if (/insufficient.*(balance|fund|capacity)/i.test(message)) fail('insufficient_funding');
      if (/invoice.*(expired|invalid|parse)/i.test(message)) fail('invalid_or_expired_invoice');
      if (/route|pathfinding/i.test(message)) fail('routing_failure');
      fail('fiber_request_rejected');
    }
    return payload.result;
  };
}

export function sponsorClient(origin, token) {
  const url = new URL(origin);
  if (!(url.protocol === 'https:' || (url.protocol === 'http:' && loopback.has(url.hostname))) ||
      url.origin !== origin || !/^[A-Za-z0-9_-]{43}$/.test(token)) fail('invalid_sponsor_configuration');
  const post = transport(origin + '/api/sponsor-integrations/', {authorization: 'Bearer ' + token});
  return async (path, body) => {
    const response = await post(body, path);
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      if (response.status === 409 && error.error === 'Product review is awaiting delivery') {
        fail('awaiting_expert_delivery');
      }
      fail('twillby_rejected_' + response.status);
    }
    return response.json();
  };
}

async function assertTestnet(rpc) {
  const info = await rpc('node_info');
  if (info?.chain_hash !== pudgeGenesis || !nodeKey.test(publicKey(info?.node_id ?? info?.pubkey))) {
    fail('testnet_node_required');
  }
  return publicKey(info.node_id ?? info.pubkey);
}

async function decode(rpc, invoice, settings) {
  if (typeof invoice !== 'string' || !invoice.startsWith('fibt') || invoice.length > 10_000) {
    fail('invalid_or_expired_invoice');
  }
  const parsed = (await rpc('parse_invoice', [{invoice}]))?.invoice;
  const attrs = parsed?.data?.attrs;
  if (parsed?.currency !== 'Fibt' || !parsed.signature || !Array.isArray(attrs)) fail('invalid_or_expired_invoice');
  const attr = name => {
    const matches = attrs.filter(value => Object.hasOwn(value, name));
    if (matches.length > 1) fail('invalid_or_expired_invoice');
    return matches[0]?.[name];
  };
  const hash = parsed.data.payment_hash;
  const payee = publicKey(attr('payee_public_key'));
  const expiry = attr('expiry_time');
  if (!paymentHash.test(hash) || !nodeKey.test(payee) || !expiry || !parsed.amount ||
      (attr('udt_script') ?? null) !== (settings.encodedAssetScript ?? null)) fail('invalid_or_expired_invoice');
  return {
    hash, payee, description: attr('description'), amount: BigInt(parsed.amount).toString(),
    expiresAt: Number(BigInt(parsed.data.timestamp) + BigInt(expiry) * 1000n),
  };
}

export async function openVerifier({rpc, sponsor, settings, database}) {
  if (Boolean(settings.assetScript) !== Boolean(settings.encodedAssetScript) || typeof settings.issue !== 'string' || !settings.issue.trim() || !units(settings.outboundAmount) || !units(settings.inboundAmount) ||
      !(settings.maxFee === '0' || units(settings.maxFee)) ||
      !Number.isSafeInteger(settings.invoiceSeconds) || settings.invoiceSeconds < 60 ||
      ![undefined, 'product_review'].includes(settings.purpose)) fail('invalid_programme_configuration');
  const verifierKey = await assertTestnet(rpc);
  const db = new DatabaseSync(database);
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL');
  db.exec('CREATE TABLE IF NOT EXISTS cases (request_key TEXT PRIMARY KEY, customer_key TEXT NOT NULL, challenge TEXT NOT NULL, outbound_invoice TEXT NOT NULL, outbound_hash TEXT NOT NULL UNIQUE, inbound_invoice TEXT, inbound_hash TEXT UNIQUE, dispatched INTEGER NOT NULL DEFAULT 0, evidence TEXT, case_id TEXT, receipt TEXT)');
  if (!db.prepare('PRAGMA table_info(cases)').all().some(column => column.name === 'handoff_issue')) {
    db.exec('ALTER TABLE cases ADD COLUMN handoff_issue TEXT');
  }
  if (!db.prepare('PRAGMA table_info(cases)').all().some(column => column.name === 'early_assistance')) {
    db.exec('ALTER TABLE cases ADD COLUMN early_assistance INTEGER NOT NULL DEFAULT 0');
  }
  const configuration = digest(JSON.stringify([
    verifierKey, settings.twillbyOrigin, settings.outboundAmount, settings.inboundAmount,
    settings.maxFee, settings.invoiceSeconds, settings.issue, settings.purpose,
    settings.assetScript, settings.encodedAssetScript,
  ]));
  db.exec('CREATE TABLE IF NOT EXISTS verifier_configuration (slot INTEGER PRIMARY KEY CHECK(slot=1), fingerprint TEXT NOT NULL)');
  db.prepare('INSERT OR IGNORE INTO verifier_configuration VALUES(1,?)').run(configuration);
  if (db.prepare('SELECT fingerprint FROM verifier_configuration WHERE slot=1').get().fingerprint !== configuration) {
    db.close();
    fail('verifier_configuration_changed');
  }
  const get = key => db.prepare('SELECT * FROM cases WHERE request_key=?').get(key);
  const subject = row => digest('receive-ready-customer:' + (row.early_assistance ? row.request_key : row.customer_key));
  const getPayment = hash => rpc('get_payment', [{payment_hash: hash}]).catch(error => {
    if (error.code === 'payment_not_found') return null;
    throw error;
  });
  const terms = row => ({
    requestKey: row.request_key, outboundInvoice: row.outbound_invoice,
    inboundDescription: row.challenge, inboundAmount: settings.inboundAmount,
    udtTypeScript: settings.assetScript ?? null,
  });
  return {
    close: () => db.close(),
    acceptsDetails: true,
    async observe(requestKey) {
      const row = get(requestKey);
      if (!row) fail('unknown_case');
      if (!row.outbound_invoice) return {caseRequired: !settings.acceptAfterSettlement};
      const invoice = await rpc('get_invoice', [{payment_hash: row.outbound_hash}]);
      const payment = row.dispatched ? await getPayment(row.inbound_hash) : null;
      return {
        outbound: {hash: row.outbound_hash, status: invoice.status},
        inbound: {hash: row.inbound_hash, status: payment?.status ?? (row.dispatched ? 'Unknown' : 'NotStarted')},
        milestoneRecorded: Boolean(row.receipt),
        caseRequired: !settings.acceptAfterSettlement,
      };
    },
    prepare() {
      const requestKey = randomBytes(32).toString('base64url');
      db.prepare('INSERT INTO cases(request_key,customer_key,challenge,outbound_invoice,outbound_hash,early_assistance) VALUES(?,?,?,?,?,1)')
        .run(requestKey, '', '', '', 'draft:' + requestKey);
      return requestKey;
    },
    async start(customer, pendingKey, {browser = false} = {}) {
      const customerKey = publicKey(customer);
      if (!nodeKey.test(customerKey) || customerKey === verifierKey) fail('independent_customer_node_required');
      if (browser && settings.requireDirectBrowserChannel) {
        const {channels} = await rpc('list_channels', [{pubkey: customerKey}]);
        if (!channels?.some(channel => publicKey(channel.pubkey) === customerKey &&
            channel.state?.state_name === 'ChannelReady' && channel.enabled !== false)) {
          fail('browser_channel_unavailable');
        }
      }
      const pending = pendingKey ? get(pendingKey) : null;
      if (pendingKey && !pending) fail('unknown_case');
      if (pending?.outbound_invoice) {
        if (pending.customer_key !== customerKey) fail('unrelated_invoice');
        return terms(pending);
      }
      const requestKey = pendingKey ?? randomBytes(32).toString('base64url');
      const challenge = 'receive-ready:' + digest(requestKey + ':' + customerKey);
      const created = await rpc('new_invoice', [{
        amount: hex(settings.outboundAmount), description: challenge, currency: 'Fibt',
        expiry: hex(settings.invoiceSeconds), hash_algorithm: 'sha256',
        payment_preimage: '0x' + randomBytes(32).toString('hex'),
        ...(settings.assetScript ? {udt_type_script: settings.assetScript} : {}),
      }]);
      const invoice = await decode(rpc, created.invoice_address, settings);
      if (invoice.payee !== verifierKey || invoice.amount !== settings.outboundAmount ||
          invoice.description !== challenge) fail('verification_failure');
      if (pending) {
        db.prepare("UPDATE cases SET customer_key=?,challenge=?,outbound_invoice=?,outbound_hash=? WHERE request_key=? AND outbound_invoice=''")
          .run(customerKey, challenge, created.invoice_address, invoice.hash, requestKey);
      } else {
        db.prepare('INSERT INTO cases(request_key,customer_key,challenge,outbound_invoice,outbound_hash) VALUES(?,?,?,?,?)')
          .run(requestKey, customerKey, challenge, created.invoice_address, invoice.hash);
      }
      const row = get(requestKey);
      if (row.customer_key !== customerKey) fail('unrelated_invoice');
      return terms(row);
    },
    async handoff(requestKey, {details} = {}) {
      let row = get(requestKey);
      if (!row) fail('unknown_case');
      if (details !== undefined && (typeof details !== 'string' || details.length > 600)) fail('invalid_details');
      const issue = details?.trim() ? settings.issue + '\n\n' + details.trim() : settings.issue;
      db.prepare('UPDATE cases SET handoff_issue=? WHERE request_key=? AND handoff_issue IS NULL').run(issue, requestKey);
      row = get(requestKey);
      return sponsor('session', {
        requestKey, subject: subject(row),
        issue: row.handoff_issue,
      });
    },
    async verify(requestKey, inboundInvoice) {
      let row = get(requestKey);
      if (!row) fail('unknown_case');
      if (!row.outbound_invoice) fail('channel_not_ready');
      if (inboundInvoice && row.inbound_invoice && inboundInvoice !== row.inbound_invoice) fail('unrelated_invoice');
      const progress = await sponsor('handoff/status', {requestKey}).catch(error => {
        if (settings.acceptAfterSettlement && error.code === 'twillby_rejected_404') return null;
        throw error;
      });
      if ((!progress?.accepted || !progress.case_id) && !settings.acceptAfterSettlement) fail('accept_twillby_case');
      let caseId = progress?.case_id ?? null;
      if (row.case_id && caseId && row.case_id !== caseId) fail('case_binding_changed');
      if (row.receipt) return JSON.parse(row.receipt);
      if (!row.evidence) {
        const outbound = await rpc('get_invoice', [{payment_hash: row.outbound_hash}]);
        if (outbound.status === 'Expired' || outbound.status === 'Cancelled') fail('invalid_or_expired_invoice');
        if (outbound.status !== 'Paid') fail('outbound_payment_pending');
        if (!row.inbound_invoice) {
          const invoice = await decode(rpc, inboundInvoice, settings);
          if (invoice.payee !== row.customer_key || invoice.description !== row.challenge ||
              invoice.amount !== settings.inboundAmount || invoice.hash === row.outbound_hash) fail('unrelated_invoice');
          if (invoice.expiresAt <= Date.now()) fail('invalid_or_expired_invoice');
          try {
            db.prepare('UPDATE cases SET inbound_invoice=?, inbound_hash=?, case_id=? WHERE request_key=? AND inbound_hash IS NULL')
              .run(inboundInvoice, invoice.hash, caseId, requestKey);
          } catch (error) {
            if (error.errcode === 2067) fail('reused_invoice');
            throw error;
          }
          row = get(requestKey);
          if (row.inbound_invoice !== inboundInvoice || row.case_id !== caseId) fail('unrelated_invoice');
        }
        const invoice = await decode(rpc, row.inbound_invoice, settings);
        const observe = () => getPayment(row.inbound_hash);
        let payment = await observe();
        if (!payment && !row.dispatched) {
          if (invoice.expiresAt <= Date.now()) fail('invalid_or_expired_invoice');
          const channels = await rpc('list_channels', [{}]);
          if (!channels?.channels?.some(channel => channel.state?.state_name === 'ChannelReady' && channel.enabled !== false)) {
            fail('channel_not_ready');
          }
          const claimed = db.prepare('UPDATE cases SET dispatched=1 WHERE request_key=? AND dispatched=0').run(requestKey);
          if (!claimed.changes) fail('payment_pending');
          try {
            await rpc('send_payment', [{
              invoice: row.inbound_invoice, max_fee_amount: hex(settings.maxFee),
              keysend: false, allow_self_payment: false,
            }]);
          } catch {
            // A missing acknowledgement cannot establish that the send did not happen.
          }
          payment = await observe();
        }
        if (payment?.status === 'Failed') {
          if (/insufficient.*(balance|liquidity)/i.test(payment.failed_error ?? '')) fail('insufficient_inbound_liquidity');
          if (/route|path/i.test(payment.failed_error ?? '')) fail('routing_failure');
          fail('native_payment_failed');
        }
        if (payment?.status !== 'Success') fail('payment_pending');
        if (payment.payment_hash !== row.inbound_hash ||
            typeof payment.fee !== 'string' || !/^0x[0-9a-f]+$/i.test(payment.fee) ||
            BigInt(payment.fee) > BigInt(settings.maxFee)) fail('verification_failure');
        const evidence = JSON.stringify({
          type: 'fiber.receive-ready.v1', network: 'Pudge', verifierNode: verifierKey,
          receivingNode: row.customer_key, outboundHash: row.outbound_hash, outboundStatus: outbound.status,
          inboundHash: row.inbound_hash, inboundStatus: payment.status, inboundAmount: invoice.amount,
          inboundFee: BigInt(payment.fee).toString(), assetScript: settings.encodedAssetScript ?? null,
        });
        db.prepare('UPDATE cases SET evidence=? WHERE request_key=? AND evidence IS NULL').run(evidence, requestKey);
        row = get(requestKey);
      }
      if (!progress?.accepted) {
        db.prepare('UPDATE cases SET handoff_issue=? WHERE request_key=? AND handoff_issue IS NULL').run(settings.issue, requestKey);
        row = get(requestKey);
        const accepted = await sponsor('session', {
          requestKey, subject: subject(row),
          issue: row.handoff_issue ?? settings.issue, acceptWithoutSession: true,
        });
        if (!accepted?.caseId || (caseId && accepted.caseId !== caseId) ||
            (row.case_id && accepted.caseId !== row.case_id)) fail('case_binding_changed');
        caseId = accepted.caseId;
        db.prepare('UPDATE cases SET case_id=? WHERE request_key=? AND case_id IS NULL').run(caseId, requestKey);
        if (get(requestKey).case_id !== caseId) fail('case_binding_changed');
      }
      const eventId = digest('fiber.receive-ready.v1:' + requestKey);
      const receipt = await sponsor('handoff/milestone', {
        requestKey, caseId, eventId, evidence: row.evidence,
        ...(progress?.product_review_status ? {purpose: 'product_review'} : {}),
      });
      if (receipt.case_id !== caseId || receipt.event_id !== eventId || receipt.evidence !== row.evidence) {
        fail('verification_failure');
      }
      db.prepare('UPDATE cases SET receipt=? WHERE request_key=?').run(JSON.stringify(receipt), requestKey);
      return receipt;
    },
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const config = JSON.parse(readFileSync(process.env.RECEIVE_READY_CONFIG_FILE, 'utf8'));
    const token = file => readFileSync(file, 'utf8').trim();
    const verifier = await openVerifier({
      rpc: fiberClient(config.fiberRpc, config.fiberTokenFile && token(config.fiberTokenFile)),
      sponsor: sponsorClient(config.twillbyOrigin, token(config.sponsorTokenFile)),
      settings: config, database: config.database,
    });
    try {
      const [command, input, invoiceFile] = process.argv.slice(2);
      if (!['start', 'handoff', 'observe', 'verify'].includes(command)) fail('unknown_command');
      const invoice = invoiceFile && readFileSync(invoiceFile, 'utf8').trim();
      console.log(JSON.stringify(await verifier[command](input, invoice), null, 2));
    } finally {
      verifier.close();
    }
  } catch (error) {
    console.error(JSON.stringify({error: error instanceof VerificationError ? error.code : 'operation_unavailable'}));
    process.exitCode = 1;
  }
}
