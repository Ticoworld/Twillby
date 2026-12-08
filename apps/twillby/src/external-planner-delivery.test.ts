import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { externalPlanner } from './external-planner-delivery.js';

test('external planner releases only the selected paid Pudge resource', async () => {
  const id = 'a0000000-0000-4000-8000-000000000000';
  const resourceId = 'b0000000-0000-4000-8000-000000000000';
  let calls = 0;
  const receipt = {
    state: 'Paid', destination: 'provider', amount: '150000', currency: 'Fibt',
    delivery: { resourceId, title: 'Planning kit', markdown: 'A worked example' },
    evidence: { pendingCount: 0 },
  };
  const server = externalPlanner({ assets: '.', resourceId, destination: receipt.destination, amount: receipt.amount,
    async inspectReceipt(requested) { assert.equal(requested, id); calls++; return receipt; },
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const request = (filename: string) => fetch(`http://127.0.0.1:${address.port}/api/redeem`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ filename }),
    });
    assert.equal((await request('untrusted.md')).status, 400);
    assert.equal(calls, 0);
    const filename = `twillby-${id}.md`;
    const paid = await request(filename);
    assert.equal(paid.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await paid.json(), { title: receipt.delivery.title, markdown: receipt.delivery.markdown });
    receipt.state = 'Received';
    assert.equal((await request(filename)).status, 404);
    receipt.state = 'Paid';
    receipt.delivery.resourceId = id;
    assert.equal((await request(filename)).status, 404);
  } finally {
    server.close();
  }
});
