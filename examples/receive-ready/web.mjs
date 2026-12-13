// Receive-ready customer pages: an external product in front of verifier.mjs.
// Every success shown here comes from the verifier's receipt. Nothing advances on a timer.
import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';

const digest = value => createHash('sha256').update(value).digest('hex');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
const same = (a, b) => timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)));
const short = value => value.length > 20 ? value.slice(0, 10) + '…' + value.slice(-8) : value;

/** What each verifier code means for the customer. `side` says who has to act; `fresh` means this check cannot succeed any more. */
export const DIAGNOSES = {
  accept_twillby_case: {title: 'Open your case first', body: 'Press "Open my case" in step 2, then come back and verify. It is free and needs no account.', side: 'you'},
  awaiting_expert_delivery: {title: 'Waiting for your expert', body: 'This programme pays the review only after the expert has delivered. Verify again once the delivery is in your case.', side: 'expert'},
  outbound_payment_pending: {title: 'Your payment has not arrived', body: 'The verifier has not seen the invoice in step 3 as paid. Check the payment in your node: it may be unsent, still in flight or failed.', side: 'you'},
  invalid_or_expired_invoice: {title: 'That invoice cannot be used', body: 'It is expired, unreadable or on another network or asset. Create a new invoice with the details in step 4.', side: 'you'},
  unrelated_invoice: {title: 'That invoice does not match this check', body: 'The node, amount and description must be exactly the ones shown in step 4. If an invoice was already submitted for this check, submit that same one.', side: 'you'},
  reused_invoice: {title: 'That invoice was already used', body: 'Create a new invoice for this check.', side: 'you'},
  insufficient_inbound_liquidity: {title: 'Your node could not receive it', body: 'There is not enough inbound capacity on the path to your node. Spending from your side of a channel, or a channel opened towards you, creates room to receive.', side: 'you', fresh: true},
  routing_failure: {title: 'No route to your node', body: 'The verifier could not find a path within the fee limit. Check that your channel is ready and connects to a reachable peer.', side: 'you', fresh: true},
  native_payment_failed: {title: 'The payment to your node failed', body: 'Fiber reported the payment as failed. It will not be retried.', side: 'you', fresh: true},
  payment_pending: {title: 'Payment still pending', body: 'The verifier sent the payment once and has no final result. Check again later. It is never sent twice.', side: 'wait'},
  channel_not_ready: {title: 'The verifier cannot send right now', body: 'Our verification node has no ready channel. This is on our side; your node is not the cause.', side: 'team'},
  insufficient_funding: {title: 'Not enough funds to complete the payment', body: 'A node on the path does not have the balance for this payment and its fee. Check your own wallet and channel balance, and tell us if yours are fine.', side: 'you'},
  fiber_unavailable: {title: 'The verifier node is not answering', body: 'This is on our side. Nothing was sent. Try again shortly.', side: 'team'},
  fiber_request_rejected: {title: 'The verifier node refused the request', body: 'This is on our side or an unsupported invoice. Keep your case and tell us.', side: 'team'},
  verification_failure: {title: 'The result could not be verified', body: 'The records did not agree, so nothing was marked as successful. Tell us before trying again.', side: 'team'},
  independent_customer_node_required: {title: 'Enter your own node key', body: 'It is the 66 character compressed public key starting 02 or 03, from a node that is not the verifier.', side: 'you'},
};
export const diagnose = code => DIAGNOSES[code] ?? {title: 'The check could not be completed', body: 'Nothing was marked as successful. Try again, and tell us if it keeps happening.', side: 'team'};

export function formatAmount(units, assetScript) {
  if (assetScript) return units + ' base units of the programme asset';
  const n = BigInt(units), whole = n / 100000000n, part = String(n % 100000000n).padStart(8, '0').replace(/0+$/, '');
  return whole + (part ? '.' + part : '') + ' CKB';
}

export function createApp({verifier, sponsor, settings, database, accessCode, origin, maxCases = 20, maxPerVisitor = 3, programme = 'the programme sponsor', now = Date.now}) {
  if (!accessCode || accessCode.length < 12) throw Error('An access code of at least 12 characters is required');
  const db = new DatabaseSync(database);
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL');
  db.exec('CREATE TABLE IF NOT EXISTS visitors (id TEXT PRIMARY KEY, request_key TEXT, customer_key TEXT, terms TEXT, issued INTEGER NOT NULL DEFAULT 0, last_code TEXT, last_at INTEGER, receipt TEXT)');
  // The record for human testing: what was attempted and what came back, with times. No invoices, keys or request keys.
  db.exec('CREATE TABLE IF NOT EXISTS events (visitor TEXT NOT NULL, at INTEGER NOT NULL, action TEXT NOT NULL, result TEXT NOT NULL)');
  const secure = origin.startsWith('https://');
  const busy = new Set();
  const get = id => db.prepare('SELECT * FROM visitors WHERE id=?').get(id);
  const note = (id, action, result) => db.prepare('INSERT INTO events VALUES(?,?,?,?)').run(id.slice(0, 12), now(), action, result);
  const outcome = (id, code) => db.prepare('UPDATE visitors SET last_code=?, last_at=? WHERE id=?').run(code, now(), id);

  async function caseStatus(row) {
    if (!row?.request_key) return null;
    try { return await sponsor('handoff/status', {requestKey: row.request_key}); }
    catch (error) { return error.code === 'twillby_rejected_404' ? {accepted: false} : {unknown: true}; }
  }

  async function begin(id, form) {
    if (!same(form.get('code') ?? '', accessCode)) return 'The access code is not right.';
    const row = get(id);
    if (row?.request_key && !row.receipt && !diagnose(row.last_code).fresh) return 'You already have a check in progress.';
    if ((row?.issued ?? 0) >= maxPerVisitor) return 'You have used all the checks available to this browser. Ask the team for another.';
    if (db.prepare('SELECT COALESCE(SUM(issued),0) AS n FROM visitors').get().n >= maxCases) return 'All pilot places are used. Ask the team to open more.';
    const key = String(form.get('node') ?? '').trim().toLowerCase().replace(/^0x/, '');
    if (!/^(02|03)[0-9a-f]{64}$/.test(key)) return diagnose('independent_customer_node_required').body;
    try {
      const terms = await verifier.start(key);
      db.prepare('INSERT INTO visitors(id,request_key,customer_key,terms,issued) VALUES(?,?,?,?,1) ON CONFLICT(id) DO UPDATE SET request_key=excluded.request_key, customer_key=excluded.customer_key, terms=excluded.terms, issued=issued+1, last_code=NULL, last_at=NULL, receipt=NULL')
        .run(id, terms.requestKey, key, JSON.stringify(terms));
      note(id, 'start', 'ok');
    } catch (error) {
      note(id, 'start', error.code ?? 'unavailable');
      return diagnose(error.code).body;
    }
  }

  async function verify(id, row, form) {
    if (row.receipt) return;
    if (row.last_at && now() - row.last_at < 3000) return 'Please wait a few seconds before checking again.';
    const invoice = String(form.get('invoice') ?? '').trim() || undefined;
    try {
      const receipt = await verifier.verify(row.request_key, invoice);
      db.prepare('UPDATE visitors SET receipt=?, last_code=?, last_at=? WHERE id=?').run(JSON.stringify(receipt), 'verified', now(), id);
      note(id, 'verify', 'verified');
    } catch (error) {
      const code = error.code ?? 'operation_unavailable';
      outcome(id, code);
      note(id, 'verify', code);
    }
  }

  function page(row, status, notice, nonce) {
    const terms = row?.terms ? JSON.parse(row.terms) : null;
    const receipt = row?.receipt ? JSON.parse(row.receipt) : null;
    const problem = !receipt && row?.last_code ? diagnose(row.last_code) : null;
    const copy = (label, value) => `<div class="code"><pre tabindex="0">${esc(value)}</pre><button type="button" data-copy="${esc(value)}">${esc(label)}</button></div>`;
    const startForm = `<form method="post" action="/start"><label>Your node's public key<input name="node" required autocomplete="off" spellcheck="false" placeholder="02… or 03…"></label><label>Access code<input name="code" type="password" required autocomplete="off"></label><button class="main">${row?.request_key ? 'Start a new check' : 'Start'}</button></form>`;
    let body;
    if (!terms) {
      body = `<section><h2>Before you start</h2><ul><li>A Fiber node that you control, on the Pudge testnet. A browser node works if it can create an invoice.</li><li>Testnet funds and a ready payment channel. Test funds have no monetary value.</li><li>About 20 minutes.</li></ul><p>You send one small payment, then receive one. If both settle, you are done. If you get stuck, an expert can help, paid for by ${esc(programme)}. You pay nothing for help and never share a private key.</p></section>
<section><h2>Start your check</h2>${startForm}</section>`;
    } else if (receipt) {
      let proof = {};
      try { proof = JSON.parse(receipt.evidence); } catch { /* shown without details */ }
      body = `<section class="ok"><h2>Verified: your node can pay and receive</h2><p>Your payment reached the verifier, and the verifier's payment reached your node. Recorded ${esc(new Date(receipt.observed_at).toUTCString())}.</p>
<form method="post" action="/help"><button class="main">See my case in Twillby</button></form>
<details><summary>Payment evidence</summary><dl><dt>You paid</dt><dd>${esc(proof.outboundHash)}</dd><dt>You received</dt><dd>${esc(proof.inboundHash)}</dd><dt>Amount received</dt><dd>${proof.inboundAmount ? esc(formatAmount(proof.inboundAmount, proof.assetScript)) : ''}</dd><dt>Routing fee paid by the verifier</dt><dd>${proof.inboundFee !== undefined ? esc(formatAmount(proof.inboundFee, proof.assetScript)) : ''}</dd></dl></details></section>`;
    } else {
      const accepted = status?.accepted;
      const invoiceCall = JSON.stringify({id: 1, jsonrpc: '2.0', method: 'new_invoice', params: [{amount: '0x' + BigInt(terms.inboundAmount).toString(16), currency: 'Fibt', description: terms.inboundDescription, expiry: '0x' + Number(settings.invoiceSeconds).toString(16), hash_algorithm: 'sha256', payment_preimage: '0x<64 random hex characters>', ...(terms.udtTypeScript ? {udt_type_script: terms.udtTypeScript} : {})}]}, null, 2);
      const diagnostics = ['Receive-ready diagnostic', 'My node: ' + row.customer_key, row.last_code ? 'Last check: ' + row.last_code + ' at ' + new Date(row.last_at).toISOString() : 'No check run yet', 'Asked to send: ' + formatAmount(settings.outboundAmount, terms.udtTypeScript), 'Asked to receive: ' + formatAmount(terms.inboundAmount, terms.udtTypeScript)].join('\n');
      body = `${problem ? `<section class="problem" role="alert"><h2>${esc(problem.title)}</h2><p>${esc(problem.body)}</p><p class="small">${problem.side === 'team' ? 'This one is ours to fix.' : problem.side === 'wait' ? 'No action needed yet.' : ''} Code: <code>${esc(row.last_code)}</code></p>${problem.fresh ? '<p>This check cannot succeed any more. Fix the cause, then start a new one below.</p>' + startForm : ''}</section>` : ''}
${problem?.fresh ? '' : `<section><h2><span>1</span>Check your node is ready</h2><p>Your node is <code>${esc(short(row.customer_key))}</code>. We cannot see inside it. Confirm that its wallet is funded and that <code>list_channels</code> shows a channel in <code>ChannelReady</code>.</p></section>
<section><h2><span>2</span>Open your case</h2><p>${status?.unknown ? 'We could not reach Twillby to read your case. Try again shortly.' : accepted ? 'Your case is open.' : 'Your result is recorded on a case. Opening it is free and needs no account.'}</p><form method="post" action="/help"><button${accepted ? '' : ' class="main"'}>${accepted ? 'Open my case' : 'Open my case in Twillby'}</button></form></section>
<section><h2><span>3</span>Send a payment</h2><p>Pay this invoice of <b>${esc(formatAmount(settings.outboundAmount, terms.udtTypeScript))}</b> from your node.</p>${copy('Copy invoice', terms.outboundInvoice)}</section>
<section><h2><span>4</span>Receive a payment</h2><p>Create an invoice on your node for exactly <b>${esc(formatAmount(terms.inboundAmount, terms.udtTypeScript))}</b> with exactly this description:</p>${copy('Copy description', terms.inboundDescription)}<details><summary>The request for your node's RPC</summary>${copy('Copy request', invoiceCall)}</details>
<form method="post" action="/verify"><label>Your invoice<textarea name="invoice" rows="4" spellcheck="false" placeholder="fibt…" required></textarea></label><button class="main">Verify both payments</button></form>
${['payment_pending', 'awaiting_expert_delivery'].includes(row.last_code) ? '<form method="post" action="/verify"><button>Check again</button></form>' : ''}</section>`}
<section class="help"><h2>Stuck?</h2><p>An independent expert can help, paid for by ${esc(programme)}. You pay nothing. Copy this summary so you do not have to explain it twice. It contains no secrets.</p>${copy('Copy summary', diagnostics)}<form method="post" action="/help"><button class="hot">Get expert help</button></form></section>`;
    }
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Receive-ready</title><style nonce="${nonce}">
:root{color-scheme:light dark;--bg:#f7f5ef;--card:#fff;--ink:#14121f;--soft:#5b586b;--line:#dedbd0;--brand:#3b31e0;--good:#0f7a55;--bad:#a8432b}
@media (prefers-color-scheme:dark){:root{--bg:#0e0d14;--card:#181722;--ink:#f3f1ea;--soft:#a9a6b8;--line:#2c2a3a;--brand:#8f88ff;--good:#4cc79a;--bad:#f0997f}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,sans-serif}main{max-width:640px;margin:0 auto;padding:24px 16px 64px;display:grid;gap:14px}
h1{margin:0;font-size:1.7rem;line-height:1.2}h2{margin:0 0 6px;font-size:1.1rem}h2 span{display:inline-grid;place-items:center;width:26px;height:26px;margin-right:8px;border-radius:50%;border:1px solid var(--line);font-size:.85rem}
p{margin:6px 0}.small,footer{color:var(--soft);font-size:.85rem}section{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px;min-width:0}.problem{border-color:var(--bad)}.problem h2{color:var(--bad)}.ok{border-color:var(--good)}.ok h2{color:var(--good)}
label{display:grid;gap:5px;margin:10px 0;font-weight:600}input,textarea{width:100%;font:inherit;padding:11px 12px;border-radius:10px;border:1px solid var(--line);background:transparent;color:inherit}
button{font:inherit;font-weight:700;min-height:44px;padding:8px 18px;border-radius:999px;border:1px solid var(--line);background:transparent;color:inherit;cursor:pointer;margin-top:6px}button.main,button.hot{background:var(--brand);border-color:var(--brand);color:var(--card)}
:focus-visible{outline:3px solid var(--brand);outline-offset:2px}pre{margin:0;padding:12px;border:1px solid var(--line);border-radius:10px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:.8rem}code,dd{overflow-wrap:anywhere}dd{margin:0 0 8px}dt{color:var(--soft);font-size:.85rem}summary{cursor:pointer;padding:8px 0}
</style></head><body><main><header><h1>Get your Fiber node paying and receiving</h1><p class="small">Receive-ready · a pilot run by the Twillby team on the Pudge testnet</p></header>
${notice ? `<section class="problem" role="alert"><p>${esc(notice)}</p></section>` : ''}${body}
<footer>A verified result shows that these two test payments settled. It does not promise your node can pay or receive any amount at any time.</footer></main>
<script nonce="${nonce}">for(const b of document.querySelectorAll('[data-copy]'))b.addEventListener('click',()=>navigator.clipboard.writeText(b.dataset.copy).then(()=>{b.textContent='Copied'},()=>{b.textContent='Select and copy the text'}))</script></body></html>`;
  }

  return createServer(async (request, response) => {
    const nonce = randomBytes(18).toString('base64');
    const headers = {
      'content-security-policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; form-action 'self' https: http://127.0.0.1:*; frame-ancestors 'none'; base-uri 'none'`,
      'cache-control': 'no-store', 'referrer-policy': 'same-origin', 'x-content-type-options': 'nosniff',
    };
    const send = (status, type, text, extra = {}) => { response.writeHead(status, {...headers, 'content-type': type, ...extra}); response.end(text); };
    const path = new URL(request.url, origin).pathname;
    if (path === '/health') return send(200, 'application/json', '{"ok":true}');
    const cookie = /(?:^|;\s*)rr=([a-f0-9]{64})/.exec(request.headers.cookie ?? '')?.[1];
    const token = cookie ?? randomBytes(32).toString('hex');
    const id = digest(token);
    const setCookie = cookie ? {} : {'set-cookie': `rr=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${secure ? '; Secure' : ''}`};
    const show = async (status, notice) => { const row = get(id); send(status, 'text/html; charset=utf-8', page(row, row?.receipt ? null : await caseStatus(row), notice, nonce), setCookie); };
    try {
      if (request.method === 'GET' && path === '/') return await show(200);
      if (request.method !== 'POST' || !['/start', '/verify', '/help'].includes(path)) return send(404, 'text/plain', 'Not found');
      if (request.headers.origin !== origin) return send(403, 'text/plain', 'Cross-site request refused');
      let raw = '';
      for await (const chunk of request) { raw += chunk; if (raw.length > 12_000) return send(413, 'text/plain', 'Too large'); }
      const form = new URLSearchParams(raw);
      if (busy.has(id)) return await show(409, 'Your last request is still running.');
      busy.add(id);
      try {
        if (path === '/start') { const problem = await begin(id, form); if (problem) return await show(400, problem); }
        else {
          const row = get(id);
          if (!row?.request_key) return await show(400, 'Start your check first.');
          if (path === '/verify') { const problem = await verify(id, row, form); if (problem) return await show(429, problem); }
          else {
            try {
              const link = await verifier.handoff(row.request_key);
              note(id, 'help', 'opened');
              return send(303, 'text/plain', '', {location: link.url, ...setCookie});
            } catch (error) {
              note(id, 'help', error.code ?? 'unavailable');
              return await show(502, 'Twillby could not open your case just now. Your check is saved. Try again shortly.');
            }
          }
        }
        // Post, redirect, get: a reload never repeats a payment check.
        return send(303, 'text/plain', '', {location: '/', ...setCookie});
      } finally { busy.delete(id); }
    } catch {
      return send(500, 'text/plain', 'Something went wrong. Nothing was marked as successful.');
    }
  }).on('close', () => db.close());
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const {openVerifier, fiberClient, sponsorClient} = await import('./verifier.mjs');
  const config = JSON.parse(readFileSync(process.env.RECEIVE_READY_CONFIG_FILE, 'utf8'));
  const secret = file => readFileSync(file, 'utf8').trim();
  const sponsor = sponsorClient(config.twillbyOrigin, secret(config.sponsorTokenFile));
  const verifier = await openVerifier({
    rpc: fiberClient(config.fiberRpc, config.fiberTokenFile && secret(config.fiberTokenFile)),
    sponsor, settings: config, database: config.database,
  });
  const port = Number(process.env.PORT ?? 19040);
  createApp({
    verifier, sponsor, settings: config, database: config.webDatabase ?? config.database + '.web',
    accessCode: secret(config.accessCodeFile), origin: config.publicOrigin ?? 'http://127.0.0.1:' + port,
    maxCases: config.maxCases, maxPerVisitor: config.maxPerVisitor, programme: config.programmeName,
  }).listen(port, '127.0.0.1', () => console.log('Receive-ready listening on ' + port));
}
