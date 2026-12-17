import {theatre,theatreCss,pageCss,repairSteps,impact,esc,markSvg} from './theatre.mjs';
const dimensions = ['shop', 'warehouse', 'sku'];
const initialPolicy = {
  inventoryKey: ['sku'],
  receiptKey: ['id'],
  eventTypes: ['inventory.snapshot', 'catalog.updated'],
  revision: 'arrival',
};

export const repairIssue = [
  'Inventory sync broke after the warehouse cutover.',
  'North and South both stock BOOT-41. A North retry rolled stock back, a South delivery was ignored, and a later catalog event changed live inventory.',
  'Review the trace and propose a JSON consumer configuration that keeps each shop, warehouse and SKU independent, handles retries and applies inventory snapshots only. Relay will replay to verify the patch.',
].join('\n');

export const startingConfiguration = () => JSON.stringify(initialPolicy);

export const repairEvidence =
  'Relay sandbox inventory cutover v2 passed initial and reordered warehouse replays, source isolation and full retry checks.';

const escape = value => String(value).replace(/[&<>"']/g, ch =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));

function event(id, warehouse, revision, quantity, shop = 'ridge', type = 'inventory.snapshot') {
  return {id, shop, warehouse, sku:'BOOT-41', revision, quantity, type};
}

export const baseline = [
  event('105', 'north', 5, 12),
  event('105', 'south', 3, 25),
  event('104', 'north', 4, 18),
  event('105', 'north', 5, 12),
  event('106', 'north', 6, 99, 'ridge', 'catalog.updated'),
];
const secondShop = [
  event('105', 'north', 1, 8, 'grove'),
  event('106', 'north', 6, 10),
];

function distinctSelection(value, allowed) {
  return Array.isArray(value) && value.length > 0 && new Set(value).size === value.length &&
    value.every(item => allowed.includes(item));
}

export function verifyRepair(raw) {
  let policy;
  try { policy = JSON.parse(raw); } catch { throw Error('Enter a valid JSON configuration.'); }
  if (!policy || typeof policy !== 'object' || Object.keys(policy).length !== 4 ||
      !distinctSelection(policy.inventoryKey, dimensions) ||
      !distinctSelection(policy.receiptKey, ['shop', 'warehouse', 'id', 'sku']) ||
      !distinctSelection(policy.eventTypes, ['inventory.snapshot', 'catalog.updated']) ||
      !['arrival', 'increasing'].includes(policy.revision)) {
    throw Error('Use the four configuration fields and values listed below.');
  }

  function replay(stream) {
    const inventory = new Map();
    const receipts = new Set();
    const receivedBy = fields => row => JSON.stringify(fields.map(field => row[field]));
    const inventoryKey = receivedBy(policy.inventoryKey);
    const receiptKey = receivedBy(policy.receiptKey);
    let writes = 0;
    function consume(rows) {
      for (const row of rows) {
        if (!policy.eventTypes.includes(row.type)) continue;
        const receipt = receiptKey(row);
        if (receipts.has(receipt)) continue;
        receipts.add(receipt);
        const location = inventoryKey(row);
        if (policy.revision === 'increasing' && (inventory.get(location)?.revision ?? 0) >= row.revision) continue;
        inventory.set(location, row);
        writes++;
      }
    }
    consume(stream);
    const writesBeforeRetry = writes;
    consume(stream);
    return {
      stock: (shop, warehouse) => [...inventory.values()].find(row => row.shop === shop && row.warehouse === warehouse)?.quantity,
      size: inventory.size,
      extraWrites: writes - writesBeforeRetry,
    };
  }

  const current = replay(baseline);
  const reordered = replay([baseline[1], secondShop[0], secondShop[1], baseline[4], baseline[0], baseline[2], baseline[3]]);
  const checks = [
    {name:'North finishes at 12 (old snapshot and catalog update ignored)', passed:current.stock('ridge', 'north') === 12},
    {name:'South finishes at 25 (same event ID, different warehouse)', passed:current.stock('ridge', 'south') === 25},
    {name:'Reordered replay finishes at Ridge North 10, Ridge South 25 and Grove North 8',
      passed:reordered.stock('ridge', 'north') === 10 && reordered.stock('ridge', 'south') === 25 &&
        reordered.stock('grove', 'north') === 8 && reordered.size === 3},
    {name:'Retrying each entire batch adds zero inventory writes', passed:current.extraWrites === 0 && reordered.extraWrites === 0},
  ];
  const inventoryUsesAllDimensions = dimensions.every(field => policy.inventoryKey.includes(field));
  const receiptUsesSource = ['shop', 'warehouse', 'id'].every(field => policy.receiptKey.includes(field));
  checks.push({name:'Configuration keeps stock and delivery receipts scoped to their source',
    passed:inventoryUsesAllDimensions && receiptUsesSource});
  return {passed:checks.every(check => check.passed), checks, north:current.stock('ridge', 'north'), south:current.stock('ridge', 'south')};
}

const lines = {
  verified: ok => ok ? 'Relay verified the repair and Twillby recorded the outcome.' : 'Awaiting an accepted verification from Relay.',
  paid: review => review === 'settled' ? 'Twillby reports a settled payment for this case.'
    : review === 'settling' ? 'Relay verified the repair. Twillby is settling the expert’s payment.'
    : review === 'unpaid' ? 'The review ended without payment. Nothing was paid.'
    : review === 'cancelling' ? 'The review was cancelled. Twillby is releasing the held funds.'
    : review === 'paid_without_verification' ? 'Twillby reports payment without recorded product approval. Contact the sponsor.'
    : 'Twillby has not reported a settled payment.',
};
const statusLines = (ok, review) => ({verified: lines.verified(ok), paid: lines.paid(review)});
const pollScript = `(function(){function tick(){fetch('/repair/status',{credentials:'same-origin'}).then(function(r){if(!r.ok)throw Error('Status unavailable');return r.json()}).then(function(d){
document.getElementById('rv').textContent=d.verified;document.getElementById('rp').textContent=d.paid;document.getElementById('rx').textContent=d.expenditure?'Reconciled sponsor expenditure: '+d.expenditure:'';
if(d.done){document.getElementById('rs').textContent='';return}
setTimeout(tick,3000)}).catch(function(){setTimeout(tick,6000)})}
setTimeout(tick,3000)})();`;
export const repairStatusBody = (ok, review) => ({...statusLines(ok, review), done: ['settled', 'unpaid'].includes(review)});

const SCOPE = ['North finishes at 12 (old snapshot and catalog update ignored)', 'South finishes at 25 (same event ID, different warehouse)', 'Reordered replay finishes at Ridge North 10, Ridge South 25 and Grove North 8', 'Retrying each entire batch adds zero inventory writes', 'Configuration keeps stock and delivery receipts scoped to their source'];
const LOCS = [{id: 'north', name: 'North', truth: 12}, {id: 'south', name: 'South', truth: 25}];
const chip = (group, value, label, on, type = 'checkbox') => `<label class="rl-opt"><input type="${type}" ${type === 'radio' ? 'name="revision"' : ''} data-g="${group}" value="${value}"${on ? ' checked' : ''}><span>${label}</span></label>`;

// Plain wording for the page only; the recorded evidence keeps the original check names.
const PLAIN = {
  [SCOPE[0]]: 'North shows 12: late and non-stock messages are ignored',
  [SCOPE[1]]: 'South shows 25: it is not mistaken for North',
  [SCOPE[2]]: 'Still correct when deliveries arrive out of order',
  [SCOPE[3]]: 'Sending everything again changes nothing',
  [SCOPE[4]]: 'Each shop and warehouse is tracked separately',
};
const flowCss = `.rl-track{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;list-style:none;margin:18px 0;padding:0}
.rl-track li{padding:10px 12px;border-radius:14px;background:#fff;border:1px solid var(--line);font-weight:700;font-size:14px;color:var(--mute)}
.rl-track li.now{border:2px solid var(--ink);color:var(--ink)}.rl-track li.done{background:var(--okbg);border-color:transparent;color:var(--ok)}
.rl-flow{max-width:760px;margin:16px auto 0;display:grid;gap:14px}.rl-flow .rl-card{margin:0}
.rl-flow .rl-card.now{border:2px solid var(--ink)}
.rl-flow button,.rl-flow .rl-go{width:100%}
.rl-flow button.quiet{background:#fff;color:var(--ink);border:1.5px solid #c9c2b0}
.rl-flow details{margin-top:12px}.rl-flow summary{cursor:pointer;font-weight:600;color:var(--mute)}
@media (max-width:560px){.rl-track{grid-template-columns:1fr}}`;

function shownPolicy(raw) {
  try {
    const p = JSON.parse(raw);
    if (p && Array.isArray(p.inventoryKey) && Array.isArray(p.receiptKey) && Array.isArray(p.eventTypes) && ['arrival', 'increasing'].includes(p.revision)) return p;
  } catch {}
  return initialPolicy;
}

export function repairPage({raw = JSON.stringify(initialPolicy, null, 2), result, notice, progress, nonce, expenditure, receipt, restored = false}) {
  const outcome = progress?.verified_at;
  const review = progress?.product_review_status;
  const live = !!nonce && !['settled', 'unpaid'].includes(review);
  const historicalOnly = !!outcome && !result;
  const policy = shownPolicy(raw);
  const steps = repairSteps(baseline, policy);
  const fixed = result?.passed === true || !!outcome;
  const pill = review === 'settled' ? ['good', 'Fixed, verified and paid'] : fixed ? ['good', 'Fix verified'] : ['bad', 'Shoppers see the wrong stock'];
  const has = (g, v) => policy[g].includes(v);
  const status = statusLines(outcome, review);
  const checks = result ? result.checks.map(c => `<li class="${c.passed ? 'ok' : 'bad'}"><span class="ic" aria-hidden="true">${c.passed ? '✓' : '✕'}</span><span><strong>${c.passed ? 'Pass' : 'Fail'}</strong> · ${esc(PLAIN[c.name] ?? c.name)}</span></li>`).join('')
    : SCOPE.map(n => `<li><span class="ic" aria-hidden="true">○</span><span>${esc(PLAIN[n])}</span></li>`).join('');
  // 1 ask the expert, 2 apply their fix, 3 verified; only the current step gets a primary button.
  // Step 2 opens only when the expert's answer exists (or the customer already replayed), never just because Twillby was opened.
  const stage = outcome || review === 'settled' ? 3 : ['awaiting_verification', 'settling'].includes(review) || result ? 2 : 1;
  const asked = review === 'awaiting_delivery';
  const track = ['Ask the expert', 'Apply their fix', 'Relay verifies and pays'].map((label, i) => {
    const state = stage === 3 ? 'done' : i + 1 < stage ? 'done' : i + 1 === stage ? 'now' : '';
    return `<li class="${state}"${state === 'now' ? ' aria-current="step"' : ''}>${state === 'done' ? '✓' : i + 1 + '.'} ${label}</li>`;
  }).join('');
  const verdict = historicalOnly ? ['good', 'Relay verified the repair earlier in this case. The original configuration and check details are unavailable.'] : restored ? ['good', 'Showing the configuration and check results from the verified replay.'] : !result ? ['', 'Not run yet. Replay and verify to see where you stand.'] : result.passed ? ['good', 'Relay verified the repair.'] : ['bad', 'Not ready: ' + result.checks.filter(c => !c.passed).length + ' of ' + result.checks.length + ' checks fail.'];
  const policyJs = `var cfg=document.getElementById('config'),bd=document.getElementById('builder');bd.hidden=false;
function read(){var p={inventoryKey:[],receiptKey:[],eventTypes:[],revision:'arrival'};bd.querySelectorAll('input[type=checkbox]:checked').forEach(function(i){p[i.dataset.g].push(i.value)});var r=bd.querySelector('input[type=radio]:checked');if(r)p.revision=r.value;return p}
function ok(p){return p&&['inventoryKey','receiptKey','eventTypes'].every(function(k){return Array.isArray(p[k])&&p[k].length&&p[k].every(function(v){return typeof v==='string'})})&&(p.revision==='arrival'||p.revision==='increasing')}
function apply(p){bd.querySelectorAll('input[type=checkbox]').forEach(function(i){i.checked=(p[i.dataset.g]||[]).indexOf(i.value)>=0});bd.querySelectorAll('input[type=radio]').forEach(function(i){i.checked=i.value===p.revision})}
function live(p){relayPreview(p);var e=document.querySelector('[data-live]');if(e)e.textContent=relayImpact(steps[steps.length-1].shelf)}
bd.addEventListener('change',function(){var p=read();cfg.value=JSON.stringify(p,null,2);if(ok(p))live(p)});
cfg.addEventListener('input',function(){try{var p=JSON.parse(cfg.value);if(ok(p)){apply(p);live(p)}}catch(e){}});
var paste=document.getElementById('paste-config'),pasteStatus=document.getElementById('paste-status');
if(navigator.clipboard&&typeof navigator.clipboard.readText==='function'){
  paste.hidden=false;
  paste.addEventListener('click',async function(){
    var before=cfg.value,text;
    paste.disabled=true;
    pasteStatus.textContent='';
    try{
      text=(await navigator.clipboard.readText()).trim();
    }catch{
      pasteStatus.textContent='Clipboard access is unavailable. Paste directly into Configuration.';
      cfg.focus();
      return;
    }finally{
      paste.disabled=false;
    }
    try{
      if(!text||text.length>cfg.maxLength||!ok(JSON.parse(text)))throw new Error();
    }catch{
      pasteStatus.textContent='Copy the complete configuration from Twillby, then try again.';
      return;
    }
    if(cfg.value!==before){
      pasteStatus.textContent='Configuration changed while the clipboard was open. Try Paste fix again.';
      return;
    }
    cfg.value=text;
    cfg.dispatchEvent(new Event('input',{bubbles:true}));
    pasteStatus.textContent='Fix pasted. Review it, then choose Replay and verify.';
  });
}`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Inventory cutover | Relay sandbox</title><style>${pageCss}${theatreCss}${flowCss}</style>
<body><div class="rl"><div class="rl-top"><span class="rl-mark">${markSvg}Relay</span><span class="rl-store">Ridge Outfitters</span><span class="rl-pill ${pill[0]}">${pill[1]}</span></div>
<p class="rl-kick">Repair a multi-warehouse inventory cutover</p><h1>Inventory sync broke after the warehouse cutover</h1>
<p class="rl-sub">Two warehouses now sell the same product, so this is a harder case than the sandbox. Relay pays an expert, and only if their fix passes. You pay nothing.</p>
<ol class="rl-track">${track}</ol>
${historicalOnly ? '' : `<p class="rl-impact" data-live>${esc(impact(LOCS, steps[steps.length - 1].shelf, 'pairs of BOOT-41'))}</p>`}
<div class="rl-flow">
<section class="rl-card${stage === 1 ? ' now' : ''}"><h2><span class="rl-n">1</span>Ask the expert</h2>
<p class="rl-sub">${stage > 1 ? 'Your expert’s answer is waiting in Twillby. Copy the configuration they send.' : asked ? 'The expert is working on it. Their answer appears in Twillby, and this page updates.' : 'Press the button, request the review in Twillby, then come back here.'}</p>
<form action="/help" method="post"><button class="${stage === 1 && !asked ? 'hot' : 'quiet'}">${stage === 1 && !asked ? 'Ask an expert, paid by Relay' : 'Open my review in Twillby'}</button></form></section>
${historicalOnly ? '' : `<form class="rl-card${stage === 2 ? ' now' : ''}" action="/repair" method="post"><h2><span class="rl-n">2</span>Apply their fix</h2>
<p class="rl-sub">Copy your expert’s configuration in Twillby. Use Paste fix or paste into Configuration, then choose Replay and verify.</p>
${notice && !result ? `<p class="rl-err" role="status">${esc(notice)}</p>` : ''}
<div class="rl-json"><label for="config">Configuration</label>
<textarea id="config" name="configuration" maxlength="1200" spellcheck="false" required>${esc(raw)}</textarea></div>
<button class="quiet" id="paste-config" type="button" hidden>Paste fix</button>
<p id="paste-status" class="rl-note" role="status"></p>
<button class="rl-go${stage === 2 ? '' : ' quiet'}" type="submit">Replay and verify</button>
<details><summary>Or build the fix yourself</summary>
<div id="builder" hidden>
<fieldset class="rl-group"><legend>Keep one stock record for each</legend><div class="rl-opts">${chip('inventoryKey', 'shop', 'Shop', has('inventoryKey', 'shop'))}${chip('inventoryKey', 'warehouse', 'Warehouse', has('inventoryKey', 'warehouse'))}${chip('inventoryKey', 'sku', 'Product', has('inventoryKey', 'sku'))}</div></fieldset>
<fieldset class="rl-group"><legend>A delivery is a repeat when these match</legend><div class="rl-opts">${chip('receiptKey', 'shop', 'Shop', has('receiptKey', 'shop'))}${chip('receiptKey', 'warehouse', 'Warehouse', has('receiptKey', 'warehouse'))}${chip('receiptKey', 'id', 'Delivery number', has('receiptKey', 'id'))}${chip('receiptKey', 'sku', 'Product', has('receiptKey', 'sku'))}</div></fieldset>
<fieldset class="rl-group"><legend>Accept</legend><div class="rl-opts">${chip('eventTypes', 'inventory.snapshot', 'Stock snapshots', has('eventTypes', 'inventory.snapshot'))}${chip('eventTypes', 'catalog.updated', 'Catalog changes', has('eventTypes', 'catalog.updated'))}</div></fieldset>
<fieldset class="rl-group"><legend>Apply a delivery</legend><div class="rl-opts">${chip('revision', 'arrival', 'In the order it arrives', policy.revision === 'arrival', 'radio')}${chip('revision', 'increasing', 'Only if it is newer', policy.revision === 'increasing', 'radio')}</div></fieldset></div></details></form>`}
<section class="rl-card${stage === 3 ? ' now' : ''}"${stage === 3 ? ' style="order:-1"' : ''}><h2><span class="rl-n">3</span>Relay verifies and pays</h2>
<p class="rl-verdict ${verdict[0]}" role="status">${esc(verdict[1])}</p>${notice && result ? `<p class="rl-note">${esc(notice)}</p>` : ''}
${historicalOnly ? '' : `<ul class="rl-checks">${checks}</ul>`}
<div class="rl-st" aria-live="polite"><p id="rv">${status.verified}</p><p id="rp">${status.paid}</p><p id="rx">${expenditure ? esc("Reconciled sponsor expenditure: " + expenditure) : ""}</p></div>
<p class="rl-note"><span id="rs">${live ? 'This page checks automatically.' : ''}</span> <a href="/repair">Refresh review status</a>${receipt ? ' · <a href="/receipt" download>Download outcome receipt (JSON)</a>' : ''}</p></section></div>
${historicalOnly ? '' : theatre({locs: LOCS, steps, rows: baseline, unit: 'pairs of BOOT-41', nonce, kind: 'repair', policyJs: nonce ? policyJs : ''})}
<p class="rl-foot"><a href="/">Back to the Relay sandbox</a></p></div>
${nonce ? `<script nonce="${nonce}">${pollScript}</script>` : ''}
</body></html>`;
}
