import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {referenceApp} from './server.mjs';

test('public trial bounds issuance and preserves isolated scoped cases across restart', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'relay-trial-'));
  const origin = 'https://relay.example.test';
  const twillby = 'https://twillby.example.test';
  const trialSecret = 't'.repeat(43);
  const privateCode = 'p'.repeat(43);
  const config = {
    origin, twillby, sponsorSecret: 's'.repeat(43), cookieKey: 'k'.repeat(43),
    accessCodes: [privateCode], publicTrial: {
      secret: trialSecret, directory, slots: 4, slotsPerAddress: 2,
      caseCapShannons: '110000', aggregateCapShannons: '440000', endsAt: new Date(Date.now() + 60_000).toISOString(),
    },
  };
  const cases = new Map();
  const receipt = {accepted:true,case_id:'first-case',spent_shannons:'100000',paid_agreements:1,verified_at:'2026-12-11T12:00:00.000Z',time_to_milestone_seconds:42,cost_per_verified_milestone_shannons:'100000'};
  let receiptKey;
  const fetchLocal = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(options.headers.authorization, 'Bearer ' + trialSecret);
    const body = JSON.parse(options.body);
    if (url.endsWith('/handoff/status')) {
      return cases.has(body.requestKey) ? Response.json(body.requestKey===receiptKey?receipt:{accepted: true}) : new Response(null, {status: 404});
    }
    assert.equal(url, twillby + '/api/sponsor-integrations/session');
    const previous = cases.get(body.requestKey);
    if (previous) assert.equal(previous, body.subject);
    cases.set(body.requestKey, body.subject);
    return Response.json({url: twillby + '/app/sponsored#handoff=' + 'a'.repeat(43)});
  };
  let server;
  async function start() {
    server = referenceApp(config).listen(0, '127.0.0.1');
    await once(server, 'listening');
  }
  async function stop() {
    if (server?.listening) {
      server.close();
      await once(server, 'close');
    }
  }
  const request = (path, address, cookie, requestOrigin = origin, body = '') => fetchLocal(
    'http://127.0.0.1:' + server.address().port + path,
    {method: 'POST', redirect: 'manual', headers: {
      origin: requestOrigin, 'cf-connecting-ip': address, ...(cookie ? {cookie} : {}),
    }, body: path === '/access' ? new URLSearchParams({code: privateCode}) : body},
  );
  const cookie = response => response.headers.get('set-cookie')?.split(';')[0];

  try {
    assert.throws(() => referenceApp({...config, publicTrial: {...config.publicTrial, aggregateCapShannons: '439999'}}),
      /Invalid public trial configuration/);
    await start();
    assert.equal((await request('/trial', '192.0.2.1', null, twillby)).status, 403);
    const first = await request('/trial', '192.0.2.1');
    assert.equal(first.status, 303);
    assert.ok(cookie(first));
    const shared = await request('/trial', '192.0.2.1');
    assert.equal(shared.status, 303);
    assert.notEqual(cookie(first), cookie(shared));
    const refused = await request('/trial', '192.0.2.1');
    assert.equal(refused.status, 409);
    assert.match(await refused.text(), /You already have a trial[\s\S]*Continue your trial[\s\S]*Nothing was charged[\s\S]*Back to the Relay sandbox/);
    const entry = await fetchLocal('http://127.0.0.1:' + server.address().port + '/', {headers: {'cf-connecting-ip': '192.0.2.9'}});
    const html = await entry.text();
    assert.match(html, /places left/); assert.match(html, /no monetary value/); assert.match(html, /\/\?evidence"/); assert.match(html, /<details class="pass"><summary>Were you given an invitation code?/);
    assert.equal(refused.status, 409);

    assert.equal((await request('/trial', '192.0.2.1')).status, 429);
    const second = await request('/trial', '192.0.2.2');
    assert.equal(second.status, 303);
    assert.notEqual(cookie(first), cookie(second));
    const fourth = await request('/trial', '192.0.2.4');
    assert.equal(fourth.status, 303);
    const resumed = await request('/trial', '192.0.2.4', null, origin, 'continue=1');
    assert.equal(resumed.status, 303);
    assert.equal(cookie(resumed), cookie(fourth));
    const stranger = await request('/trial', '192.0.2.8', null, origin, 'continue=1');
    assert.equal(stranger.status, 409);
    assert.match(await stranger.text(), /No trial found/);
    const full = await request('/trial', '192.0.2.3');
    assert.equal(full.status, 409);
    assert.match(await full.text(), /All trial places are taken/);
    const handoff = await request('/help', '192.0.2.1', cookie(first));
    assert.equal(handoff.status, 303);
    assert.match(handoff.headers.get('location'), /\/app\/sponsored#handoff=/);
    assert.equal((await request('/help', '192.0.2.2', cookie(second))).status, 303);
    assert.equal(cases.size, 2);
    assert.equal(new Set(cases.values()).size, 2);
    [receiptKey]=cases.keys();
    const getReceipt = cookie => fetchLocal('http://127.0.0.1:'+server.address().port+'/receipt',{headers:cookie?{cookie}:{}});
    assert.equal((await getReceipt()).status,404);
    assert.equal((await getReceipt(cookie(second))).status,404);
    const download=await getReceipt(cookie(first));
    assert.match(download.headers.get('content-disposition'),/attachment/);
    const row=await download.json();
    assert.equal(row.caseId,receipt.case_id);
    assert.equal(row.spentShannons,'100000');
    assert.equal(row.costPerVerifiedOutcomeShannons,'100000');
    await stop();
    await start();
    assert.equal((await request('/trial', '192.0.2.3')).status, 409);
    assert.equal((await request('/help', '192.0.2.1', cookie(first))).status, 303);
    assert.equal(cases.size, 2);
    assert.ok(cookie(await request('/access', '192.0.2.3')));
  } finally {
    await stop();
    globalThis.fetch = fetchLocal;
    await rm(directory, {force: true, recursive: true});
  }
});


test('practice awards only a passing replay and resumes the same qualifying participant', async () => {
  const directory=await mkdtemp(join(tmpdir(),'relay-practice-'));
  const origin='https://practice.example.test', twillby='https://twillby.example.test';
  const secret='v'.repeat(43), cycleId='d3aa0be6-ac66-4c8d-b417-6644768b8c0e';
  const events=new Map();
  const request=globalThis.fetch;
  globalThis.fetch=async (url,options) => {
    assert.equal(options.headers.authorization,'Bearer '+secret);
    const input=JSON.parse(options.body);
    assert.equal(input.cycleId,cycleId);
    if(url.endsWith('/events')){
      assert.equal(input.activity,'inventory.replay.verified');
      if(events.has(input.subject))assert.equal(events.get(input.subject),input.eventId);
      events.set(input.subject,input.eventId);
    }
    if(url.endsWith('/handoff')){
      assert.ok(events.has(input.subject));
      return Response.json({url:twillby+'/app/sponsored#handoff='+'b'.repeat(43)});
    }
    const unlocked=events.has(input.subject);
    return Response.json({state:unlocked?'unlocked':'earning',progress:Number(unlocked),threshold:1});
  };
  const server=referenceApp({origin,twillby,sponsorSecret:'s'.repeat(43),cookieKey:'c'.repeat(43),accessCodes:['a'.repeat(43)],
    practiceCampaign:{cycleId},publicTrial:{secret,directory,slots:2,caseCapShannons:'100000',aggregateCapShannons:'200000',
      endsAt:new Date(Date.now()+60_000).toISOString()}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  const post=(path,cookie,body)=>request(base+path,{method:'POST',redirect:'manual',
    headers:{origin,...(cookie?{cookie}:{})},body});
  try {
    const landing=await (await request(base+'/')).text();
    assert.doesNotMatch(landing,/trial has ended/,'an open practice trial must never read as ended');
    assert.match(landing,/Join the practice business/);
    const join=await post('/trial');
    assert.equal(join.status,303);
    const session=join.headers.get('set-cookie').split(';')[0];
    const verify=(deduplicate,ordering,eventFilter)=>post('/verify',session,new URLSearchParams({deduplicate,ordering,eventFilter}));
    await verify('none','arrival','all');
    assert.equal(events.size,0);
    assert.match(await (await verify('event','revision','updates')).text(),/Use benefit in Twillby/);
    await verify('event','revision','updates');
    assert.equal(events.size,1);
    assert.match(await (await request(base+'/resume',{headers:{cookie:session}})).text(),/Use benefit in Twillby/);
    const handoff=await post('/help',session);
    assert.equal(handoff.status,303);
    assert.match(handoff.headers.get('location'),/\/app\/sponsored#handoff=/);
  } finally {
    server.close();
    await once(server,'close');
    globalThis.fetch=request;
    await rm(directory,{recursive:true,force:true});
  }
});


test('private cutover verifies a real policy patch with stable, delivery-gated observations', async () => {
  const origin = 'https://relay.example.test';
  const twillby = 'https://twillby.example.test';
  const secret = 'r'.repeat(43), code = 'q'.repeat(43);
  const config = {origin, twillby, sponsorSecret:'s'.repeat(43), cookieKey:'k'.repeat(43),
    accessCodes:['a'.repeat(43)], sponsoredSessions:true, qualification:{repair:true, code, secret}};
  const fetchLocal = globalThis.fetch;
  let requestKey, savedEvidence, delivered = false, verified = false, paid = false, canReadStatus = true;
  const events = [];
  globalThis.fetch = async (url, {body:raw, headers}) => {
    const body = JSON.parse(raw);
    assert.equal(headers.authorization, 'Bearer ' + secret);
    if (url.endsWith('/handoff/status')) {
      if (!canReadStatus) return new Response(null, {status:503});
      return requestKey ? Response.json({case_id:'repair-case', accepted:true, paid_agreements:1, product_review_status:paid?'settled':'settling',
        verification_evidence:savedEvidence,spent_shannons:paid?'1000001':'0',settlement_asset:{symbol:'SUSD',decimals:8},verified_at:verified ? '2026-12-12T10:00:00Z' : null}) : new Response(null, {status:404});
    }
    if (url.endsWith('/session')) {
      requestKey = body.requestKey;
      assert.match(body.issue, /after the warehouse cutover/);
      assert.match(body.issue, /Relay replay result/);
      return Response.json({url:twillby + '/app/sponsored#handoff=' + 'g'.repeat(43)});
    }
    assert.match(url, /\/handoff\/milestone$/);
    assert.equal(body.caseId, 'repair-case');
    assert.equal(body.requestKey, requestKey);
    assert.equal(body.purpose, 'product_review');
    assert.match(body.evidence, /reordered warehouse replays|reordered replay/);
    events.push(body);
    if (!delivered) return Response.json({error:'Product review is awaiting delivery'}, {status:409});
    verified = true;
    savedEvidence = body.evidence;
    return Response.json({observed_at:'2026-12-12T10:00:00Z'});
  };
  const good = {inventoryKey:['shop','warehouse','sku'],receiptKey:['shop','warehouse','id'],
    eventTypes:['inventory.snapshot'], revision:'increasing'};
  const server = referenceApp(config).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const local = 'http://127.0.0.1:' + server.address().port;
  let cookie;
  const request = (path, values) => fetchLocal(local + path, {redirect:'manual',
    headers:{origin,...(cookie ? {cookie} : {})}, ...(values ? {method:'POST',body:new URLSearchParams(values)} : {})});
  const repair = value => request('/repair',{configuration:JSON.stringify(value)});
  try {
    assert.equal((await request('/repair')).status,404);
    assert.equal((await request('/receipt?case=repair-case')).status,404);
    const access = await request('/access',{code});
    assert.equal(access.status,303);
    assert.equal(access.headers.get('location'),'/repair');
    cookie = access.headers.get('set-cookie').split(';')[0];
    assert.equal((await request('/resume')).headers.get('location'),'/repair');
    assert.match(await (await request('/repair')).text(), /Repair a multi-warehouse inventory cutover/);

    const baseline = {inventoryKey:['sku'],receiptKey:['id'],eventTypes:['inventory.snapshot','catalog.updated'],revision:'arrival'};
    assert.match(await (await repair(baseline)).text(), /Some replay checks failed/);
    assert.equal((await request('/help',{})).status,303);
    assert.match(await (await repair({...good,receiptKey:['warehouse','id']})).text(), /Some replay checks failed/);
    assert.equal((await repair({...good, script:'throw new Error()'})).status,400);
    assert.equal(events.length,0);
    assert.equal((await request('/verify',{deduplicate:'event',ordering:'revision',eventFilter:'updates'})).status,303);
    assert.equal(events.length,0);

    const early = await (await repair(good)).text();
    assert.match(early,/Wait for the expert’s delivery/);
    assert.doesNotMatch(early,/Twillby reports a settled payment/);
    delivered = true;
    const success = await (await repair(good)).text();
    assert.match(success,/All replay checks passed and Relay reported the result to Twillby/);
    assert.doesNotMatch(success,/Twillby reports a settled payment/);
    await repair(good);
    assert.deepEqual(events,[events[0],events[0]]);
    paid = true;
    const restored = await (await request('/repair')).text();
    assert.match(restored, /Twillby reports a settled payment/);
    assert.match(restored, /Showing the configuration and check results from the verified replay/);
    assert.match(restored, /Download outcome receipt/);
    const receipt = await request('/receipt?case=other-case');
    assert.equal(receipt.headers.get('cache-control'), 'private, no-store');
    const data = await receipt.json();
    assert.equal(data.caseId, 'repair-case');
    assert.equal(data.settlementAsset, 'SUSD');
    assert.equal(data.spentShannons, '1000001');
    assert.match(restored, /Reconciled sponsor expenditure: 0\.01000001 SUSD/);
    assert.equal(JSON.parse(savedEvidence).configuration, JSON.stringify(good));
    savedEvidence = 'Legacy replay verified';
    const historical = await (await request('/repair')).text();
    assert.match(historical, /original configuration and check details are unavailable/);
    assert.doesNotMatch(historical, /<textarea id="config"|<strong>Pass<\/strong>/);
    canReadStatus = false;
    const unavailable = await (await request('/repair')).text();
    assert.match(unavailable,/Review status is temporarily unavailable/);
    assert.doesNotMatch(unavailable,/Twillby reports a settled payment/);
  } finally {
    globalThis.fetch = fetchLocal;
    server.close();
    await once(server,'close');
  }
});

test('the replay display agrees with the real verifiers for every policy', async () => {
  const {replaySteps, repairSteps} = await import('./theatre.mjs');
  const {verifyInventory} = await import('./server.mjs');
  const {verifyRepair, baseline} = await import('./repair.mjs');
  const deliveries = [
    {id:'e1',sku:'A',type:'stock.updated',revision:1,quantity:4},{id:'e3',sku:'A',type:'stock.updated',revision:3,quantity:9},
    {id:'e2',sku:'A',type:'stock.updated',revision:2,quantity:7},{id:'e2',sku:'A',type:'stock.updated',revision:2,quantity:7},
    {id:'e4',sku:'B',type:'stock.updated',revision:1,quantity:3},{id:'e5',sku:'A',type:'stock.metadata',revision:4,quantity:50},
    {id:'e3',sku:'A',type:'stock.updated',revision:3,quantity:9},{id:'e6',sku:'A',type:'stock.updated',revision:3,quantity:5}];
  for (const deduplicate of ['none','sku','event']) for (const ordering of ['arrival','revision']) for (const eventFilter of ['all','updates']) {
    const policy = {deduplicate, ordering, eventFilter}, last = replaySteps(deliveries, policy).at(-1), r = verifyInventory(policy);
    assert.equal(last.shelf.A, r.stockA, JSON.stringify(policy));
    assert.equal(last.shelf.B, r.stockB, JSON.stringify(policy));
  }
  const sets = f => { const out = []; for (let m = 1; m < 2 ** f.length; m++) out.push(f.filter((_, i) => m & 1 << i)); return out; };
  for (const inventoryKey of sets(['shop','warehouse','sku'])) for (const receiptKey of sets(['shop','warehouse','id','sku'])) for (const eventTypes of sets(['inventory.snapshot','catalog.updated'])) for (const revision of ['arrival','increasing']) {
    const policy = {inventoryKey, receiptKey, eventTypes, revision}, last = repairSteps(baseline, policy).at(-1), r = verifyRepair(JSON.stringify(policy));
    assert.equal(last.shelf.north, r.north ?? null, JSON.stringify(policy));
    assert.equal(last.shelf.south, r.south ?? null, JSON.stringify(policy));
  }
});

test('an invitation-only Relay can signpost the open trial', async () => {
  const base = {origin: 'https://relay.example.test', twillby: 'https://twillby.example.test',
    sponsorSecret: 's'.repeat(43), cookieKey: 'k'.repeat(43), accessCodes: ['p'.repeat(43)]};
  assert.throws(() => referenceApp({...base, publicTrialLink: 'javascript:alert(1)'}), /Invalid public trial link/);
  const home = async config => {
    const server = referenceApp(config).listen(0, '127.0.0.1');
    await once(server, 'listening');
    try { return await (await fetch('http://127.0.0.1:' + server.address().port + '/')).text(); }
    finally { server.close(); await once(server, 'close'); }
  };
  assert.match(await home({...base, publicTrialLink: 'https://open.example.test/'}), /href="https:\/\/open\.example\.test\/">Try the free public trial/);
  assert.doesNotMatch(await home(base), /Try the free public trial/);
});

test('a public trial can offer the product-verified review without an invitation code', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'relay-trial-repair-'));
  const origin = 'https://relay.example.test';
  const config = {
    origin, twillby: 'https://twillby.example.test', sponsorSecret: 's'.repeat(43), cookieKey: 'k'.repeat(43), accessCodes: ['p'.repeat(43)],
    sponsoredSessions: true, publicTrial: {
      secret: 't'.repeat(43), directory, slots: 2, slotsPerAddress: 1, repair: true,
      caseCapShannons: '200000', aggregateCapShannons: '400000', endsAt: new Date(Date.now() + 60_000).toISOString(),
    },
  };
  assert.throws(() => referenceApp({...config, sponsoredSessions: false}), /scoped sponsored sessions/);
  const fetchLocal = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, {status: 404});
  const server = referenceApp(config).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    assert.match(await (await fetchLocal(base + '/')).text(), /Relay sponsors an expert review of your policy/);
    const claimed = await fetchLocal(base + '/trial', {method: 'POST', redirect: 'manual',
      headers: {origin, 'cf-connecting-ip': '203.0.113.9'}, body: ''});
    assert.equal(claimed.status, 303);
    const cookie = claimed.headers.get('set-cookie').split(';')[0];
    for (const path of ['/resume', '/']) {
      const next = await fetchLocal(base + path, {redirect: 'manual', headers: {cookie}});
      assert.equal(next.status, 303);
      assert.equal(next.headers.get('location'), '/repair');
    }
    const repair = await fetchLocal(base + '/repair', {headers: {cookie}});
    assert.equal(repair.status, 200);
    assert.match(await repair.text(), /Ask an expert, paid by Relay/);
  } finally {
    globalThis.fetch = fetchLocal;
    server.close();
    await once(server, 'close');
    await rm(directory, {recursive: true, force: true});
  }
});
