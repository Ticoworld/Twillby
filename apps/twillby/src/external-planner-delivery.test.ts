import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { externalPlanner } from './external-planner-delivery.js';
import { plannerReturn,plannerChallenge } from './planner-return.js';

test('external planner releases only the selected paid Pudge resource', async () => {
  const id = 'a0000000-0000-4000-8000-000000000000';
  const resourceId = 'b0000000-0000-4000-8000-000000000000';
  const planner = {origin:'https://planner.example',offerId:id,resourceId,key:Buffer.alloc(32,7)};
  const challenge=plannerChallenge(), paymentHash='0x'+'aa'.repeat(32);
  const makeToken=(challenge:string,now?:number)=>new URL(plannerReturn(planner,{challenge,unitId:id,offerId:id,resourceId,paymentHash},now)).hash.slice('#purchase='.length);
  let calls = 0;
  const receipt = {
    state: 'Paid', paymentHash, destination: 'provider', amount: '150000', currency: 'Fibt',
    delivery: { resourceId, title: 'Planning kit', markdown: 'A worked example' },
    evidence: { pendingCount: 0 },
  };
  const server = externalPlanner({ assets: '.', planner, checkout:new URL('https://twillby.getmatterkeep.com/app'), destination: receipt.destination, amount: receipt.amount,
    async inspectReceipt(requested) { assert.equal(requested, id); calls++; return receipt; },
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const request = (purchase: string, cookie = challenge) => fetch(`http://127.0.0.1:${address.port}/api/redeem`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', origin:planner.origin, cookie:'__Host-planner='+cookie }, body: JSON.stringify({ purchase }),
    });
    assert.equal((await request('untrusted.md')).status, 403);
    assert.equal((await request(makeToken(plannerChallenge()))).status, 403);
    assert.equal((await request(makeToken(challenge,Date.now()-91_000))).status, 403);
    assert.equal(calls, 0);
    const token = makeToken(challenge);
    const paid = await request(token);
    assert.equal(paid.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await paid.json(), { title: receipt.delivery.title, markdown: receipt.delivery.markdown });
    receipt.state = 'Received';
    assert.equal((await request(token)).status, 404);
    receipt.state = 'Paid';
    receipt.delivery.resourceId = id;
    assert.equal((await request(token)).status, 404);
  } finally {
    server.close();
  }
});
