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

const baseline = [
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
export function repairPage({raw = JSON.stringify(initialPolicy, null, 2), result, notice, progress, nonce}) {
  const outcome = progress?.verified_at;
  const review = progress?.product_review_status;
  const live = !!nonce && !['settled','unpaid'].includes(review);
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Inventory cutover | Relay sandbox</title><style>
body{margin:0;background:#eff5f5;color:#153741;font:16px/1.55 system-ui,sans-serif}main{max-width:52rem;margin:auto;padding:2rem 1rem}section{background:white;border:1px solid #c7d9db;border-radius:12px;padding:1.25rem;margin:1rem 0}h1,h2{line-height:1.2}table{border-collapse:collapse;width:100%;text-align:left}th,td{padding:.25rem .5rem;border-bottom:1px solid #d6e4e4}th{background:#f1f7f7}.table{overflow-x:auto}textarea{box-sizing:border-box;width:100%;min-height:14rem;padding:.7rem;border:1px solid #78989b;border-radius:6px;font:1rem ui-monospace,monospace}button{font:inherit;font-weight:650;background:#005d65;color:white;border:0;border-radius:6px;padding:.55rem .85rem;cursor:pointer}a{color:#075f69}.status{padding:.8rem;border-left:4px solid #005d65;background:#e2f1f0}code{overflow-wrap:anywhere}
</style><main><header><p>Relay sandbox</p><h1>Repair a multi-warehouse inventory cutover</h1>
<p>Ridge expects 12 pairs of BOOT-41 at North and 25 at South. The current consumer mixes warehouse stock, skips valid deliveries and accepts a catalog update as inventory. Replay the incident to see which checks fail.</p></header>
<section><h2>Incident trace</h2><div class="table"><table><thead><tr><th>Delivery</th><th>Warehouse</th><th>Event</th><th>Revision</th><th>Quantity</th></tr></thead><tbody>
${baseline.map(row => `<tr><td>${row.id}</td><td>${row.warehouse}</td><td>${row.type}</td><td>${row.revision}</td><td>${row.quantity}</td></tr>`).join('')}
</tbody></table></div><p>Delivery IDs are unique within a shop and warehouse. Revision numbers apply to the stock record in that location. The replay also tests an out-of-order batch containing a second shop and repeats both batches to detect extra writes.</p>
<form action="/help" method="post"><button>Open sponsored expert help in Twillby</button></form>
<p>Relay covers the test-network payment. You can replay and repair on your own or ask an expert for a diagnosis, a configuration patch, and a checklist to confirm the cutover. No wallet is required.</p></section>
<section><h2>Test the consumer configuration</h2><p>Set <code>inventoryKey</code> from <code>shop</code>, <code>warehouse</code> and <code>sku</code>. Set <code>receiptKey</code> from those fields and <code>id</code>. Choose which <code>eventTypes</code> update inventory and set <code>revision</code> to <code>arrival</code> or <code>increasing</code>.</p>
<form action="/repair" method="post"><label for="config"><strong>Consumer configuration (JSON)</strong></label>
<textarea id="config" name="configuration" maxlength="1200" spellcheck="false" required>${escape(raw)}</textarea><button>Replay and verify</button></form>
${notice ? `<p class="status" role="status">${escape(notice)}</p>` : ''}
${result ? `<p>Ridge North <strong>${result.north ?? 'missing'}</strong> · Ridge South <strong>${result.south ?? 'missing'}</strong></p><ul>${result.checks.map(check => `<li><strong>${check.passed ? 'Pass' : 'Fail'}</strong> · ${check.name}</li>`).join('')}</ul>` : ''}
</section>
<section><h2>Sponsored review status</h2><div aria-live="polite"><p id="rv">${statusLines(outcome, review).verified}</p>
<p id="rp">${statusLines(outcome, review).paid}</p></div>
<p><small id="rs">${live ? 'This page checks automatically.' : ''}</small> <a href="/repair">Refresh review status</a></p></section><p><a href="/">Back to the Relay sandbox</a></p>
${nonce ? `<script nonce="${nonce}">${pollScript}</script>` : ''}
</main></html>`;
}
