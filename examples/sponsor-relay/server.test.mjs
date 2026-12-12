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
  const request = (path, address, cookie, requestOrigin = origin) => fetchLocal(
    'http://127.0.0.1:' + server.address().port + path,
    {method: 'POST', redirect: 'manual', headers: {
      origin: requestOrigin, 'cf-connecting-ip': address, ...(cookie ? {cookie} : {}),
    }, body: path === '/access' ? new URLSearchParams({code: privateCode}) : ''},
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
    assert.match(await refused.text(), /No trial place available[\s\S]*Back to the Relay sandbox/);
    const entry = await fetchLocal('http://127.0.0.1:' + server.address().port + '/', {headers: {'cf-connecting-ip': '192.0.2.9'}});
    const html = await entry.text();
    assert.match(html, /places left/); assert.match(html, /no monetary value/); assert.match(html, /\/\?evidence"/); assert.match(html, /<details class="pass"><summary>Were you given an invitation code?/);
    assert.equal(refused.status, 409);

    assert.equal((await request('/trial', '192.0.2.1')).status, 429);
    const second = await request('/trial', '192.0.2.2');
    assert.equal(second.status, 303);
    assert.notEqual(cookie(first), cookie(second));
    assert.equal((await request('/trial', '192.0.2.4')).status, 303);
    assert.equal((await request('/trial', '192.0.2.3')).status, 409);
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
