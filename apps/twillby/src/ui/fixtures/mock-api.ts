/**
 * DEVELOPMENT FIXTURES ONLY. Loaded exclusively when the build sets VITE_TWILLBY_FIXTURES=1 (see main.tsx);
 * production bundles contain none of this. Everything here is invented sample data, and the UI shows a
 * persistent "FIXTURE DATA · NOT REAL FUNDS" banner whenever it is active. It implements the same /api
 * contracts the real server exposes, so the live integration path is unchanged.
 */
type Json = Record<string, any>;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CKB = 100_000_000n;
const shannons = (ckb: number) => String(BigInt(Math.round(ckb * 1e8)));

export function installFixtures(scenario: string) {
  const me = {id: uuid(1), display_name: scenario === 'public' ? 'Public' : 'Ada Okafor'};
  let signedIn = scenario !== 'signedout';
  const roleFor = (c: string) => (scenario === 'organizer' && c === uuid(10) ? 'organizer' : 'member');
  const fresh = scenario === 'new' || scenario === 'campaign' || scenario === 'invite';
  let joined = !fresh;
  const communities: Json[] = fresh ? [] : [{id: uuid(10), name: 'Builders Guild', role: roleFor(uuid(10))}, {id: uuid(11), name: 'Open Design Circle', role: 'member'}];
  const programmes: Json = {
    [uuid(10)]: [{id: uuid(20), name: 'Workshop Commons', status: 'published'}, {id: uuid(22), name: 'Spring cohort', status: scenario === 'organizer' ? 'draft' : 'published'}],
    [uuid(11)]: [{id: uuid(21), name: 'Critique Fund', status: 'published'}],
  };
  const doc = '# Workshop planning kit\n\nA 45-minute structure you can reuse.\n\n1. **Frame the outcome** (5 min)\n2. **Diverge** (15 min)\n3. **Converge** (15 min)\n4. **Commit to next steps** (10 min)\n\n| Block | Owner |\n|---|---|\n| Frame | Facilitator |\n| Diverge | Everyone |\n';
  const base = {state: 'published', requirements: [] as string[]};
  const offers: Json = {
    [uuid(20)]: [
      {...base, id: uuid(30), title: 'Turn an idea into a workshop', brief: 'A live working session: bring a rough idea and leave with an agenda, timings and facilitation notes.', host: 'Northlight Studio', host_id: uuid(2), kind: 'session', rate_shannons: '100000', unit_seconds: 30, max_units: 12, review_seconds: 0, outcome_authority: 'requester'},
      {...base, id: uuid(31), title: 'Feedback on your workshop outline', brief: 'Send your outline and get a structured review with strengths, risks and concrete next steps.', host: 'Northlight Studio', host_id: uuid(2), kind: 'review', rate_shannons: '200000', unit_seconds: 0, max_units: 1, review_seconds: 90, outcome_authority: 'requester', requirements: ['Name the strongest part of the outline', 'List the biggest risk with a mitigation']},
      {...base, id: uuid(32), title: 'The 45-minute workshop planning kit', brief: 'A ready-to-run planning kit with agenda blocks, prompts and a debrief template.', host: 'Northlight Studio', host_id: uuid(2), kind: 'resource', rate_shannons: '150000', unit_seconds: 0, max_units: 1, review_seconds: 0, outcome_authority: 'requester'},
      {...base, id: uuid(33), title: 'Qualification test listing 7', brief: 'test fixture listing', host: 'Qualifier', host_id: uuid(3), kind: 'resource', rate_shannons: '100000', unit_seconds: 0, max_units: 1, review_seconds: 0, outcome_authority: 'requester'},
      ...(scenario === 'organizer' ? [{...base, state: 'draft', id: uuid(34), title: 'Pairing hour', brief: 'One hour of pairing on your project.', host: 'Northlight Studio', host_id: uuid(2), kind: 'session', rate_shannons: '100000', unit_seconds: 60, max_units: 6, review_seconds: 0, outcome_authority: 'requester'}] : []),
    ],
    [uuid(22)]: [],
    [uuid(21)]: [
      {...base, id: uuid(35), title: 'The 45-minute workshop planning kit', brief: 'A ready-to-run planning kit with agenda blocks, prompts and a debrief template.', host: 'Northlight Studio', host_id: uuid(2), kind: 'resource', rate_shannons: '150000', unit_seconds: 0, max_units: 1, review_seconds: 0, outcome_authority: 'requester'},
      {...base, id: uuid(36), title: 'Design critique, live', brief: 'Bring a screen or a sketch. We walk through it together and you leave with a prioritized list.', host: 'Grain & Line', host_id: uuid(4), kind: 'session', rate_shannons: '300000', unit_seconds: 60, max_units: 8, review_seconds: 0, outcome_authority: 'requester'},
    ],
  };
  const tasks: Json = {
    [uuid(20)]: [{id: uuid(40), title: 'Accessibility checklist for the planner', description: 'Walk through the planner with a keyboard and a screen reader. List every blocker you find and how you would fix it.', reward_each: '5000000', max_awards: 5, approved_awards: 1, state: 'published', closes_at: null, submission_count: '2', my_submission_state: null, my_reward_state: null, my_reward_amount: null},
      {id: uuid(41), title: 'Translate the kit into your language', description: 'Translate and sanity-check the planning kit for your community.', reward_each: '8000000', max_awards: 3, approved_awards: 0, state: 'published', closes_at: null, submission_count: '0', my_submission_state: 'submitted', my_reward_state: null, my_reward_amount: null}],
    [uuid(22)]: [], [uuid(21)]: [],
  };
  const accessAll: Json[] = scenario === 'new' || scenario === 'campaign' ? [] : [{offer_id: uuid(30), spending_limit: '1200000', reserved: '0', spent: '0'}, {offer_id: uuid(32), spending_limit: '300000', reserved: '0', spent: '150000'}, {offer_id: uuid(35), spending_limit: '150000', reserved: '0', spent: '0'}];
  const agreements: Json = {};
  const activity: Json = {[uuid(20)]: [] as Json[], [uuid(21)]: [], [uuid(22)]: []};
  if (scenario === 'member' || scenario === 'organizer') {
    agreements[uuid(50)] = {id: uuid(50), programme_id: uuid(20), offer_id: uuid(32), kind: 'resource', state: 'finished', title: 'The 45-minute workshop planning kit', funding: 'sponsored', member_id: me.id, host_id: uuid(2), cap_shannons: '150000', spent_shannons: '150000', reserved_shannons: '0', network: 'pudge-testnet', requirements: [], units: [{id: uuid(60), sequence: 1, state: 'settled', amount_shannons: '150000', actual_fee_shannons: '0', payment_hash: '0x9f2c…fixture', provider_receipt: true, delivery: {markdown: doc}}]};
    activity[uuid(20)].push({id: uuid(50), title: 'The 45-minute workshop planning kit', member_id: me.id, host_id: uuid(2), offer_id: uuid(32), state: 'finished', funding: 'sponsored', spent_shannons: '150000', created_at: new Date(Date.now() - 86400000).toISOString(), idempotency_key: 'k0'});
  }
  const sync = (a: Json) => { const list = activity[a.programme_id]; const row = list.find((x: Json) => x.id === a.id); const next = {id: a.id, title: a.title, member_id: a.member_id, host_id: a.host_id, offer_id: a.offer_id, state: a.state, funding: a.funding, spent_shannons: a.spent_shannons, created_at: a.created_at ?? new Date().toISOString(), idempotency_key: a.key, outcome: a.outcome ?? null, blocker_title: a.blocker?.title}; if (row) Object.assign(row, next); else list.unshift(next); };
  const mk = (n: number, o: Json) => { const a: Json = {id: uuid(n), programme_id: uuid(20), kind: 'session', state: 'finished', funding: 'sponsored', member_id: uuid(5), host_id: uuid(2), network: 'pudge-testnet', requirements: [], units: [], created_at: new Date(Date.now() - n * 3600e3).toISOString(), reserved_shannons: '0', outcome: null, ...o}; agreements[a.id] = a; sync(a); return a; };
  const brief = (title: string, detail: string, area = 'Authentication', urgency = 'Blocking launch') => ({title, detail, tried: 'Re-read the docs and tried a clean install.', area, urgency});
  if (scenario === 'organizer') {
    mk(80, {title: 'Auth setup help', offer_id: uuid(30), cap_shannons: '1200000', spent_shannons: '600000', outcome: 'resolved', blocker: brief('Sign-in loops after redirect', 'Callback URL returns to login.')});
    mk(81, {title: 'Auth setup help', offer_id: uuid(30), cap_shannons: '1200000', spent_shannons: '400000', outcome: 'resolved', member_id: uuid(6), blocker: brief('API key rejected in production', 'Works locally, 401 in prod.', 'API keys')});
    mk(82, {title: 'Auth setup help', offer_id: uuid(30), cap_shannons: '1200000', spent_shannons: '1200000', outcome: 'unresolved', blocker: brief('Webhook signature mismatch', 'Signature check fails intermittently.', 'Webhooks')});
    mk(83, {title: 'Auth setup help', offer_id: uuid(30), cap_shannons: '1200000', spent_shannons: '300000', outcome: null, member_id: uuid(6), blocker: brief('Deploy fails on build step', 'Out-of-memory on the build container.', 'Deploy')});
  }
  if (scenario === 'provider') {
    for (const o of offers[uuid(20)] as Json[]) if (o.host_id === uuid(2)) o.host_id = me.id;
    mk(90, {title: 'Turn an idea into a workshop', offer_id: uuid(30), host_id: me.id, state: 'active', cap_shannons: '1200000', spent_shannons: '300000', blocker: brief('Sign-in loops after redirect', 'After the OAuth callback the app returns to /login. Cookies are set but the session is not read.')});
    mk(91, {title: 'Turn an idea into a workshop', offer_id: uuid(30), host_id: me.id, state: 'authorized', cap_shannons: '600000', spent_shannons: '0', member_id: uuid(6), blocker: brief('Deploy fails on build step', 'Build container runs out of memory during bundling.', 'Deploy', 'Can wait a day')});
    mk(92, {title: 'Turn an idea into a workshop', offer_id: uuid(30), host_id: me.id, cap_shannons: '1200000', spent_shannons: '600000', outcome: 'resolved', blocker: brief('API key rejected in production', 'Key works locally and fails in prod.', 'API keys')});
    mk(93, {title: 'Turn an idea into a workshop', offer_id: uuid(30), host_id: me.id, cap_shannons: '1200000', spent_shannons: '1200000', outcome: 'unresolved', member_id: uuid(6), blocker: brief('Webhook signature mismatch', 'Intermittent signature failures.', 'Webhooks')});
  }
  if (scenario === 'member') mk(94, {title: 'Turn an idea into a workshop', offer_id: uuid(30), member_id: me.id, cap_shannons: '600000', spent_shannons: '300000', outcome: null, blocker: brief('Sign-in loops after redirect', 'Callback returns to login.')});
  const rewards = scenario === 'member' || scenario === 'organizer' ? [
    {id: uuid(70), title: 'Create a quickstart guide', amount_shannons: '5000000', state: 'approved_unpaid'},
    {id: uuid(71), title: 'Review a learning lesson', amount_shannons: '2500000', state: 'paid'}] : [];
  const timers: Record<string, number> = {};
  const tick = (a: Json) => {
    const offer = Object.values(offers).flat().find((o: any) => o.id === a.offer_id) as Json;
    timers[a.id] = window.setInterval(() => {
      if (a.state !== 'active') return;
      const next = BigInt(a.spent_shannons) + BigInt(offer.rate_shannons);
      if (next > BigInt(a.cap_shannons)) { a.state = 'stopping'; setTimeout(() => { a.state = 'finished'; sync(a); }, 2000); clearInterval(timers[a.id]); sync(a); return; }
      a.units.push({id: crypto.randomUUID(), sequence: a.units.length + 1, state: 'settled', amount_shannons: offer.rate_shannons, actual_fee_shannons: '0', payment_hash: '0x' + crypto.randomUUID().replace(/-/g, '') + '…fixture', provider_receipt: true});
      a.spent_shannons = String(next); sync(a);
    }, 3000);
  };

  const apiFail = new URLSearchParams(location.search).get('apifail') === '1';
  const failPay = new URLSearchParams(location.search).get('failpay') === '1';
  const real = window.fetch.bind(window);
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status, headers: {'Content-Type': 'application/json'}});
  window.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, location.origin);
    if (!url.pathname.startsWith('/api/')) return real(input, init);
    const p = url.pathname.slice(4), method = (init?.method ?? 'GET').toUpperCase();
    const body: Json = init?.body ? JSON.parse(String(init.body)) : {};
    await new Promise(r => setTimeout(r, 140));
    let m: RegExpMatchArray | null;
    if (p === '/me') return signedIn ? reply(me) : reply({error: 'Not signed in'}, 401);
    if (p.startsWith('/auth/sign-')) { signedIn = true; return reply({ok: true}); }
    if (p === '/auth/sign-out') { signedIn = false; return reply({ok: true}); }
    if (!signedIn && p !== '/preview') return reply({error: 'Not signed in'}, 401);
    if (p === '/preview') return reply({name: 'Workshop Commons · sample', offers: (offers[uuid(20)] as Json[]).filter(o => !/test/i.test(o.title)).map(o => ({title: o.title, brief: o.brief, kind: o.kind, amount: o.rate_shannons, unitSeconds: o.unit_seconds}))});
    if (p === '/communities') return method === 'POST' ? (() => { const c = {id: crypto.randomUUID(), name: body.name, role: 'organizer'}; communities.push(c); programmes[c.id] = []; joined = true; return reply(c, 201); })() : reply(communities);
    if (p === '/commerce/sponsorships') return reply(joined ? accessAll : []);
    if ((m = p.match(/^\/communities\/([^/]+)\/programmes$/))) {
      if (method === 'POST') { const id = crypto.randomUUID(); (programmes[m[1]] ??= []).push({id, name: body.name, status: 'draft'}); offers[id] = []; tasks[id] = []; activity[id] = []; return reply({id}, 201); }
      return reply(programmes[m[1]] ?? []);
    }
    if ((m = p.match(/^\/programmes\/([^/]+)\/publish$/))) { for (const l of Object.values(programmes) as Json[][]) for (const x of l) if (x.id === m[1]) x.status = 'published'; return reply({ok: true}); }
    if ((m = p.match(/^\/programmes\/([^/]+)\/invitations$/))) return reply({token: 'Zm9yIHR3aWxsYnkgZml4dHVyZXMgb25seSBub3QgcmVhbA'});
    if (p === '/commerce-status') return reply({personalFundingReady: scenario === 'member', maxFeeShannons: '0', network: 'pudge-testnet'});
    if (p === '/commerce/owner-connections') return reply(scenario === 'member' ? [{id: 'c1', state: 'ready', network: 'pudge-testnet', fiber_public_key: '02ab…fixture'}] : []);
    if (p === '/commerce/owner-endpoints') return reply([]);
    if ((m = p.match(/^\/commerce\/programmes\/([^/]+)\/offers$/))) return reply(offers[m[1]] ?? []);
    if (apiFail && /^\/commerce\/programmes\/[^/]+\/activity$/.test(p)) return reply({error: 'Upstream unavailable'}, 500);
    if ((m = p.match(/^\/commerce\/programmes\/([^/]+)\/activity$/))) return reply(activity[m[1]] ?? []);
    if ((m = p.match(/^\/commerce\/programmes\/([^/]+)\/budget$/))) return reply({allocation: shannons(0.5), spent: shannons(0.0032), reserved: shannons(0.0001), task_reserved: shannons(0.2), outstanding_reward_shannons: '5000000', observedAt: new Date().toISOString(), recent: [{id: 'r1', label: 'Resource purchase · sponsored', at: new Date().toISOString(), amount: '150000'}]});
    if ((m = p.match(/^\/commerce\/programmes\/([^/]+)\/sponsorships$/))) return reply([{id: 's1', title: 'Turn an idea into a workshop', display_name: 'Chidi', spending_limit: '1200000', reserved: '0', spent: '300000', revoked_at: null, expires_at: new Date(Date.now() + 3600000).toISOString()}]);
    if ((m = p.match(/^\/programmes\/([^/]+)\/tasks$/))) return reply(tasks[m[1]] ?? []);
    if (p === '/member/account') return reply({rewardPayoutEnabled: true, accounts: scenario === 'member' ? [{state: 'ready', network: 'pudge-testnet', accountKind: 'external_fiber', observedLocalShannons: '48200000', inboundCapacityShannons: '90000000', verifiedAt: new Date().toISOString()}] : [], rewards: {settled_lifetime_shannons: scenario === 'new' || scenario === 'public' ? '0' : '2500000', approved_unpaid_shannons: rewards.some(r => r.state === 'approved_unpaid') ? '5000000' : '0', payout_pending_shannons: '0', needs_reconciliation_shannons: '0'}});
    if (p === '/member/rewards') return reply(rewards);
    if (p === '/member/browser-wallet/settings') return reply({enabled: false});
    if (/^\/communities\/[^/]+\/members$/.test(p)) return reply([{id: uuid(5), display_name: 'Chidi'}, {id: uuid(6), display_name: 'Ngozi'}]);
    if (/^\/communities\/[^/]+\/treasuries$/.test(p)) return reply(scenario === 'organizer' || scenario === 'campaign' ? [{treasury_id: 't1', custody_description: 'Operator-held testnet treasury (sample)', node_public_key: '03cd…fixture'}] : []);
    if (p === '/commerce/profiles') return reply(scenario === 'provider' ? [{id: 'pf1', name: 'Northlight Studio', host_account_id: 'h1'}] : []);
    if (p === '/commerce/provider-transports' || p === '/commerce/provider-accounts') return reply([]);
    if ((m = p.match(/^\/tasks\/([^/]+)\/submissions$/))) return method === 'POST' ? reply({ok: true}) : reply([{id: 'sub1', display_name: 'Chidi', contribution: 'Found 3 keyboard traps in the agenda editor and drafted fixes.', state: 'submitted', reward_state: null}]);
    if ((m = p.match(/^\/commerce\/agreements\/([^/]+)\/planner-return$/))) return failPay || !agreements[m[1]] ? reply({error: 'Return is not available'}, 409) : reply({url: location.origin + '/app?fixture=' + scenario + '&returned=1'});
    if (p === '/commerce/agreements' && method === 'POST') {
      const offer = Object.values(offers).flat().find((o: any) => o.id === body.offerId) as Json;
      const prog = Object.keys(offers).find(k => (offers[k] as Json[]).some(o => o.id === offer.id))!;
      const a: Json = {id: crypto.randomUUID(), programme_id: prog, offer_id: offer.id, kind: offer.kind, state: 'authorized', title: offer.title, funding: body.funding, member_id: me.id, host_id: offer.host_id, cap_shannons: body.cap, spent_shannons: '0', reserved_shannons: body.cap, network: 'pudge-testnet', requirements: offer.requirements, outcome_authority: offer.outcome_authority, units: [], outcome: null, blocker: body.blocker ?? null, key: body.key, created_at: new Date().toISOString()};
      agreements[a.id] = a; sync(a); return reply(a);
    }
    if ((m = p.match(/^\/commerce\/agreements\/([^/]+)(?:\/(start|stop|media-token|consent|notes|outcome))?$/))) {
      const a = agreements[m[1]]; if (!a) return reply({error: 'Not found'}, 404);
      if (m[2] === 'start') {
        if (a.kind === 'session') { a.state = 'active'; tick(a); }
        else if (a.kind === 'resource' && failPay) { a.state = 'failed'; a.units = [{id: crypto.randomUUID(), sequence: 1, state: 'failed', amount_shannons: a.cap_shannons}]; }
        else if (a.kind === 'resource') { a.state = 'finished'; a.spent_shannons = a.cap_shannons; a.units = [{id: crypto.randomUUID(), sequence: 1, state: 'settled', amount_shannons: a.cap_shannons, actual_fee_shannons: '0', payment_hash: '0x5b…fixture', provider_receipt: true, delivery: {markdown: doc}}]; }
        else { a.state = 'active'; a.units = [{id: crypto.randomUUID(), sequence: 1, state: 'held', amount_shannons: a.cap_shannons, input: body, outcome_deadline: new Date(Date.now() + 90000).toISOString()}]; }
        sync(a); return reply(a);
      }
      if (m[2] === 'outcome') { a.outcome = body.outcome; sync(a); return reply(a); }
      if (m[2] === 'stop') { a.state = 'stopping'; sync(a); setTimeout(() => { a.state = 'finished'; sync(a); }, 2500); return reply(a); }
      if (m[2] === 'media-token') return reply({url: '', token: ''});
      return reply(a);
    }
    if (/^\/invitations\//.test(p)) { joined = true; if (!communities.length) communities.push({id: uuid(10), name: 'Builders Guild', role: 'member'}, {id: uuid(11), name: 'Open Design Circle', role: 'member'}); return reply({communityId: uuid(10), programmeId: uuid(20)}); }
    if (method !== 'GET') return reply({ok: true});
    return reply({error: 'No fixture for ' + p}, 404);
  };
}
