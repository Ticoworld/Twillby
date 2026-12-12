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
const pollScript = `(function(){function tick(){fetch('/repair/status',{credentials:'same-origin'}).then(function(r){return r.ok?r.json():null}).then(function(d){if(!d)return;
document.getElementById('rv').textContent=d.verified;document.getElementById('rp').textContent=d.paid;
if(d.done){document.getElementById('rs').textContent='';return}
setTimeout(tick,3000)}).catch(function(){setTimeout(tick,6000)})}
setTimeout(tick,3000)})();`;
export const repairStatusBody = (ok, review) => ({...statusLines(ok, review), done: ['settled', 'unpaid'].includes(review)});

const SCOPE = ['North finishes at 12 (old snapshot and catalog update ignored)', 'South finishes at 25 (same event ID, different warehouse)', 'Reordered replay finishes at Ridge North 10, Ridge South 25 and Grove North 8', 'Retrying each entire batch adds zero inventory writes', 'Configuration keeps stock and delivery receipts scoped to their source'];
const LOCS = [{id: 'north', name: 'North', truth: 12}, {id: 'south', name: 'South', truth: 25}];
const chip = (group, value, label, on, type = 'checkbox') => `<label class="rl-opt"><input type="${type}" ${type === 'radio' ? 'name="revision"' : ''} data-g="${group}" value="${value}"${on ? ' checked' : ''}><span>${label}</span></label>`;

function shownPolicy(raw) {
  try {
    const p = JSON.parse(raw);
    if (p && Array.isArray(p.inventoryKey) && Array.isArray(p.receiptKey) && Array.isArray(p.eventTypes) && ['arrival', 'increasing'].includes(p.revision)) return p;
  } catch {}
  return initialPolicy;
}

export function repairPage({raw = JSON.stringify(initialPolicy, null, 2), result, notice, progress, nonce}) {
  const outcome = progress?.verified_at;
  const review = progress?.product_review_status;
  const live = !!nonce && !['settled', 'unpaid'].includes(review);
  const fixed = result?.passed === true || !!outcome;
  // Coming back to a case Relay has already verified: Relay does not keep the verified configuration, so say so and show only what the record proves.
  const restored = fixed && !result;
  const when = outcome ? new Date(outcome) : null;
  const whenText = when && !Number.isNaN(when.getTime()) ? when.toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : 'earlier';
  const policy = shownPolicy(raw);
  const steps = repairSteps(baseline, policy);
  const pill = review === 'settled' ? ['good', 'Fixed, verified and paid'] : fixed ? ['good', 'Fix verified'] : ['bad', 'Shoppers see the wrong stock'];
  const has = (g, v) => policy[g].includes(v);
  const status = statusLines(outcome, review);
  const checks = result ? result.checks.map(c => `<li class="${c.passed ? 'ok' : 'bad'}"><span class="ic" aria-hidden="true">${c.passed ? '✓' : '✕'}</span><span><strong>${c.passed ? 'Pass' : 'Fail'}</strong> · ${esc(c.name)}</span></li>`).join('')
    : SCOPE.map(n => restored ? `<li class="ok"><span class="ic" aria-hidden="true">✓</span><span><strong>Pass</strong> · ${esc(n)}</span></li>` : `<li><span class="ic" aria-hidden="true">○</span><span>${esc(n)}</span></li>`).join('');
  const verdict = restored ? ['good', 'Relay verified the repair on ' + whenText + '.'] : !result ? ['', 'Not run yet. Replay and verify to see where you stand.'] : result.passed ? ['good', 'Relay verified the repair.'] : ['bad', 'Not ready: ' + result.checks.filter(c => !c.passed).length + ' of ' + result.checks.length + ' checks fail.'];
  const policyJs = `var cfg=document.getElementById('config'),bd=document.getElementById('builder');bd.hidden=false;
function read(){var p={inventoryKey:[],receiptKey:[],eventTypes:[],revision:'arrival'};bd.querySelectorAll('input[type=checkbox]:checked').forEach(function(i){p[i.dataset.g].push(i.value)});var r=bd.querySelector('input[type=radio]:checked');if(r)p.revision=r.value;return p}
function ok(p){return p&&p.inventoryKey&&p.inventoryKey.length&&p.receiptKey&&p.receiptKey.length&&p.eventTypes&&p.eventTypes.length&&(p.revision==='arrival'||p.revision==='increasing')}
function apply(p){bd.querySelectorAll('input[type=checkbox]').forEach(function(i){i.checked=(p[i.dataset.g]||[]).indexOf(i.value)>=0});bd.querySelectorAll('input[type=radio]').forEach(function(i){i.checked=i.value===p.revision})}
function live(p){relayPreview(p);var e=document.querySelector('[data-live]');if(e)e.textContent=relayImpact(steps[steps.length-1].shelf)}
bd.addEventListener('change',function(){var p=read();cfg.value=JSON.stringify(p,null,2);if(ok(p))live(p)});
cfg.addEventListener('input',function(){try{var p=JSON.parse(cfg.value);if(ok(p)){apply(p);live(p)}}catch(e){}});`;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Inventory cutover | Relay sandbox</title><style>${pageCss}${theatreCss}</style>
<body><div class="rl"><div class="rl-top"><span class="rl-mark">${markSvg}Relay</span><span class="rl-store">Ridge Outfitters</span><span class="rl-pill ${pill[0]}">${pill[1]}</span></div>
<p class="rl-kick">Repair a multi-warehouse inventory cutover</p><h1>Inventory sync broke after the warehouse cutover</h1>
<p class="rl-impact" data-live>${esc(restored ? 'Resolved. Relay verified a repair for this case on ' + whenText + '. The replay below is the original incident; the configuration that was verified is not kept on this page.' : impact(LOCS, steps[steps.length - 1].shelf, 'pairs of BOOT-41'))}</p>
${theatre({locs: LOCS, steps, rows: baseline, unit: 'pairs of BOOT-41', nonce, kind: 'repair', policyJs: nonce ? policyJs : ''})}
<div class="rl-lane"><div><form class="rl-card" action="/repair" method="post"><h2><span class="rl-n">1</span>Fix it yourself</h2>
<p class="rl-sub">Choose how Relay reads deliveries. The storefront above changes as you choose.</p>
${notice && !result ? `<p class="rl-err" role="status">${esc(notice)}</p>` : ''}
<div id="builder" hidden>
<fieldset class="rl-group"><legend>Keep one stock record for each</legend><div class="rl-opts">${chip('inventoryKey', 'shop', 'Shop', has('inventoryKey', 'shop'))}${chip('inventoryKey', 'warehouse', 'Warehouse', has('inventoryKey', 'warehouse'))}${chip('inventoryKey', 'sku', 'Product', has('inventoryKey', 'sku'))}</div></fieldset>
<fieldset class="rl-group"><legend>A delivery is a repeat when these match</legend><div class="rl-opts">${chip('receiptKey', 'shop', 'Shop', has('receiptKey', 'shop'))}${chip('receiptKey', 'warehouse', 'Warehouse', has('receiptKey', 'warehouse'))}${chip('receiptKey', 'id', 'Delivery number', has('receiptKey', 'id'))}${chip('receiptKey', 'sku', 'Product', has('receiptKey', 'sku'))}</div></fieldset>
<fieldset class="rl-group"><legend>Accept</legend><div class="rl-opts">${chip('eventTypes', 'inventory.snapshot', 'Stock snapshots', has('eventTypes', 'inventory.snapshot'))}${chip('eventTypes', 'catalog.updated', 'Catalog changes', has('eventTypes', 'catalog.updated'))}</div></fieldset>
<fieldset class="rl-group"><legend>Apply a delivery</legend><div class="rl-opts">${chip('revision', 'arrival', 'In the order it arrives', policy.revision === 'arrival', 'radio')}${chip('revision', 'increasing', 'Only if it is newer', policy.revision === 'increasing', 'radio')}</div></fieldset></div>
<div class="rl-json"><label for="config">Consumer configuration (JSON)</label>
<textarea id="config" name="configuration" maxlength="1200" spellcheck="false" required>${esc(raw)}</textarea><small>Paste a configuration from your expert here, or build one above. Relay also replays out-of-order and repeated deliveries before it verifies.</small></div>
<button class="rl-go">Replay and verify</button></form></div>
<div><section class="rl-card"><h2><span class="rl-n">2</span>Or bring in an expert</h2>
<p class="rl-sub">An independent expert traces the deliveries, sends a configuration patch and a checklist. Relay pays. You pay nothing and need no wallet.</p>
<form action="/help" method="post"><button class="hot">Open sponsored expert help in Twillby</button></form>
<div class="rl-st" aria-live="polite"><p id="rv">${status.verified}</p><p id="rp">${status.paid}</p></div>
<p class="rl-note"><span id="rs">${live ? 'This page checks automatically.' : ''}</span> <a href="/repair">Refresh review status</a></p></section>
<section class="rl-card"><h2><span class="rl-n">3</span>What Relay checks</h2>
<ul class="rl-checks">${checks}</ul><p class="rl-verdict ${verdict[0]}" role="status">${esc(verdict[1])}</p>${notice && result ? `<p class="rl-note">${esc(notice)}</p>` : ''}</section></div></div>
<p class="rl-foot"><a href="/">Back to the Relay sandbox</a></p></div>
${nonce ? `<script nonce="${nonce}">${pollScript}</script>` : ''}
</body></html>`;
}
