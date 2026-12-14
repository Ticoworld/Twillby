// Receive-ready customer pages: an external product in front of verifier.mjs.
// Every success shown here comes from the verifier's receipt. Nothing advances on a timer.
import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';
import {readdirSync, readFileSync, statSync} from 'node:fs';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {promisify} from 'node:util';
import {brotliCompress, constants} from 'node:zlib';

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
  browser_channel_unavailable: {title: 'The verifier cannot use this channel', body: 'The verifier has no active channel with this browser node. Keep your browser data and ask your expert to check the channel before paying.', side: 'wait'},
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

// A browser node stops when its page unloads, possibly with a payment in flight. When the node module sets
// data-keep-node="yes" on <html>, the page updates in place and tells the module with "receive-ready:updated".
const KEEP_NODE = `
const keep=()=>document.documentElement.dataset.keepNode==='yes';
let working=false;
async function update(url,options){
  if(working)return false;working=true;document.getElementById('app').setAttribute('aria-busy','true');
  try{
    const page=new DOMParser().parseFromString(await (await fetch(url,options)).text(),'text/html');
    const next=page.getElementById('app');
    if(!next)throw Error();
    document.getElementById('app').replaceWith(next);
    dispatchEvent(new Event('receive-ready:updated'));
    return true;
  }catch{
    document.getElementById('app').removeAttribute('aria-busy');
    alert('That did not go through. Keep this tab open and check the payment status before trying again.');
    return false;
  }finally{working=false}
}
window.receiveReady={update};
document.addEventListener('submit',e=>{
  if(!keep())return;
  const form=e.target,action=form.getAttribute('action');
  if(action==='/help'){form.target='_blank';return}
  e.preventDefault();
  update(action,{method:'POST',body:new URLSearchParams(new FormData(form))});
});
document.addEventListener('click',e=>{if(keep()&&e.target.closest('a[href="/"]')){e.preventDefault();update('/')}});`;

const NODE_LOADING = `
const nodeScript=document.getElementById('node-script'),loading=document.getElementById('node-loading');
nodeScript.addEventListener('load',()=>loading.remove());
nodeScript.addEventListener('error',()=>{loading.querySelector('p').textContent='The browser node did not load. Check your connection and reload, or use your own Fiber node.'});
`;

// Exchange the single-use invitation without putting it in the request URL.
const INVITE = `
const invite=new URLSearchParams(location.hash.slice(1)).get('invite');
if(invite){history.replaceState(null,'',location.pathname);const form=document.createElement('form'),field=document.createElement('input');form.method='post';form.action='/admit';field.type='hidden';field.name='invite';field.value=invite;form.append(field);document.body.append(form);form.submit()}`;

const STAGES = {1: 'create a test wallet', 2: 'add test money', 3: 'open a channel', 4: 'send and receive'};

const STYLE = `
:root{color-scheme:light dark;--bg:#f2f0ea;--card:#fff;--ink:#12111a;--soft:#5b586b;--line:#d9d6cc;--brand:#3a33f0;--on:#fff;--good:#0f7a55;--bad:#a8432b;--story:#2a22c9}
@media (prefers-color-scheme:dark){:root{--bg:#0e0d14;--card:#181722;--ink:#f3f1ea;--soft:#a9a6b8;--line:#2c2a3a;--brand:#9a94ff;--on:#0e0d14;--good:#4cc79a;--bad:#f0997f;--story:#1d1a52}}
*{box-sizing:border-box}[hidden]{display:none!important}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif}
main{min-height:100vh;min-height:100dvh;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
h1,h2,p{margin:0}h1{font-size:clamp(2rem,4.6vw,4.2rem);line-height:1.02;letter-spacing:-.02em;text-wrap:balance}h2{font-size:1.5rem;line-height:1.2}
.story{background:var(--story);color:#fff;padding:clamp(24px,5vw,72px);display:flex;flex-direction:column;justify-content:center;gap:clamp(16px,3vh,28px)}
.brand{font-weight:800}.brand span{opacity:.7;font-weight:500}.lede{font-size:clamp(1.05rem,1.6vw,1.35rem);opacity:.85;max-width:28ch}.story .small{color:#fff;opacity:.75;max-width:46ch}
.trade{display:flex;align-items:center;gap:clamp(10px,2vw,22px);flex-wrap:wrap}.trade div{border:1px solid rgba(255,255,255,.25);border-radius:16px;padding:12px 18px}.trade small{display:block;opacity:.75}.trade b{font-size:clamp(1.3rem,2.4vw,2rem)}.trade i{font-style:normal;font-size:1.6rem;opacity:.7}
.rail{list-style:none;margin:0;padding:0;display:grid;gap:8px;counter-reset:s}.rail li{counter-increment:s;display:flex;align-items:center;gap:12px;opacity:.55;font-weight:600}
.rail li::before{content:counter(s);display:grid;place-items:center;flex:none;width:28px;height:28px;border-radius:50%;border:1.5px solid currentColor;font-size:.85rem}
html[data-step="1"] .rail li:nth-child(1),html[data-step="2"] .rail li:nth-child(2),html[data-step="3"] .rail li:nth-child(3),html[data-step="4"] .rail li:nth-child(4),html:not([data-step]) .rail li:nth-child(1){opacity:1}
html[data-step="2"] .rail li:nth-child(-n+1)::before,html[data-step="3"] .rail li:nth-child(-n+2)::before,html[data-step="4"] .rail li:nth-child(-n+3)::before,.rail.done li::before{content:"\\2713";background:#4cc79a;border-color:#4cc79a;color:#0e0d14}.rail.done li{opacity:1}
html:has([data-check=verified]) .rail li{opacity:1}html:has([data-check=verified]) .rail li::before{content:"\\2713";background:#4cc79a;border-color:#4cc79a;color:#0e0d14}
.stage{padding:clamp(20px,5vw,72px);display:flex;flex-direction:column;justify-content:center;gap:14px;width:100%;max-width:620px;margin:0 auto}
#app,#node-mount{display:grid;gap:14px;min-width:0}#node-mount:empty{display:none}
section{background:var(--card);border:1px solid var(--line);border-radius:22px;padding:clamp(18px,2.4vw,30px);min-width:0;display:grid;gap:12px;justify-items:start;grid-template-columns:minmax(0,1fr)}
section div:not([hidden]){display:grid;gap:10px;justify-items:start;grid-template-columns:minmax(0,1fr);min-width:0;justify-self:stretch}
section>form,section>div,section>pre,section>details{justify-self:stretch}
h2 span{display:inline-block;margin-right:8px;color:var(--soft)}
.small,footer{color:var(--soft);font-size:.85rem}.status{font-weight:600}.status.done{color:var(--good)}a{color:var(--brand)}
.problem{border-color:var(--bad)}.problem h2{color:var(--bad)}.ok{border-color:var(--good)}.ok h2{color:var(--good)}
details{min-width:0}summary{cursor:pointer;min-height:44px;display:flex;align-items:center;color:var(--soft);font-weight:600}
.manual{border-top:1px solid var(--line)}.early{display:grid;gap:4px;justify-items:start}.early button{border:0;padding:0;min-height:44px;color:var(--brand);text-decoration:underline}.manual>section,.manual>form{margin:0 0 12px}
label{display:grid;gap:5px;margin:10px 0;font-weight:600}label.check{display:flex;gap:10px;align-items:center;min-height:44px}label.check input{width:20px;height:20px;flex:none}
input,textarea{width:100%;font:inherit;padding:12px;border-radius:12px;border:1px solid var(--line);background:transparent;color:inherit}
button{font:inherit;font-weight:700;min-height:48px;padding:10px 22px;border-radius:999px;border:1px solid var(--line);background:transparent;color:inherit;cursor:pointer}
button.main{width:100%;background:var(--brand);border-color:var(--brand);color:var(--on);font-size:1.1rem;justify-self:stretch;min-height:56px}
form button{margin-top:6px}button:disabled{opacity:.4;cursor:default}:focus-visible{outline:3px solid var(--brand);outline-offset:2px}
pre{margin:0;padding:12px;border:1px solid var(--line);border-radius:12px;white-space:pre-wrap;overflow-wrap:anywhere;font-size:.8rem;min-width:0}pre.address{width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.code{display:grid;gap:6px;justify-items:start}.code pre{justify-self:stretch}code,dd{overflow-wrap:anywhere}dd{margin:0 0 8px}dt{color:var(--soft);font-size:.85rem}
@media (max-width:860px){main{grid-template-columns:minmax(0,1fr);align-content:start}.story{padding:20px 16px;gap:12px}.lede{font-size:1rem}.stage{padding:16px;justify-content:flex-start}
.trade{gap:10px}.trade div{padding:6px 12px}.story>.small{display:none}
.rail{grid-template-columns:repeat(4,1fr);gap:4px}.rail li{flex-direction:column;gap:4px;font-size:.7rem;line-height:1.2;text-align:center;font-weight:600}}`;

/** Plain words for the native statuses verifier.observe() reports. */
const OUTBOUND = {
  Open: 'The verifier has not seen your payment yet.',
  Received: 'Your payment is arriving and has not settled yet.',
  Paid: 'The verifier received your payment.',
  Expired: 'This invoice expired before it was paid.',
  Cancelled: 'This invoice was cancelled.',
};
const INBOUND = {
  Created: 'The verifier has started the payment to your node.',
  Inflight: 'The payment to your node is on its way.',
  Success: 'The payment reached your node. The result is not recorded on your case yet.',
  Failed: 'The payment to your node failed. It will not be sent again.',
  Unknown: 'The verifier sent the payment to your node once and has no result for it yet. It will not be sent again.',
};

export function formatAmount(units, assetScript) {
  if (assetScript) return units + ' base units of the programme asset';
  const n = BigInt(units), whole = n / 100000000n, part = String(n % 100000000n).padStart(8, '0').replace(/0+$/, '');
  return whole + (part ? '.' + part : '') + ' CKB';
}

export function createApp({verifier, sponsor, settings, database, accessCode, origin, maxCases = 20, maxPerVisitor = 3, programme = 'the programme sponsor', browserNodeDir, browserNodeConnect = 'wss:', invitationFile, now = Date.now}) {
  if (!accessCode || accessCode.length < 12) throw Error('An access code of at least 12 characters is required');
  const db = new DatabaseSync(database);
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL');
  db.exec('CREATE TABLE IF NOT EXISTS visitors (id TEXT PRIMARY KEY, request_key TEXT, customer_key TEXT, terms TEXT, issued INTEGER NOT NULL DEFAULT 0, last_code TEXT, last_at INTEGER, receipt TEXT, handed INTEGER NOT NULL DEFAULT 0)');
  for (const name of ['handed', 'admitted', 'own']) if (!db.prepare('PRAGMA table_info(visitors)').all().some(column => column.name === name)) db.exec(`ALTER TABLE visitors ADD COLUMN ${name} INTEGER NOT NULL DEFAULT 0`);
  // The record for human testing: what was attempted and what came back, with times. No invoices, keys or request keys.
  db.exec('CREATE TABLE IF NOT EXISTS invitations (hash TEXT PRIMARY KEY, visitor TEXT NOT NULL)');
  db.exec('CREATE TABLE IF NOT EXISTS events (visitor TEXT NOT NULL, at INTEGER NOT NULL, action TEXT NOT NULL, result TEXT NOT NULL)');
  const secure = origin.startsWith('https://');
  const nodeRoot = browserNodeDir ? resolve(browserNodeDir) : null;
  if (nodeRoot) statSync(join(nodeRoot, 'receive-ready-node.js'));
  // The Fiber bundle is many megabytes. Compress it once and let the browser keep it, revalidating by content.
  const assets = new Map();
  function asset(file) {
    const {mtimeMs, size} = statSync(file);
    let entry = assets.get(file);
    if (entry?.mtimeMs !== mtimeMs || entry.size !== size) {
      const body = readFileSync(file);
      entry = {mtimeMs, size, body, etag: '"' + createHash('sha256').update(body).digest('base64url') + '"',
        br: promisify(brotliCompress)(body, {params: {[constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_SIZE_HINT]: body.length}})};
      entry.br.then(packed => { entry.packedSize = packed.length; }, () => {});
      assets.set(file, entry);
    }
    return entry;
  }
  if (nodeRoot) for (const name of readdirSync(nodeRoot)) if (/\.(m?js|wasm)$/.test(name)) asset(join(nodeRoot, name));
  const download = () => Math.max(1, Math.round([...assets.values()].reduce((sum, entry) => sum + (entry.packedSize ?? entry.size), 0) / 1e6));
  const busy = new Set();
  const get = id => db.prepare('SELECT * FROM visitors WHERE id=?').get(id);
  const note = (id, action, result) => db.prepare('INSERT INTO events VALUES(?,?,?,?)').run(id.slice(0, 12), now(), action, result);
  const outcome = (id, code) => db.prepare('UPDATE visitors SET last_code=?, last_at=? WHERE id=?').run(code, now(), id);

  // A browser that already started a check gave the code then, including before invitations were remembered.
  const isAdmitted = row => Boolean(row?.admitted || row?.issued);
  const admit = id => db.prepare('INSERT INTO visitors(id,admitted) VALUES(?,1) ON CONFLICT(id) DO UPDATE SET admitted=1').run(id);

  function claimInvitation(id, invite) {
    if (!invitationFile || !/^[A-Za-z0-9_-]{43}$/.test(invite)) return false;
    const hash = digest(invite);
    const expiresAt = JSON.parse(readFileSync(invitationFile, 'utf8'))[hash];
    if (!Number.isFinite(expiresAt) || expiresAt <= now()) return false;
    return db.prepare('INSERT OR IGNORE INTO invitations VALUES(?,?)').run(hash, id).changes > 0 ||
      db.prepare('SELECT visitor FROM invitations WHERE hash=?').get(hash)?.visitor === id;
  }

  function pilotFull() {
    return db.prepare('SELECT COALESCE(SUM(issued),0) AS n FROM visitors').get().n >= maxCases;
  }

  async function caseStatus(row) {
    if (!row?.request_key) return null;
    try { return await sponsor('handoff/status', {requestKey: row.request_key}); }
    catch (error) { return error.code === 'twillby_rejected_404' ? {accepted: false} : {unknown: true}; }
  }

  /** Read-only payment state from the verifier; undefined when this verifier cannot report it. */
  async function observe(row) {
    if (!verifier.observe || !row?.terms || row.receipt) return undefined;
    try {
      const state = await verifier.observe(row.request_key);
      return {
        outbound: state.outbound?.status,
        inbound: state.inbound?.status === 'NotStarted' ? null : state.inbound?.status,
        bound: Boolean(state.inbound?.hash),
        recorded: state.milestoneRecorded === true,
        caseRequired: state.caseRequired,
      };
    }
    catch (error) { return {error: error.code ?? 'operation_unavailable'}; }
  }

  // Only facts the customer can see on this page. No invoices, credentials or keys.
  function summary(row, terms, seen, stage) {
    return ['Receive-ready diagnostic', ...(stage ? ['Stuck at: ' + stage] : []), ...(row?.customer_key ? ['My node: ' + row.customer_key] : []),
      row?.last_code ? 'Last check: ' + row.last_code + ' at ' + new Date(row.last_at).toISOString() : 'No check run yet',
      ...(seen?.outbound ? ['My payment to the verifier: ' + seen.outbound] : []),
      ...(seen?.inbound ? ['Verifier payment to me: ' + seen.inbound] : []),
      'Asked to send: ' + formatAmount(settings.outboundAmount, terms?.udtTypeScript ?? settings.assetScript),
      'Asked to receive: ' + formatAmount(terms?.inboundAmount ?? settings.inboundAmount, terms?.udtTypeScript ?? settings.assetScript)].join('\n');
  }

  async function begin(id, form) {
    let row = get(id);
    if (!isAdmitted(row)) {
      if (!same(form.get('code') ?? '', accessCode)) return 'The access code is not right.';
      admit(id);
      row = get(id);
    }
    const pending = row?.request_key && !row.terms ? row.request_key : undefined;
    if (row?.terms && !row.receipt && !diagnose(row.last_code).fresh && !dead(await observe(row))) return 'You already have a check in progress.';
    if (!pending && (row?.issued ?? 0) >= maxPerVisitor) return 'You have used all the checks available to this browser. Ask the team for another.';
    if (!pending && pilotFull()) return 'All pilot places are used. Ask the team to open more.';
    const key = String(form.get('node') ?? '').trim().toLowerCase().replace(/^0x/, '');
    if (!/^(02|03)[0-9a-f]{64}$/.test(key)) return diagnose('independent_customer_node_required').body;
    try {
      const terms = await verifier.start(key, pending, {browser: form.get('own') === '0'});
      db.prepare('INSERT INTO visitors(id,request_key,customer_key,terms,issued,own,handed) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET request_key=excluded.request_key, customer_key=excluded.customer_key, terms=excluded.terms, own=excluded.own, issued=issued+excluded.issued, last_code=NULL, last_at=NULL, receipt=NULL, handed=excluded.handed')
        .run(id, terms.requestKey, key, JSON.stringify(terms), pending ? 0 : 1, form.get('own') === '1' ? 1 : 0, pending ? row.handed : 0);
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

  /** A check the verifier's own records show can no longer succeed. */
  function dead(seen) { return seen?.inbound === 'Failed' || (!seen?.inbound && ['Expired', 'Cancelled'].includes(seen?.outbound)); }

  function page(row, status, seen, notice, nonce) {
    const terms = row?.terms ? JSON.parse(row.terms) : null;
    const receipt = row?.receipt ? JSON.parse(row.receipt) : null;
    const problem = !receipt && row?.last_code ? diagnose(row.last_code) : null;
    const consent = details => `<details><summary>What would be shared</summary><pre tabindex="0">${esc(details)}</pre></details><label class="check"><input type="checkbox" name="share" value="yes">Share this summary with my expert</label>`;
    const copy = (label, value, mark = '') => `<div class="code"><pre tabindex="0"${mark ? ' ' + mark : ''}>${esc(value)}</pre><button type="button" data-copy="${esc(value)}">${esc(label)}</button></div>`;
    const admitted = isAdmitted(row);
    const codeField = admitted ? '' : '<label>Invitation code<input name="code" type="password" required autocomplete="off"></label>';
    const startForm = `<form method="post" action="/start"><label>Your node's public key<input name="node" required autocomplete="off" spellcheck="false" placeholder="02… or 03…"></label><input type="hidden" name="own" value="1">${codeField}<button class="main">${row?.request_key ? 'Start a new check' : 'Start'}</button></form>`;
    // With a built-in node, people running their own node are the exception: everything manual is folded away for everyone else.
    const folded = (title, content, open) => nodeRoot ? `<details class="manual"${open ? ' open' : ''}><summary>${title}</summary>${content}</details>` : content;
    const amount = (value, script) => value === undefined ? 'a small amount' : formatAmount(value, script);
    let body, check = 'none';
    const loader = nodeRoot && !receipt;
    if (!terms) {
      const invite = nodeRoot && !admitted ? `<section class="card"><h2>You need an invitation</h2><p>Open your invite link, or enter its code.</p><form method="post" action="/admit">${codeField}<button class="main">Continue</button></form></section>` : '';
      // A new tab, so the wallet in this one keeps running while the expert helps.
      const early = admitted && verifier.prepare
        ? `<form class="early" data-help method="post" action="/help" target="_blank"><input type="hidden" name="step" value="1">${row?.handed ? '' : consent(summary(row, null, null))}<button>${row?.handed ? 'Open my case' : 'Stuck? Get free expert help'}</button><p class="small">${esc(programme)} pays.</p></form>` : '';
      body = nodeRoot ? `${invite}${early}${folded('Use my own Fiber node instead', `<p class="small">A Pudge node you run, with a funded, ready channel.</p>${startForm}`)}`
        : `<section class="card"><h2>Start your check</h2><p>You need a Pudge testnet Fiber node with a funded, ready channel.</p>${startForm}</section>${early}`;
    } else if (receipt) {
      let proof = {};
      try { proof = JSON.parse(receipt.evidence); } catch { /* shown without details */ }
      const money = value => value === undefined ? undefined : formatAmount(value, proof.assetScript);
      const facts = [
        ['Twillby case', receipt.case_id], ['Verification record', receipt.event_id], ['Recorded', receipt.observed_at],
        ['Network', proof.network], ['Your node', proof.receivingNode], ['Verifier node', proof.verifierNode],
        ['Invoice you were asked to pay', proof.outboundHash], ['Its status at the verifier', proof.outboundStatus],
        ['Payment to your node', proof.inboundHash], ['Its status', proof.inboundStatus],
        ['Amount your node received', money(proof.inboundAmount)], ['Routing fee paid by the verifier', money(proof.inboundFee)],
      ].filter(([, value]) => value !== undefined);
      check = 'verified';
      body = `<section class="ok"><h2>Verified: your node received our payment</h2><p>Both payments settled on ${esc(new Date(receipt.observed_at).toUTCString())}.</p>
<form method="post" action="/help"><button class="main">See my case in Twillby</button></form>
<details><summary>Payment evidence</summary><p class="small">Fiber does not show a recipient which node paid it, so the first result shows that the invoice was paid, not who paid it.</p><dl>${facts.map(([name, value]) => `<dt>${name}</dt><dd>${esc(value)}</dd>`).join('')}</dl>${copy('Copy evidence', facts.map(([name, value]) => name + ': ' + value).join('\n'))}</details></section>`;
    } else {
      const accepted = status?.accepted;
      const needsCase = seen?.caseRequired !== false;
      const observed = Boolean(verifier.observe);
      const final = problem?.fresh || dead(seen);
      const paid = seen?.outbound === 'Paid';
      // With an authoritative status, ask for the receiving invoice only once our payment is confirmed and nothing has been sent yet.
      const askInvoice = !observed || (paid && !seen.inbound);
      // An invoice the verifier already holds can be checked again without pasting it a second time.
      const recheck = seen?.inbound || seen?.bound || seen?.recorded || ['payment_pending', 'awaiting_expert_delivery'].includes(row.last_code);
      check = final ? 'final' : 'open';
      let step = 0;
      const heading = text => `<h2><span>${++step}</span>${text}</h2>`;
      const invoiceCall = JSON.stringify({id: 1, jsonrpc: '2.0', method: 'new_invoice', params: [{amount: '0x' + BigInt(terms.inboundAmount).toString(16), currency: 'Fibt', description: terms.inboundDescription, expiry: '0x' + Number(settings.invoiceSeconds).toString(16), hash_algorithm: 'sha256', payment_preimage: '0x<64 random hex characters>', ...(terms.udtTypeScript ? {udt_type_script: terms.udtTypeScript} : {})}]}, null, 2);
      const details = summary(row, terms, seen);
      // Consent can only be asked before the case text is first sent; Twillby keeps that first text.
      const canShare = verifier.acceptsDetails === true && !row.handed && !accepted;
      const sending = formatAmount(settings.outboundAmount, terms.udtTypeScript), receiving = formatAmount(terms.inboundAmount, terms.udtTypeScript);
      const statusLine = !observed ? '' : seen.error
        ? `<p class="status" role="status">We cannot read the payment status right now. Nothing has changed. <a href="/">Try again</a>.</p>`
        : `<p class="status${paid ? ' done' : ''}" role="status">${esc(OUTBOUND[seen.outbound] ?? 'Payment status: ' + seen.outbound)}${paid ? '' : ' <a href="/">Check payment status</a>'}</p>`;
      const inboundLine = seen?.inbound ? `<p class="status" role="status">${esc(INBOUND[seen.inbound] ?? 'Payment status: ' + seen.inbound)}</p>` : '';
      const receive = askInvoice
        ? `<p>Create an invoice on your node for exactly <b>${esc(receiving)}</b> with exactly this description:</p>${copy('Copy description', terms.inboundDescription)}<details><summary>The request for your node's RPC</summary>${copy('Copy request', invoiceCall)}</details>
<form method="post" action="/verify"><label>Your invoice<textarea name="invoice" rows="4" spellcheck="false" placeholder="fibt…" required></textarea></label><button class="main">Verify both payments</button></form>`
        : seen.inbound ? '' : '<p class="small">This opens once the verifier has received your payment.</p>';
      const byHand = `<section>${heading('Check your node is ready')}<p>Your node is <code>${esc(short(row.customer_key))}</code>. We cannot see inside it. Confirm that its wallet is funded and that <code>list_channels</code> shows a channel in <code>ChannelReady</code>.</p></section>
<section>${heading('Send a payment')}<p>Pay this invoice of <b>${esc(sending)}</b> from your node.</p>${paid ? '' : copy('Copy invoice', terms.outboundInvoice, 'data-outbound-invoice')}</section>
<section data-inbound-amount="${esc(terms.inboundAmount)}" data-inbound-description="${esc(terms.inboundDescription)}" data-asset-script="${esc(terms.udtTypeScript ? JSON.stringify(terms.udtTypeScript) : '')}">${heading('Receive a payment')}${receive}</section>`;
      body = `${problem ? `<section class="problem" role="alert"><h2>${esc(problem.title)}</h2><p>${esc(problem.body)}</p><p class="small">${problem.side === 'team' ? 'This one is ours to fix.' : problem.side === 'wait' ? 'No action needed yet.' : ''} Code: <code>${esc(row.last_code)}</code></p></section>` : ''}
${final ? `<section class="problem"><h2>Start a new check</h2><p>${seen?.inbound === 'Failed' ? INBOUND.Failed : dead(seen) ? esc(OUTBOUND[seen.outbound]) : 'This check cannot succeed any more.'} Fix the cause first.</p>${folded('Use my own Fiber node instead', startForm, Boolean(row.own))}</section>` : `${needsCase ? `<section${accepted ? '' : ' data-case="needed"'}><h2>Open your case</h2><p>${status?.unknown ? 'We could not reach Twillby to read your case. Try again shortly.' : accepted ? 'Your case is open.' : 'Your result is recorded on a case. Opening it is free and needs no account.'}</p>${accepted || canShare ? '' : '<p class="small">Asking for help later uses the same case.</p>'}<form method="post" action="/help">${canShare ? consent(details) : ''}<button${accepted ? '' : ' class="main"'}>${accepted ? 'Open my case' : 'Open my case in Twillby'}</button></form></section>` : ''}
<section><h2>Your check</h2><p><b>You send ${esc(sending)}</b></p>${statusLine}<p><b>You receive ${esc(receiving)}</b></p>${inboundLine || (observed && !paid ? '<p class="small">Starts after your payment arrives.</p>' : '')}${recheck ? '<form method="post" action="/verify" data-recheck><button>Check again</button></form>' : ''}</section>
${folded('Do the steps by hand (own node)', byHand, Boolean(row.own))}`}
<section class="help" data-help><h2>Stuck?</h2><p>${esc(programme)} pays an expert to help you. You pay nothing.</p>${canShare && !needsCase ? '' : '<details><summary>Copy a summary for the expert</summary><p class="small">No secrets in it.</p>' + copy('Copy summary', details) + '</details>'}<form method="post" action="/help">${canShare && !needsCase ? consent(details) : ''}<button>Get expert help</button></form></section>`;
    }
    const state = `<div hidden data-check="${check}" data-admitted="${admitted ? 1 : 0}" data-node="${esc(row?.customer_key ?? '')}" data-sending="${esc(amount(settings.outboundAmount, terms?.udtTypeScript ?? settings.assetScript))}" data-receiving="${esc(amount(terms?.inboundAmount ?? settings.inboundAmount, terms?.udtTypeScript ?? settings.assetScript))}" data-sponsor="${esc(programme)}"></div>`;
    const paid = receipt ? ' done' : '';
    const out = amount(settings.outboundAmount, terms?.udtTypeScript ?? settings.assetScript);
    const back = amount(terms?.inboundAmount ?? settings.inboundAmount, terms?.udtTypeScript ?? settings.assetScript);
    // Say "more" only when this deployment really sends back more than it takes.
    const sent = settings.outboundAmount, returned = terms?.inboundAmount ?? settings.inboundAmount;
    const gain = sent === undefined || returned === undefined ? undefined : BigInt(returned) - BigInt(sent);
    const lede = `${gain === undefined || gain < 0n ? 'Send a little, receive a little back.' : gain === 0n ? 'Send a little, get the same amount back.' : 'Send a little, get more back.'} Both arrive and you are ready.`;
    const rail = nodeRoot ? `<ol class="rail${paid}" aria-label="Steps"><li>Create a test wallet</li><li>Add free test money</li><li>Open a channel</li><li>Send and receive</li></ol>` : '';
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Receive-ready</title><style nonce="${nonce}">${STYLE}</style></head><body><main>
<header class="story"><p class="brand">Receive-ready <span>by Twillby</span></p><h1>Can your wallet get paid?</h1><p class="lede">${lede}</p>
<div class="trade"><div><small>You send</small><b>${esc(out)}</b></div><i aria-hidden="true">&#8644;</i><div><small>You get back</small><b>${esc(back)}</b></div></div>
${rail}<p class="small">Free test money on Fiber&#39;s Pudge testnet. About 20 minutes, mostly waiting. Stuck? ${esc(programme)} pays for expert help.</p></header>
<div class="stage">${loader ? `<section id="node-loading" class="card" role="status"><h2>Getting things ready</h2><p>Downloading your wallet, about ${download()} MB. Keep this tab open.</p></section>` : ''}<div id="node-mount"></div>
<div id="app">${state}${notice ? `<section class="problem" role="alert" data-notice><p>${esc(notice)}</p></section>` : ''}${body}</div>
<footer>A pass proves these two test payments settled. It does not show who paid, or guarantee other amounts.</footer></div></main>
${loader ? '<script type="module" id="node-script" src="/node/receive-ready-node.js"></script>' : ''}<script nonce="${nonce}">${INVITE}${loader ? NODE_LOADING : ''}document.addEventListener('click',e=>{const b=e.target.closest('[data-copy]');if(b)navigator.clipboard.writeText(b.dataset.copy).then(()=>{b.textContent='Copied'},()=>{b.textContent='Select and copy the text'})})${nodeRoot ? KEEP_NODE : ''}</script></body></html>`;
  }

  return createServer(async (request, response) => {
    const nonce = randomBytes(18).toString('base64');
    // A browser Fiber node needs cross-origin isolation, WebAssembly, workers and its peer connection.
    const scripts = nodeRoot ? ` 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self' ${browserNodeConnect}` : '';
    const headers = {
      ...(nodeRoot ? {'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin'} : {}),
      'content-security-policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'${scripts}; form-action 'self' https: http://127.0.0.1:*; frame-ancestors 'none'; base-uri 'none'`,
      'cache-control': 'no-store', 'referrer-policy': 'same-origin', 'x-content-type-options': 'nosniff',
    };
    const send = (status, type, text, extra = {}) => { response.writeHead(status, {...headers, 'content-type': type, ...extra}); response.end(text); };
    const path = new URL(request.url, origin).pathname;
    if (path === '/health') return send(200, 'application/json', '{"ok":true}');
    const cookie = /(?:^|;\s*)rr=([a-f0-9]{64})/.exec(request.headers.cookie ?? '')?.[1];
    const token = cookie ?? randomBytes(32).toString('hex');
    const id = digest(token);
    const setCookie = cookie ? {} : {'set-cookie': `rr=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${secure ? '; Secure' : ''}`};
    const show = async (status, notice) => { const row = get(id); send(status, 'text/html; charset=utf-8', page(row, row?.receipt ? null : await caseStatus(row), await observe(row), notice, nonce), setCookie); };
    try {
      if (request.method === 'GET' && path === '/') return await show(200);
      if (request.method === 'GET' && nodeRoot && /^\/node(\/[A-Za-z0-9_-][\w.-]*)+$/.test(path)) {
        const type = path.endsWith('.js') || path.endsWith('.mjs') ? 'text/javascript' : path.endsWith('.wasm') ? 'application/wasm' : null;
        let file;
        try { if (type) file = asset(join(nodeRoot, path.slice(6))); } catch { /* not found */ }
        if (!file) return send(404, 'text/plain', 'Not found');
        const caching = {'cache-control': 'private, no-cache', etag: file.etag, vary: 'accept-encoding'};
        if (request.headers['if-none-match']?.replace(/^W\//, '') === file.etag) { response.writeHead(304, {...headers, ...caching}); return response.end(); }
        const packed = /\bbr\b/.test(request.headers['accept-encoding'] ?? '');
        return send(200, type, packed ? await file.br : file.body, packed ? {...caching, 'content-encoding': 'br'} : caching);
      }
      if (request.method !== 'POST' || !['/admit', '/start', '/verify', '/help'].includes(path)) return send(404, 'text/plain', 'Not found');
      if (request.headers.origin !== origin) return send(403, 'text/plain', 'Cross-site request refused');
      let raw = '';
      for await (const chunk of request) { raw += chunk; if (raw.length > 12_000) return send(413, 'text/plain', 'Too large'); }
      const form = new URLSearchParams(raw);
      if (busy.has(id)) return await show(409, 'Your last request is still running.');
      busy.add(id);
      try {
        if (path === '/admit') {
          const allowed = form.has('invite')
            ? claimInvitation(id, form.get('invite'))
            : same(form.get('code') ?? '', accessCode);
          if (!allowed) return await show(400, 'That invitation is invalid, expired or already used.');
          admit(id); note(id, 'admit', 'ok');
        }
        else if (path === '/start') { const problem = await begin(id, form); if (problem) return await show(400, problem); }
        else {
          let row = get(id);
          if (!isAdmitted(row)) return await show(403, 'Open your invitation first.');
          if (path === '/help' && !row.request_key && verifier.prepare) {
            if (pilotFull()) return await show(400, 'All pilot places are used. Ask the team to open more.');
            const requestKey = verifier.prepare();
            db.prepare('UPDATE visitors SET request_key=?, issued=issued+1 WHERE id=?').run(requestKey, id);
            row = get(id);
          }
          if (!row.request_key || (path === '/verify' && !row.terms)) return await show(400, 'Start your check first.');
          if (path === '/verify') { const problem = await verify(id, row, form); if (problem) return await show(429, problem); }
          else {
            try {
              const share = verifier.acceptsDetails === true && !row.handed && form.get('share') === 'yes';
              const link = share
                ? await verifier.handoff(row.request_key, {details: summary(row, row.terms ? JSON.parse(row.terms) : null, await observe(row), STAGES[form.get('step')])})
                : await verifier.handoff(row.request_key);
              db.prepare('UPDATE visitors SET handed=1 WHERE id=?').run(id);
              note(id, 'help', share ? 'opened_with_summary' : 'opened');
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
    browserNodeDir: config.browserNodeDir, browserNodeConnect: config.browserNodeConnect,
    invitationFile: config.invitationFile,
  }).listen(port, '127.0.0.1', () => console.log('Receive-ready listening on ' + port));
}
