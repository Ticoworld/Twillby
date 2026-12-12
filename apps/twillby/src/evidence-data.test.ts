import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {consumerPath} from './consumer-routes.js';
import {CLASSES, HUMAN, MULTIHOP, OPEN_ITEMS, OUTCOMES, PAYMENTS, RECONCILIATIONS} from './ui/evidence-data.js';

test('every payment record names its source, class, date and either a full hash or an ending', () => {
  for (const p of PAYMENTS) {
    assert.ok(p.src.doc.startsWith('docs/') && p.src.section, p.service);
    assert.ok(p.cls in CLASSES && p.cls !== 'sample' && p.cls !== 'human');
    assert.match(p.date, /^(\d{4}-\d{2}-\d{2}|Date not recorded)$/);
    assert.ok(p.hash ? /^0x[0-9a-f]{64}$/.test(p.hash) : /^[0-9a-f]{8}$/.test(p.hashEnd ?? ''), p.service + ' needs a hash or an 8 character ending');
    if (p.hash) assert.equal(p.hashEnd, undefined);
  }
});

test('no record carries a credential, an email address or a customer identifier', () => {
  const text = JSON.stringify([PAYMENTS, RECONCILIATIONS, OUTCOMES, MULTIHOP, HUMAN, OPEN_ITEMS]);
  assert.doesNotMatch(text, /[\w.+-]+@[\w-]+\.[\w.]+/);
  assert.doesNotMatch(text, /secret|password|private key|bearer |sk_|token=/i);
  assert.doesNotMatch(text, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/, 'no case, agreement or account UUIDs');
});

test('the routed experiment is never presented as production commerce, and human validation is not claimed', () => {
  assert.match(MULTIHOP.followThrough, /public Twillby deployment/i);
  assert.match(HUMAN.recorded, /No independent human validation/);
  assert.ok(PAYMENTS.every(p => p.hash !== MULTIHOP.success.hash));
  assert.ok(PAYMENTS.some(p => p.cls === 'public' && p.service === 'Routed inventory reliability guide' && p.fee === '1,000 SUSD base units'));
});

test('the tour and evidence entry points are served paths on a deployment that allowlists routes', () => {
  const tour = readFileSync(new URL('./ui/tour.tsx', import.meta.url), 'utf8');
  const paths = [...tour.matchAll(/path: '([^']+)'/g)].map(m => m[1]);
  assert.equal(paths.length, 4);
  for (const p of paths) assert.match(new URL(p, 'https://x.test').pathname, consumerPath, p + ' must be served by the app');
  assert.match('/', /^\/$/);
});
