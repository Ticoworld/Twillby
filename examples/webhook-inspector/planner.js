export function inspectDeliveries(trace) {
  if (!Array.isArray(trace) || !trace.length || trace.length > 1000) throw Error('Enter a JSON array of 1 to 1,000 deliveries.');
  const fingerprints = new Map();
  const revisions = new Map();
  const findings = [];
  for (const [index, delivery] of trace.entries()) {
    if (!delivery || !['id', 'sku', 'type'].every(key => typeof delivery[key] === 'string' && delivery[key].trim()) ||
        !Number.isSafeInteger(delivery.revision) || delivery.revision < 0 ||
        !Number.isSafeInteger(delivery.quantity) || delivery.quantity < 0) {
      throw Error('Delivery ' + (index + 1) + ' needs an ID, SKU, event type, nonnegative integer revision and quantity.');
    }
    const {id, sku, type, revision, quantity} = delivery;
    const fingerprint = JSON.stringify([sku, type, revision, quantity]);
    const prior = fingerprints.get(id);
    const position = 'Delivery ' + (index + 1) + ' (' + id + ')';
    if (prior) {
      findings.push(position + (prior.fingerprint === fingerprint
        ? ' repeats delivery ' + prior.position + '. Reuse the first processing result.'
        : ' reuses the ID from delivery ' + prior.position + ' with different data. Quarantine it and check the sender.'));
      continue;
    }
    fingerprints.set(id, {fingerprint, position: index + 1});
    if (type !== 'stock.updated') {
      findings.push(position + ' has type ' + type + '. Exclude it from inventory writes.');
      continue;
    }
    const previous = revisions.get(sku);
    if (previous !== undefined && revision <= previous) {
      findings.push(position + ' has revision ' + revision + ' after revision ' + previous + ' for ' + sku +
        '. Prevent this write with a per-SKU revision check.');
      continue;
    }
    if (previous !== undefined && revision > previous + 1) {
      findings.push(position + ' skips revisions for ' + sku + '. Check whether those deliveries are delayed or missing.');
    }
    revisions.set(sku, revision);
  }
  return findings;
}

if (typeof document !== 'undefined') {
  const panel = document.querySelector('#inspector');
  const form = panel.querySelector('form');
  const findings = document.querySelector('#findings');
  const error = document.querySelector('#error');
  document.querySelector('#sample').addEventListener('click', () => {
    form.elements.deliveries.value = JSON.stringify([
      {id:'evt-2',sku:'A',type:'stock.updated',revision:2,quantity:7},
      {id:'evt-2',sku:'A',type:'stock.updated',revision:2,quantity:7},
      {id:'evt-1',sku:'A',type:'stock.updated',revision:1,quantity:4},
      {id:'evt-2',sku:'A',type:'stock.updated',revision:2,quantity:9},
    ], null, 2);
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    findings.replaceChildren();
    error.textContent = '';
    try {
      const result = inspectDeliveries(JSON.parse(form.elements.deliveries.value));
      for (const finding of result.length ? result : ['No retry, revision or event-type issues found in this trace.']) {
        const item = document.createElement('li');
        item.textContent = finding;
        findings.append(item);
      }
    } catch (failure) {
      error.textContent = failure instanceof SyntaxError ? 'Enter a valid JSON array.' : failure.message;
    }
  });
  const purchase = new URLSearchParams(location.hash.slice(1)).get('purchase');
  if (purchase) {
    history.replaceState(null, '', location.pathname);
    const status = document.querySelector('#receipt-status');
    status.textContent = 'Checking the settled receipt…';
    fetch('/api/redeem', {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({purchase}),
    }).then(async response => {
      if (!response.ok) throw Error('Receipt unavailable');
      const receipt = await response.json();
      document.querySelector('#resource-title').textContent = receipt.title;
      document.querySelector('#resource').textContent = receipt.markdown;
      panel.hidden = false;
      status.textContent = 'Payment verified.';
    }).catch(() => {
      status.textContent = 'Payment could not be verified. Return from the original Twillby receipt for a fresh link.';
    });
  }
}
