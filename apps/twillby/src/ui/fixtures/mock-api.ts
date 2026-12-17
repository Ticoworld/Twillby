/**
 * DEVELOPMENT FIXTURES ONLY. Loaded exclusively when the build sets VITE_TWILLBY_FIXTURES=1 (see main.tsx);
 * production bundles contain none of this. Everything here is invented sample data, and the UI shows a
 * persistent "FIXTURE DATA · NOT REAL FUNDS" banner whenever it is active. It implements the same /api
 * contracts the real server exposes, so the live integration path is unchanged.
 */
type Json = Record<string, any>;
let enrolledProvider = false;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CKB = 100_000_000n;
const shannons = (ckb: number) => String(BigInt(Math.round(ckb * 1e8)));

export function installFixtures(requested: string) {
  const isOperator = requested === 'operator' || requested === 'operator-empty' || requested === 'operator-denied';
  const scenario = requested === 'sponsored' ? 'member' : isOperator ? 'organizer' : requested, sponsoredPage = requested === 'sponsored';
  const me = {id: uuid(1), display_name: scenario === 'public' ? 'Public' : 'Ada Bello'};
  let signedIn = scenario !== 'signedout';
  let resetRequested = false;
  const roleFor = (c: string) => (scenario === 'organizer' && c === uuid(10) ? 'organizer' : 'member');
  let granted = false;
  const fresh = scenario === 'new' || scenario === 'campaign' || scenario === 'invite';
  let joined = !fresh;
  const communities: Json[] = fresh ? [] : [{id: uuid(10), name: 'Relay', role: roleFor(uuid(10))}, {id: uuid(11), name: 'Open Design Circle', role: 'member'}];
  const programmes: Json = {
    [uuid(10)]: [{id: uuid(20), name: 'Customer Rescue', status: 'published'}, {id: uuid(22), name: 'Spring cohort', status: scenario === 'organizer' ? 'draft' : 'published'}],
    [uuid(11)]: [{id: uuid(21), name: 'Critique Fund', status: 'published'}],
  };
  const doc = '# Inventory webhook recovery guide\n\nFix stale and duplicate deliveries in four steps.\n\n1. **Deduplicate** by delivery event ID\n2. **Order** updates by increasing revision per SKU\n3. **Filter** to stock updates only\n4. **Replay** the deliveries and check the totals\n\n| Check | Expected |\n|---|---|\n| Inventory A | 9 |\n| Inventory B | 3 |\n';
  const base = {state: 'published', requirements: [] as string[]};
  const offers: Record<string, Json[]> = {
    [uuid(20)]: [
      {...base, id: uuid(30), title: 'Live debugging session', brief: 'A live working session: share your screen and fix the failing integration together.', host: 'Maya Okafor', host_id: uuid(2), kind: 'session', rate_shannons: '100000', unit_seconds: 30, max_units: 12, review_seconds: 0, outcome_authority: 'requester'},
      {...base, id: uuid(31), title: 'Review of your replay fix', brief: 'Send your handler policy and get a structured review with the likely cause and concrete next steps.', host: 'Maya Okafor', host_id: uuid(2), kind: 'review', rate_shannons: '200000', unit_seconds: 0, max_units: 1, review_seconds: 300, outcome_authority: 'requester', requirements: ['Name the setting that causes the overwrite', 'List the one check to re-run after the fix']},
      {...base, id: uuid(32), title: 'Inventory webhook recovery guide', brief: 'A step-by-step fix for stale and duplicate webhook deliveries, with a replay checklist.', host: 'Maya Okafor', host_id: uuid(2), kind: 'resource', rate_shannons: '150000', unit_seconds: 0, max_units: 1, review_seconds: 0, outcome_authority: 'requester'},
      {...base, id: uuid(33), title: 'Qualification test listing 7', brief: 'test fixture listing', host: 'Qualifier', host_id: uuid(3), kind: 'resource', rate_shannons: '100000', unit_seconds: 0, max_units: 1, review_seconds: 0, outcome_authority: 'requester'},
      ...(scenario === 'organizer' ? [{...base, state: 'draft', id: uuid(34), title: 'Pairing hour', brief: 'One hour of pairing on your project.', host: 'Maya Okafor', host_id: uuid(2), kind: 'session', rate_shannons: '100000', unit_seconds: 60, max_units: 6, review_seconds: 0, outcome_authority: 'requester'}] : []),
    ],
    [uuid(22)]: [],
    [uuid(21)]: [
      {...base, id: uuid(35), title: 'Inventory webhook recovery guide', brief: 'A step-by-step fix for stale and duplicate webhook deliveries, with a replay checklist.', host: 'Maya Okafor', host_id: uuid(2), kind: 'resource', rate_shannons: '150000', unit_seconds: 0, max_units: 1, review_seconds: 0, outcome_authority: 'requester'},
      {...base, id: uuid(36), title: 'Design critique, live', brief: 'Bring a screen or a sketch. We walk through it together and you leave with a prioritized list.', host: 'Grain & Line', host_id: uuid(4), kind: 'session', rate_shannons: '300000', unit_seconds: 60, max_units: 8, review_seconds: 0, outcome_authority: 'requester'},
    ],
  };
  const tasks: Json = {
    [uuid(20)]: [{id: uuid(40), title: 'Accessibility checklist for the planner', description: 'Walk through the planner with a keyboard and a screen reader. List every blocker you find and how you would fix it.', reward_each: '5000000', max_awards: 5, approved_awards: 1, state: 'published', closes_at: null, submission_count: '2', my_submission_state: null, my_reward_state: null, my_reward_amount: null},
      {id: uuid(41), title: 'Translate the kit into your language', description: 'Translate and sanity-check the recovery guide for your community.', reward_each: '8000000', max_awards: 3, approved_awards: 0, state: 'published', closes_at: null, submission_count: '0', my_submission_state: 'submitted', my_reward_state: null, my_reward_amount: null}],
    [uuid(22)]: [], [uuid(21)]: [],
  };
  const cycles: Json[] = [];
  const day = (n: number) => new Date(Date.now() + n * 86400e3).toISOString();
  /** Passes this customer holds across businesses, in the states a returning customer meets: earning, unlocked, ended. */
  const passes: Json[] = scenario === 'member' ? [
    {passId: uuid(700), cycleId: uuid(800), label: 'Get a haircut', name: 'Harbour Barbers · Get a haircut', threshold: 5, progress: 2, redeemBy: day(21), award: '2000000', refs: [], ended: false},
    {passId: uuid(701), cycleId: uuid(801), label: 'Renew your plan', name: 'Relay · Renew your plan', threshold: 3, progress: 3, redeemBy: day(9), award: '1500000', refs: [], ended: false},
    {passId: uuid(702), cycleId: uuid(802), label: 'Leave a review', name: 'Lumen Auth · Leave a review', threshold: 2, progress: 1, redeemBy: day(-2), award: '800000', refs: [], ended: true},
  ] : [];
  const iso = (ms: number) => new Date(Date.now() + ms).toISOString();
  const agreements: Json = {};
  const activity: Json = {[uuid(20)]: [] as Json[], [uuid(21)]: [], [uuid(22)]: []};
  if (scenario === 'member' || scenario === 'organizer') {
    agreements[uuid(50)] = {id: uuid(50), programme_id: uuid(20), offer_id: uuid(32), kind: 'resource', state: 'finished', title: 'Inventory webhook recovery guide', funding: 'sponsored', member_id: me.id, host_id: uuid(2), cap_shannons: '150000', spent_shannons: '150000', reserved_shannons: '0', network: 'pudge-testnet', requirements: [], units: [{id: uuid(60), sequence: 1, state: 'settled', amount_shannons: '150000', actual_fee_shannons: '0', payment_hash: '0x9f2c…fixture', provider_receipt: true, delivery: {markdown: doc}}]};
    activity[uuid(20)].push({id: uuid(50), title: 'Inventory webhook recovery guide', member_id: me.id, host_id: uuid(2), offer_id: uuid(32), state: 'finished', funding: 'sponsored', spent_shannons: '150000', created_at: new Date(Date.now() - 86400000).toISOString(), idempotency_key: 'k0'});
  }
  const sync = (a: Json) => { const list = activity[a.programme_id]; const row = list.find((x: Json) => x.id === a.id); const next = {id: a.id, title: a.title, member_id: a.member_id, host_id: a.host_id, offer_id: a.offer_id, state: a.state, funding: a.funding, spent_shannons: a.spent_shannons, created_at: a.created_at ?? new Date().toISOString(), idempotency_key: a.key}; if (row) Object.assign(row, next); else list.unshift(next); };

  /* ── customer activation state (mirrors docs/architecture/CUSTOMER_ACTIVATION_API.md) ── */
  const milestones: Record<string, Json | null> = {[uuid(20)]: scenario === 'new' || scenario === 'campaign' ? null : {id: uuid(900), definition: 'Inventory sync passes every delivery check'}, [uuid(21)]: {id: uuid(901), definition: 'A first critique applied to a live design'}, [uuid(22)]: null};
  const allowances: Json[] = [];
  const invitations: Json[] = [];
  const integrations: Json[] = [];
  const blockers: Json[] = [];
  let seq = 0;
  const addAllowance = (member: string, programme: string, limit: number, caps: Record<string, string>, id = crypto.randomUUID()) => { const al = {id, member_id: member, programme_id: programme, spending_limit: String(limit), expires_at: iso(14 * 86400e3), revoked_at: null, caps}; allowances.push(al); return al; };
  const view = (al: Json) => {
    const mine = Object.values(agreements).filter((a: any) => a.funding === 'sponsored' && a.member_id === al.member_id && a.programme_id === al.programme_id) as Json[];
    const live = (a: Json) => ['authorized', 'active', 'stopping'].includes(a.state);
    const sum = (l: Json[], f: (a: Json) => bigint) => l.reduce((n, a) => n + f(a), 0n);
    const spent = sum(mine, a => BigInt(a.spent_shannons)), reserved = sum(mine.filter(live), a => BigInt(a.cap_shannons) - BigInt(a.spent_shannons));
    const gone = al.revoked_at || Date.parse(al.expires_at) <= Date.now();
    const left = BigInt(al.spending_limit) - spent - reserved;
    return {id: al.id, member_id: al.member_id, member_display_name: al.member_id === me.id ? null : 'Mara Lindqvist', spending_limit: al.spending_limit, reserved: String(reserved), spent: String(spent), expires_at: al.expires_at, revoked_at: al.revoked_at, remaining: String(gone || left < 0n ? 0n : left),
      offers: Object.entries(al.caps as Record<string, string>).map(([offer_id, lim]) => { const o = mine.filter(a => a.offer_id === offer_id); return {offer_id, spending_limit: lim, reserved: String(sum(o.filter(live), a => BigInt(a.cap_shannons) - BigInt(a.spent_shannons))), spent: String(sum(o, a => BigInt(a.spent_shannons))), revoked_at: null, eligible: true}; })};
  };
  const mineAllowance = (programme: string, member = me.id) => allowances.find(a => a.programme_id === programme && a.member_id === member);
  const addBlocker = (member: string, programme: string, issue: string, ticket: string | undefined, n = ++seq + 500) => { const b = {id: uuid(300 + n), programme_id: programme, member_id: member, issue, ticket_reference: ticket || null, milestone_id: milestones[programme]?.id, milestone_version: 1, milestone_definition: milestones[programme]?.definition ?? null, created_at: new Date(Date.now() - (n % 90) * 3600e3).toISOString(), outcomes: [] as Json[]}; blockers.push(b); return b; };
  const addEvent = (b: Json, actor: string, kind: string, status: string, evidence: string) => { const e = {id: crypto.randomUUID(), blocker_id: b.id, actor_id: actor, kind, status, evidence, created_at: new Date(Date.now() + b.outcomes.length * 1000 - 60000).toISOString()}; b.outcomes.push(e); return e; };
  const link = (a: Json, b: Json) => { a.blocker = {id: b.id, issue: b.issue, ticket_reference: b.ticket_reference}; a.blocker_id = b.id; };
  const blockerRow = (b: Json) => ({verified_milestone: b.verified_milestone ?? null, ...b, assistance: (Object.values(agreements) as Json[]).filter(a => a.blocker_id === b.id).map(a => ({id: a.id, offer_id: a.offer_id, title: a.title, kind: a.kind, state: a.state, spent_shannons: a.spent_shannons, reserved_shannons: ['authorized', 'active', 'stopping'].includes(a.state) ? String(BigInt(a.cap_shannons) - BigInt(a.spent_shannons)) : '0', has_delivery: a.kind === 'resource' ? a.state === 'finished' : (a.units ?? []).some((u: Json) => !!u.delivery)}))});
  // ?asset=susd runs the scenario with every programme paying in a test token, to exercise the asset-aware screens. Remembered for the session.
  const qAsset = new URLSearchParams(location.search).get('asset'); if (qAsset) sessionStorage.setItem('twillby:fixture-asset', qAsset === 'ckb' ? '' : qAsset);
  const fixtureAsset = sessionStorage.getItem('twillby:fixture-asset') || '';
  // A stand-in token id with the same shape the server issues: an opaque string, never parsed.
  const TOKEN = 'udt:' + 'ab'.repeat(32);
  const tokenFixture = !!fixtureAsset;
  { let n = 0; for (const l of Object.values(programmes) as Json[][]) for (const x of l) { x.settlementAssetId = tokenFixture && (fixtureAsset !== 'mixed' || n++ % 2 === 1) ? TOKEN : 'CKB'; } }
  const programmeAsset = (programmeId?: string) => { for (const l of Object.values(programmes) as Json[][]) for (const x of l) if (x.id === programmeId) return x.settlementAssetId as string | undefined; return undefined; };
  const organizes = (programme: string) => communities.some(c => c.role === 'organizer' && ((programmes[c.id] as Json[]) ?? []).some(x => x.id === programme));
  const mk = (n: number, o: Json) => { const a: Json = {id: uuid(n), programme_id: uuid(20), kind: 'session', state: 'finished', funding: 'sponsored', member_id: uuid(5), host_id: uuid(2), network: 'pudge-testnet', requirements: [], units: [], created_at: new Date(Date.now() - n * 3600e3).toISOString(), reserved_shannons: '0', rate_shannons: (offers[uuid(20)] as Json[]).find(x => x.id === o.offer_id)?.rate_shannons, max_units: (offers[uuid(20)] as Json[]).find(x => x.id === o.offer_id)?.max_units, unit_seconds: (offers[uuid(20)] as Json[]).find(x => x.id === o.offer_id)?.unit_seconds, ...o}; delete a.outcome; delete a.sponsor; delete a.blocker; if (a.kind === 'session' && !a.units.length && Number(a.spent_shannons) > 0) a.units = Array.from({length: Math.max(1, Math.round(Number(a.spent_shannons) / Number(a.rate_shannons || 100000)))}, (_, i) => ({id: uuid(n * 100 + i + 1000), state: 'settled', amount_shannons: String(a.rate_shannons || 100000)})); agreements[a.id] = a; sync(a); if (o.blocker) { const b = addBlocker(a.member_id, a.programme_id, o.blocker.issue, o.blocker.ticket, n); link(a, b); if (o.outcome) addEvent(b, a.member_id, 'customer_report', o.outcome, o.outcome === 'resolved' ? 'The original problem no longer happens.' : 'It still fails after the session.'); if (o.sponsor) addEvent(b, me.id, 'resolution', o.sponsor, o.sponsor === 'resolved' ? 'Reproduced the fix on a clean environment.' : 'The regression is still reproducible.'); } return a; };
  const brief = (title: string, detail: string, ..._legacy: string[]) => ({issue: title + String.fromCharCode(10) + detail, ticket: title.startsWith('Webhook') ? 'SUP-1042' : ''});
  if (scenario === 'organizer') {
    mk(80, {title: 'Live debugging session', offer_id: uuid(30), cap_shannons: '1200000', spent_shannons: '600000', outcome: 'resolved', sponsor: 'resolved', blocker: brief('Stock sync overwrites newer inventory', 'Callback URL returns to login.')});
    mk(81, {title: 'Live debugging session', offer_id: uuid(30), cap_shannons: '1200000', spent_shannons: '400000', outcome: 'resolved', member_id: uuid(6), blocker: brief('API key rejected in production', 'Works locally, 401 in prod.', 'API keys')});
    mk(82, {title: 'Live debugging session', offer_id: uuid(30), cap_shannons: '1200000', spent_shannons: '1200000', outcome: 'unresolved', sponsor: 'unresolved', blocker: brief('Webhook signature mismatch', 'Signature check fails intermittently.', 'Webhooks')});
    mk(83, {title: 'Live debugging session', offer_id: uuid(30), cap_shannons: '1200000', spent_shannons: '300000', outcome: null, member_id: uuid(6), blocker: brief('Deploy fails on build step', 'Out-of-memory on the build container.', 'Deploy')});
  }
  if (scenario === 'organizer') { const vb = blockers.find(b => /API key rejected/.test(b.issue)); if (vb) vb.verified_milestone = {observed_at: iso(-3600e3), evidence: 'Replay passed: final stock A=9, B=3.', time_to_milestone_seconds: 5400}; }
  if (scenario === 'provider') {
    for (const o of offers[uuid(20)] as Json[]) if (o.host_id === uuid(2)) o.host_id = me.id;
    mk(90, {title: 'Live debugging session', offer_id: uuid(30), host_id: me.id, state: 'active', cap_shannons: '1200000', spent_shannons: '300000', blocker: brief('Stock sync overwrites newer inventory', 'Older webhook deliveries replace newer stock counts, and the same event is written twice.')});
    mk(91, {title: 'Live debugging session', offer_id: uuid(30), host_id: me.id, state: 'authorized', cap_shannons: '600000', spent_shannons: '0', member_id: uuid(6), blocker: brief('Deploy fails on build step', 'Build container runs out of memory during bundling.', 'Deploy', 'Can wait a day')});
    mk(92, {title: 'Live debugging session', offer_id: uuid(30), host_id: me.id, cap_shannons: '1200000', spent_shannons: '600000', outcome: 'resolved', blocker: brief('API key rejected in production', 'Key works locally and fails in prod.', 'API keys')});
    mk(93, {title: 'Live debugging session', offer_id: uuid(30), host_id: me.id, cap_shannons: '1200000', spent_shannons: '1200000', outcome: 'unresolved', member_id: uuid(6), blocker: brief('Webhook signature mismatch', 'Intermittent signature failures.', 'Webhooks')});
  }
  if (scenario === 'member' && !sponsoredPage) mk(94, {title: 'Live debugging session', offer_id: uuid(30), member_id: me.id, cap_shannons: '600000', spent_shannons: '300000', outcome: null, blocker: brief('Stock sync overwrites newer inventory', 'Callback returns to login.')});
  if (scenario === 'member') { addAllowance(me.id, uuid(20), 2000000, {[uuid(30)]: '1200000', [uuid(31)]: '600000', [uuid(32)]: '600000'}); addAllowance(me.id, uuid(21), 450000, {[uuid(35)]: '150000', [uuid(36)]: '300000'}); }
  if (scenario === 'organizer') { addAllowance(uuid(5), uuid(20), 3000000, {[uuid(30)]: '1200000', [uuid(31)]: '600000', [uuid(32)]: '300000'}); addAllowance(uuid(6), uuid(20), 2000000, {[uuid(30)]: '1200000', [uuid(31)]: '600000', [uuid(32)]: '300000'});
    invitations.push({id: uuid(950), programme_id: uuid(20), token: 'seed-1', expires_at: iso(3 * 86400e3), used_by: null, spending_limit: '1500000', allowance_expires_at: iso(14 * 86400e3), recipient_id: null, revoked_at: null, offers: [{offerId: uuid(30)}]}); }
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
  // `?long=1` lengthens every name and title the way real data does, for the layout check (test/ui-layout.mjs).
  if (new URLSearchParams(location.search).get('long')) sessionStorage.setItem('twillby:fixture-long', '1');
  const long = sessionStorage.getItem('twillby:fixture-long') === '1';
  const stretch = (key: string, value: unknown) => !long || typeof value !== 'string' || !value ? value
    : ['title', 'label'].includes(key) ? value + ': a practical verification checklist for community projects'
    : ['name', 'host', 'sponsor_name', 'display_name', 'member_display_name'].includes(key) ? value + ' practical learning community of Harbourside' : value;
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body, stretch), {status, headers: {'Content-Type': 'application/json'}});
  window.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, location.origin);
    if (!url.pathname.startsWith('/api/')) return real(input, init);
    let p = url.pathname.slice(4); const method = (init?.method ?? 'GET').toUpperCase();
    const body: Json = init?.body ? JSON.parse(String(init.body)) : {};
    await new Promise(r => setTimeout(r, 140));
    let m: RegExpMatchArray | null;
    if (p === '/auth/request-password-reset' && method === 'POST') { resetRequested = true; return reply({ok: true}); }
    if (p === '/auth/reset-password' && method === 'POST') { if (body.token !== 'fixture-reset-token') return reply({error: 'Invalid or expired reset link'}, 400); signedIn = true; return reply({ok: true}); }
    if (p.startsWith('/sponsored/')) {
      const state = new URLSearchParams(location.search).get('state') ?? sessionStorage.getItem('twillby:sponsored-state') ?? '';
      if (new URLSearchParams(location.search).get('state')) sessionStorage.setItem('twillby:sponsored-state', state);
      if (p === '/sponsored/exchange') return state === 'link' ? reply({error: 'Sponsored handoff unavailable'}, 404) : reply({caseId: uuid(310)});
      if (p === '/sponsored/logout') { sessionStorage.setItem('twillby:sponsored-state', 'ended'); return reply({}, 200); }
      if (state === 'ended') return reply({error: 'Sponsored session required'}, 401);
      if (p === '/sponsored/receipt' && state === 'check-noreceipt') return reply({error: 'Receipt unavailable'}, 503);
      if (p === '/sponsored/receipt') return reply({caseId: uuid(310), settlementAssetId: programmeAsset(uuid(20)) ?? 'CKB', sponsorExpenditureUnits: '160000', providerPrincipalUnits: '160000', routingFeeUnits: '0', settledPayments: state === 'check' ? 1 : 0, pendingPayments: 0, failedPayments: 0, payoutStatus: state === 'check' ? 'settled' : 'not_started', productOutcome: {status: state === 'verified' ? 'verified' : 'pending', verifiedAt: state === 'verified' ? iso(-3600e3) : null}});
      if (p === '/sponsored/case') {
        // A direct Planner return without an active sponsored case must show the first-visit gate.
        if (new URLSearchParams(location.search).has('planner') && !state) return reply({error: 'Sponsored session required'}, 401);
        const reward = state === 'reward' || state === 'reward-gone';
        const b: Json = reward ? (blockers.find(x => x.member_id === me.id && x.issue.startsWith('Redeem the sponsored')) ?? addBlocker(me.id, uuid(20), 'Redeem the sponsored benefit earned for order.completed.', undefined, 10)) : blockers.find(x => x.member_id === me.id) ?? addBlocker(me.id, uuid(20), 'Stock sync overwrites newer inventory' + String.fromCharCode(10) + 'Older webhook deliveries replace newer stock counts, and the same event is written twice.', undefined, 10);
        const al = mineAllowance(uuid(20)) ?? addAllowance(me.id, uuid(20), 2000000, {[uuid(30)]: '1200000', [uuid(31)]: '600000', [uuid(32)]: '300000'});
        if ((state === 'check' || state === 'check-noreceipt') && agreements[uuid(50)]) link(agreements[uuid(50)], b);
        if (state === 'funds') al.spending_limit = '100000';
        if (state === 'reward-gone') al.expires_at = iso(-3600e3);
        const incentive = reward ? {name: 'Benefit', activity: 'order.completed', progress: 3, threshold: 3, redeemBy: al.expires_at} : null;
        const av = view(al), covered = (offers[uuid(20)] as Json[]).filter(o => !/test/i.test(o.title));
        return reply({settlementAssetId: programmeAsset(uuid(20)) ?? 'CKB', caseId: uuid(310), programmeId: uuid(20), sponsorName: 'Relay', programmeName: 'Customer Rescue', returnUrl: state === 'noreturn' ? null : 'https://app.example-sponsor.test/tasks/42', expiresAt: iso(7 * 3600e3), blocker: blockerRow(b), allowance: av, offers: state === 'none' ? [] : covered, verifiedAt: b.verified_milestone?.observed_at ?? null, maxFeeShannons: '10000', incentive});
      }
      p = p.slice('/sponsored'.length);
    }
    if (p === '/presence') return reply({ok: true});
    if (p === '/me') return signedIn ? reply(me) : reply({error: 'Not signed in'}, 401);
    if (p.startsWith('/auth/sign-')) { signedIn = true; return reply({ok: true}); }
    if (p === '/auth/sign-out') { signedIn = false; return reply({ok: true}); }
    if (!signedIn && p !== '/preview') return reply({error: 'Not signed in'}, 401);
    if (p === '/preview') return reply({name: 'Customer Rescue · sample', offers: (offers[uuid(20)] as Json[]).filter(o => !/test/i.test(o.title)).map(o => ({title: o.title, brief: o.brief, kind: o.kind, amount: o.rate_shannons, unitSeconds: o.unit_seconds}))});
    if (p === '/communities') return method === 'POST' ? (() => { const c = {id: crypto.randomUUID(), name: body.name, role: 'organizer'}; communities.push(c); programmes[c.id] = []; joined = true; return reply(c, 201); })() : reply(communities);
    if (p === '/commerce/sponsorships') return reply(allowances.filter(a => a.member_id === me.id && !a.revoked_at).flatMap(a => view(a).offers.map(o => ({id: 's-' + o.offer_id, offer_id: o.offer_id, member_id: me.id, spending_limit: o.spending_limit, reserved: o.reserved, spent: o.spent, expires_at: a.expires_at, revoked_at: null}))));
    if ((m = p.match(/^\/communities\/([^/]+)\/programmes$/))) {
      if (method === 'POST') { const id = crypto.randomUUID(); (programmes[m[1]] ??= []).push({id, name: body.name, status: 'draft'}); offers[id] = []; tasks[id] = []; activity[id] = []; return reply({id}, 201); }
      return reply(programmes[m[1]] ?? []);
    }
    if ((m = p.match(/^\/programmes\/([^/]+)\/publish$/))) { for (const l of Object.values(programmes) as Json[][]) for (const x of l) if (x.id === m[1]) x.status = 'published'; return reply({ok: true}); }
    if ((m = p.match(/^\/commerce\/programmes\/([^/]+)\/activation$/))) {
      const org = organizes(m[1]);
      const list = allowances.filter(a => a.programme_id === m![1] && (org || a.member_id === me.id)).map(view);
      return reply({settlementAssetId: programmeAsset(m[1]) ?? 'CKB', milestone: milestones[m[1]] ?? null, allowances: list, ...(org ? {integrations: integrations.filter(i => i.programme_id === m![1]).map(({programme_id, ...r}) => r), invitations: invitations.filter(i => i.programme_id === m![1]).map(({token, offers, programme_id, ...rest}) => rest)} : {})});
    }
    if ((m = p.match(/^\/commerce\/programmes\/([^/]+)\/activation\/milestone$/))) {
      const definition = String(body.definition ?? '').trim(); if (!organizes(m[1])) return reply({error: 'Activation campaign unavailable'}, 404); if (!definition || definition.length > 2000) return reply({error: 'Invalid activation input'}, 400);
      milestones[m[1]] = {id: crypto.randomUUID(), definition}; return reply(milestones[m[1]], 201);
    }
    if ((m = p.match(/^\/commerce\/programmes\/([^/]+)\/activation\/invitations$/))) {
      const pr = Object.values(programmes).flat().find((x: any) => x.id === m![1]) as Json | undefined;
      if (!organizes(m[1]) || pr?.status !== 'published' || !milestones[m[1]]) return reply({error: 'Activation campaign unavailable'}, 404);
      const limit = BigInt(body.spendingLimit ?? 0), exp = Date.parse(body.expiresAt), aexp = Date.parse(body.allowanceExpiresAt);
      if (!(limit > 0n) || !body.offers?.length || !(exp > Date.now()) || exp > Date.now() + 7 * 86400e3 || !(aexp >= exp)) return reply({error: 'Invalid activation input'}, 400);
      if (body.offers.some((o: Json) => o.spendingLimit && BigInt(o.spendingLimit) > limit)) return reply({error: 'Invalid activation input'}, 400);
      if (limit > BigInt(shannons(0.5))) return reply({error: 'Programme allocation exceeded'}, 409);
      const id = crypto.randomUUID(), token = btoa('fixture-invite-' + id).replace(/=+$/, '').replace(/[+/]/g, 'x').padEnd(43, 'A').slice(0, 43);
      invitations.push({id, token, programme_id: m[1], expires_at: body.expiresAt, used_by: null, spending_limit: String(limit), allowance_expires_at: body.allowanceExpiresAt, recipient_id: body.recipientId ?? null, revoked_at: null, offers: body.offers});
      return reply({invitationId: id, token, expiresAt: body.expiresAt, allowanceExpiresAt: body.allowanceExpiresAt}, 201);
    }
    if ((m = p.match(/^\/commerce\/activation\/invitations\/([^/]+)\/revoke$/))) { const i = invitations.find(x => x.id === m![1]); if (!i) return reply({error: 'Activation invitation unavailable'}, 404); if (i.used_by) return reply({error: 'Revoke the redeemed customer allowance'}, 409); i.revoked_at = iso(0); return reply({ok: true}); }
    if ((m = p.match(/^\/commerce\/activation\/allowances\/([^/]+)\/revoke$/))) { const a = allowances.find(x => x.id === m![1]); if (!a) return reply({error: 'Customer allowance unavailable'}, 404); a.revoked_at = iso(0); return reply({ok: true}); }
    if ((m = p.match(/^\/commerce\/programmes\/([^/]+)\/activation\/blockers$/))) {
      const org = organizes(m[1]);
      if (method === 'POST') {
        const issue = String(body.issue ?? '').trim();
        if (!issue || issue.length > 4000 || String(body.ticketReference ?? '').length > 500) return reply({error: 'Invalid activation input'}, 400);
        const al = mineAllowance(m[1]); if (!al || !milestones[m[1]] || view(al).remaining === '0') return reply({error: 'Customer allowance unavailable'}, 404);
        return reply(blockerRow(addBlocker(me.id, m[1], issue, body.ticketReference)), 201);
      }
      return reply(blockers.filter(b => b.programme_id === m![1] && (org || b.member_id === me.id)).map(blockerRow));
    }
    if ((m = p.match(/^\/commerce\/activation\/blockers\/([^/]+)\/agreements$/))) { const b = blockers.find(x => x.id === m![1] && x.member_id === me.id), a = agreements[body.agreementId]; if (!b || !a || a.member_id !== me.id) return reply({error: 'Activation agreement link unavailable'}, 404); link(a, b); return reply({ok: true}); }
    if ((m = p.match(/^\/commerce\/activation\/blockers\/([^/]+)\/outcomes$/))) {
      const b = blockers.find(x => x.id === m![1]); if (!b) return reply({error: 'Activation blocker unavailable'}, 404);
      const ok = { customer_report: ['resolved', 'unresolved'], resolution: ['resolved', 'unresolved'], milestone: ['achieved', 'not_achieved'] } as Record<string, string[]>;
      const evidence = String(body.evidence ?? '').trim();
      if (!ok[body.kind]?.includes(body.status) || !evidence || evidence.length > 4000) return reply({error: 'Invalid activation input'}, 400);
      const org = organizes(b.programme_id);
      if ((body.kind === 'customer_report') === org || (body.kind === 'customer_report' && b.member_id !== me.id)) return reply({error: 'Activation outcome authority required'}, 403);
      return reply(addEvent(b, me.id, body.kind, body.status, evidence), 201);
    }
    if ((m = p.match(/^\/commerce\/programmes\/([^/]+)\/activation\/metrics$/))) {
      if (!organizes(m[1])) return reply({error: 'Activation outcome authority required'}, 403);
      const rows = blockers.filter(b => b.programme_id === m![1]).map(blockerRow);
      const lastOf = (b: Json, k: string) => [...b.outcomes].reverse().find((e: Json) => e.kind === k)?.status;
      const spentOn = rows.reduce((n, b) => n + b.assistance.reduce((x: bigint, a: Json) => x + BigInt(a.spent_shannons), 0n), 0n);
      const sponsored = (activity[m[1]] as Json[]).filter(a => a.funding === 'sponsored');
      const all = sponsored.reduce((n, a) => n + BigInt(a.spent_shannons), 0n);
      const sponsoredSpendByService = [...new Set(sponsored.map(a => a.offer_id))].map(offerId => {
        const uses = sponsored.filter(a => a.offer_id === offerId);
        return {offerId, title: uses[0].title, kind: uses[0].kind, host: 'Maya Okafor', runs: String(uses.length),
          open: String(uses.filter(a => ['authorized', 'active', 'stopping'].includes(a.state)).length),
          spentUnits: String(uses.reduce((sum, a) => sum + BigInt(a.spent_shannons), 0n))};
      });
      const done = rows.filter(b => lastOf(b, 'resolution') === 'resolved').length;
      return reply({settlementAssetId: programmeAsset(m[1]) ?? 'CKB', sponsoredSpendByService, verified_milestones: String(rows.filter(b => b.verified_milestone).length), verified_milestone_spend_shannons: String(spentOn), cost_per_verified_milestone_shannons: rows.some(b => b.verified_milestone) ? String(rows.filter(b => b.verified_milestone).reduce((n, b) => n + b.assistance.reduce((x: bigint, a: Json) => x + BigInt(a.spent_shannons), 0n), 0n) / BigInt(rows.filter(b => b.verified_milestone).length)) : null, programme_spent_shannons: String(all), sponsored_commerce_spent_shannons: String(all), blocker_linked_spent_shannons: String(spentOn), confirmed_resolved_blockers: String(done), blockers_with_achieved_milestone: String(rows.filter(b => lastOf(b, 'milestone') === 'achieved').length), cost_per_confirmed_resolution_shannons: done ? (spentOn / BigInt(done)).toString() + '.00' : null});
    }
    if (p === '/operator/access') return requested === 'operator' || requested === 'operator-empty' ? reply({operator: true}) : reply({error: 'Operator access required'}, 403);
    if (p === '/operator/overview') {
      if (requested === 'operator-denied') return reply({error: 'Operator access required'}, 403);
      const ago = (m: number) => iso(-m * 60e3);
      const empty = requested === 'operator-empty';
      return reply({
        generatedAt: iso(-20e3), network: 'pudge-testnet', build: {commit: 'ddc038c', migrations: 45},
        health: [
          {key: 'database', label: 'Database', state: 'ok', checkedAt: ago(1), detail: 'Migration 45 applied'},
          {key: 'ledger', label: 'Payment ledger', state: 'ok', checkedAt: ago(1), detail: '0 open agreements · last backup 41 min ago'},
          {key: 'treasury', label: 'Sponsor treasury', state: 'ok', checkedAt: ago(2), detail: '2 channels ready'},
          {key: 'livekit', label: 'Live sessions', state: empty ? 'unknown' : 'ok', checkedAt: empty ? undefined : ago(2)},
          {key: 'jobs', label: 'Background jobs', state: 'ok', checkedAt: ago(1), detail: '0 failed in 24 h'},
          {key: 'relay', label: 'Public trial (Relay)', state: 'ok', checkedAt: ago(3)},
        ],
        totals: empty ? {businesses: 0, programmes: 0, customers: 0, providers: 0, committed: '0', reserved: '0', spent: '0', unallocated: '0'} : {...(tokenFixture ? {byAsset: [{settlementAssetId: 'CKB', programmes: 3, committed: '8000000000', reserved: '1100000000', spent: '2080000000', unallocated: '4400000000'}, {settlementAssetId: TOKEN, programmes: 1, committed: '1000000000', reserved: '400000000', spent: '520000000', unallocated: '500000000'}], settled: [{settlementAssetId: 'CKB', principal: '2600000000', routingFee: '30000'}, {settlementAssetId: TOKEN, principal: '520000000', routingFee: '0'}]} : {}), businesses: 3, programmes: 4, customers: 134, providers: 3, committed: '9000000000', reserved: '1500000000', spent: '2600000000', unallocated: '4900000000'},
        businesses: empty ? [] : [
          {id: 'b1', name: 'Lumen Auth', programmes: 2, state: 'live', allocated: '5000000000', reserved: '900000000', spent: '1800000000', customers: 41, incentiveCommitted: '1200000000', lastActivityAt: ago(12)},
          {id: 'b2', ...(tokenFixture ? {byAsset: [{settlementAssetId: TOKEN, allocated: '1000000000', reserved: '400000000', spent: '520000000', incentiveCommitted: '900000000'}]} : {}), name: 'Harbour Barbers', programmes: 1, state: 'live', allocated: '1000000000', reserved: '400000000', spent: '520000000', customers: 86, incentiveCommitted: '900000000', lastActivityAt: ago(95)},
          {id: 'b3', name: 'Relay', programmes: 1, state: 'paused', allocated: '3000000000', reserved: '200000000', spent: '280000000', customers: 7, incentiveCommitted: '0', lastActivityAt: ago(60 * 30)},
        ],
        providers: empty ? [] : [
          {id: 'p1', ...(tokenFixture ? {byAsset: [{settlementAssetId: 'CKB', settled: '1900000000', pending: '100000000'}, {settlementAssetId: TOKEN, settled: '120000000', pending: '0'}]} : {}), name: 'Maya Okafor', receiving: 'ready', liveReady: true, services: 3, settled: '1900000000', pending: '100000000', lastSettledAt: ago(25)},
          {id: 'p2', name: 'Grain & Line', receiving: 'control_verified', liveReady: false, services: 1, settled: '0', pending: '0', lastSettledAt: null},
          {id: 'p3', name: 'Commerce provider', receiving: 'ready', liveReady: true, services: 2, settled: '700000000', pending: '0', lastSettledAt: ago(60 * 5)},
        ],
        incentives: empty ? [] : [
          {cycleId: 'c1', ...(tokenFixture ? {settlementAssetId: TOKEN} : {}), business: 'Harbour Barbers', label: 'Get a haircut', mode: 'merchant', awarded: 12, maxAwards: 40, committed: '800000000', reserved: '200000000', spent: '240000000', redeemBy: iso(20 * 86400e3), phase: 'earning'},
          {cycleId: 'c2', business: 'Lumen Auth', label: 'Complete a purchase', mode: 'integration', awarded: 5, maxAwards: 5, committed: '100000000', reserved: '0', spent: '100000000', redeemBy: iso(-86400e3), phase: 'ended'},
        ],
        reconciliation: {settled: empty ? 0 : 38, failed: empty ? 0 : 2, inflight: 0, ambiguous: empty ? 0 : 1, openAgreements: 0, lastBackupAt: ago(41), attention: empty ? [] : [
          {agreement: '49ca0c1d', state: 'ambiguous', amount: '100000', business: 'Lumen Auth', provider: 'Maya Okafor', updatedAt: ago(60 * 20), note: 'Sender reports Inflight, receiver reports Cancelled. Status-only; it is not retried.'}]},
        trial: {places: 5, claimed: empty ? 0 : 4, remaining: empty ? 5 : 1, claimsEndAt: iso(8 * 86400e3), perCaseCap: '110000', combinedCap: '550000', spent: empty ? '0' : '300000'},
      });
    }
    if (p === '/settlement-assets') return reply([{id: 'CKB', symbol: 'CKB', name: 'CKB', decimals: 8, kind: 'native', networkGenesis: null, testnet: true}, ...(tokenFixture ? [{id: TOKEN, symbol: 'SUSD', name: 'Sapa USD', decimals: 8, kind: 'udt', networkGenesis: null, testnet: true}] : [])]);
    if (p === '/commerce-status') return reply({personalFundingReady: scenario === 'member', maxFeeShannons: '0', network: 'pudge-testnet'});
    if (p === '/commerce/owner-connections') return reply(scenario === 'member' ? [{id: 'c1', state: 'ready', network: 'pudge-testnet', fiber_public_key: '02ab…fixture'}] : []);
    if (p === '/commerce/owner-endpoints') return reply([]);
    if (/^\/commerce\/programmes\/[^/]+\/ready-services$/.test(p)) return reply([]);
    if ((m = p.match(/^\/commerce\/programmes\/([^/]+)\/offers$/))) return reply(((offers[m[1]] ?? []) as Json[]).map(o => ({...o, provider_availability: {availability: 'reachable', public_media_ready: true, checked_at: new Date().toISOString()}})));
    if (apiFail && /^\/commerce\/programmes\/[^/]+\/activity$/.test(p)) return reply({error: 'Upstream unavailable'}, 500);
    if ((m = p.match(/^\/commerce\/programmes\/([^/]+)\/activity$/))) return reply(activity[m[1]] ?? []);
    if ((m = p.match(/^\/commerce\/programmes\/([^/]+)\/budget$/))) { const paid = (Object.values(agreements) as Json[]).filter(a => a.programme_id === m![1] && a.funding === 'sponsored').reduce((n, a) => n + BigInt(a.spent_shannons), 0n); return reply({settlementAssetId: programmeAsset(m[1]) ?? 'CKB', allocation: shannons(0.5), allocated: shannons(0.5), settled: String(paid), reserved_total: shannons(0.2001), uncommitted_allocation: String(BigInt(shannons(0.2999)) - paid), unreserved_permissions: shannons(0.01), funded_liquidity: shannons(0.4), funded_liquidity_observed_at: new Date().toISOString(), spent: String(paid), reserved: shannons(0.0001), task_reserved: shannons(0.2), outstanding_reward_shannons: '5000000', observedAt: new Date().toISOString(), recent: [{id: 'r1', label: 'Resource purchase · sponsored', at: new Date().toISOString(), amount: '150000'}]}); }
    if ((m = p.match(/^\/commerce\/programmes\/([^/]+)\/sponsorships$/))) return reply([{id: 's1', title: 'Live debugging session', display_name: 'Chidi', spending_limit: '1200000', reserved: '0', spent: '300000', revoked_at: null, expires_at: new Date(Date.now() + 3600000).toISOString()}]);
    if ((m = p.match(/^\/programmes\/([^/]+)\/tasks$/))) return reply(tasks[m[1]] ?? []);
    if (p === '/member/account') return reply({rewardPayoutEnabled: true, accounts: scenario === 'member' ? [{state: 'ready', network: 'pudge-testnet', accountKind: 'external_fiber', observedLocalShannons: '48200000', inboundCapacityShannons: '90000000', verifiedAt: new Date().toISOString()}] : [], rewards: {settled_lifetime_shannons: scenario === 'new' || scenario === 'public' ? '0' : '2500000', approved_unpaid_shannons: rewards.some(r => r.state === 'approved_unpaid') ? '5000000' : '0', payout_pending_shannons: '0', needs_reconciliation_shannons: '0'}});
    if (p === '/member/account/verify-channel-closure') return reply({outputs: [{}], returnedShannons: '2399999472'});
    if (p === '/member/account/confirm-closure') return reply({error: 'Account closure is not independently confirmed yet'}, 409);
    if (p === '/member/rewards') return reply(rewards);
    if (p === '/member/browser-wallet/settings') return reply({enabled: false});
    if (/^\/communities\/[^/]+\/members$/.test(p)) return reply([{id: uuid(5), display_name: 'Chidi'}, {id: uuid(6), display_name: 'Ngozi'}]);
    if (/^\/communities\/[^/]+\/treasuries\/[^/]+\/funding$/.test(p)) { const mode = new URLSearchParams(location.search).get('funding'); return mode === 'dedicated' && tokenFixture ? reply({network: 'pudge', settlementAssetId: TOKEN, depositAddress: 'ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqfsample0fixture', custodyDescription: 'Operator-run dedicated signer (sample)', available: '765000000', reserved: '40000000', chainCapacity: null, observedAt: new Date().toISOString(), programmeLedger: {}}) : mode === 'dedicated' ? reply({network: 'Pudge', asset: 'CKB', pudgeDepositAddress: 'ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqfsample0fixture', custodyDescription: 'Operator-run dedicated signer (sample)', availableShannons: shannons(12.5), reservedShannons: shannons(0.4), observedAt: new Date().toISOString()}) : mode === 'unavailable' ? reply({error: 'Dedicated funding capacity could not be verified'}, 503) : reply({error: 'Dedicated treasury funding unavailable'}, 404); }
    if (/^\/communities\/[^/]+\/funding-options$/.test(p)) return reply({options: [{id: 'twillby-pudge-commerce', kind: 'testnet_grant', label: 'Use Twillby testnet funding', description: 'Test funds paid from a shared operator-held account (sample).', max_allocation_shannons: '500000', already_used: false}, {id: 'operator_code', kind: 'operator_code', label: 'Connect an admitted treasury', description: 'Use the enrollment code issued for your treasury.', max_allocation_shannons: null, already_used: false}]});
    if (/^\/communities\/[^/]+\/funding-grants$/.test(p) && method === 'POST') { granted = true; return reply({treasury_id: 't1', custody_description: 'Operator-held testnet treasury (sample)', node_public_key: '03cd…fixture', network_genesis: 'sample'}, 201); }
    if (/^\/communities\/[^/]+\/treasury-routes$/.test(p)) { const r = new URLSearchParams(location.search).get('routes'); return reply(r === 'signer' ? [{id: 'route-signer', custodyDescription: 'Your verified Pudge account', settlementAssetId: TOKEN, enrollmentCodeRequired: false}, {id: 'route-code', custodyDescription: 'Twillby shared test funds', settlementAssetId: 'CKB', enrollmentCodeRequired: true}] : []); }
    if (/^\/communities\/[^/]+\/treasuries$/.test(p)) return reply(scenario === 'organizer' || (scenario === 'campaign' && (granted || !new URLSearchParams(location.search).has('grant'))) ? [{treasury_id: 't1', custody_description: 'Operator-held testnet treasury (sample)', node_public_key: '03cd…fixture', settlementAssetId: tokenFixture ? TOKEN : 'CKB'}] : []);
    if ((m = p.match(/^\/commerce\/programmes\/([^/]+)\/receiving-providers$/))) { const id = programmeAsset(m[1]) ?? 'CKB'; return reply({settlementAssetId: id, providers: [{id: 'pf1', name: 'Maya Okafor', canReceive: id === 'CKB' || fixtureAsset === 'susd', hasPublishedService: true}, {id: 'pf2', name: 'Grain & Line', canReceive: id === 'CKB', hasPublishedService: false}]}); }
    if (p === '/commerce/provider-earnings') return reply(scenario === 'provider' ? [{sponsor_id: uuid(10), sponsor_name: 'Relay', network: 'pudge-testnet', settlementAssetId: 'CKB', paid_agreements: 3, settled_units: 9, provider_principal_units: '450000', provider_principal_shannons: '450000', routing_fee_units: '900', network_fee_shannons: '900', sponsor_debit_units: '450900', sponsor_debit_shannons: '450900'}, ...(tokenFixture ? [{sponsor_id: uuid(11), sponsor_name: 'Harbour Barbers', network: 'pudge-testnet', settlementAssetId: TOKEN, paid_agreements: 2, settled_units: 4, provider_principal_units: '120000000', routing_fee_units: '0', sponsor_debit_units: '120000000'}] : [])] : []);
    if (p === '/commerce/profiles') return reply(scenario === 'provider' ? [{id: 'pf1', name: 'Maya Okafor', host_account_id: 'h1', assets: [{settlementAssetId: 'CKB', state: 'reachable'}, ...(fixtureAsset === 'susd' ? [{settlementAssetId: TOKEN, state: 'reachable'}] : fixtureAsset === 'down' ? [{settlementAssetId: TOKEN, state: 'unavailable'}] : [])]}] : enrolledProvider ? [{id: 'pf9', name: 'Fixture Studio', host_account_id: 'h9', assets: [{settlementAssetId: 'CKB', state: 'reachable'}]}] : []);
    if (p === '/commerce/provider-accounts') return reply(scenario === 'new' ? [{id: uuid(600), fiber_public_key: '02' + 'ab'.repeat(32), network: 'pudge-testnet'}] : []);
    if (p === '/commerce/provider-transports') return reply(scenario === 'new' && !enrolledProvider ? [{id: 'pudge-gateway', destination: '02' + 'ab'.repeat(32), network: 'pudge-testnet', accountId: uuid(600)}] : []);
    if (p === '/commerce/provider-enrollments' && method === 'POST') { if (body.transportId !== undefined || !body.accountId) return reply({error: 'Verified provider membership required'}, 400); enrolledProvider = true; return reply({id: 'pf9', name: body.name}, 201); }
    if ((m = p.match(/^\/tasks\/([^/]+)\/submissions$/))) return method === 'POST' ? reply({ok: true}) : reply([{id: 'sub1', display_name: 'Chidi', contribution: 'Found 3 keyboard traps in the agenda editor and drafted fixes.', state: 'submitted', reward_state: null}]);
    if ((m = p.match(/^\/commerce\/agreements\/([^/]+)\/planner-return$/))) return failPay || !agreements[m[1]] ? reply({error: 'Return is not available'}, 409) : reply({url: location.origin + '/app?fixture=' + scenario + '&returned=1'});
    if ((m = p.match(/^\/commerce\/offers\/([^/]+)\/publish$/)) && method === 'POST') {
      const forCampaign = Object.entries(offers).find(([, entries]) => entries.some(offer => offer.id === m![1]));
      if (!forCampaign || !organizes(forCampaign[0])) return reply({error: 'Service unavailable'}, 404);
      const offer = forCampaign[1].find(offer => offer.id === m![1])!;
      offer.state = 'published';
      return reply(offer);
    }
    if (p === '/commerce/agreements' && method === 'POST') {
      const offer = Object.values(offers).flat().find((o: any) => o.id === body.offerId) as Json;
      const prog = Object.keys(offers).find(k => (offers[k] as Json[]).some(o => o.id === offer.id))!;
      const a: Json = {id: crypto.randomUUID(), programme_id: prog, offer_id: offer.id, kind: offer.kind, state: 'authorized', title: offer.title, funding: body.funding, member_id: me.id, host_id: offer.host_id, cap_shannons: body.cap, spent_shannons: '0', reserved_shannons: body.cap, network: 'pudge-testnet', requirements: offer.requirements, review_seconds: offer.review_seconds, outcome_authority: offer.outcome_authority, units: [], outcome: null, key: body.key, created_at: new Date().toISOString()};
      if (body.funding === 'sponsored') { const al = mineAllowance(prog); const v = al && view(al); const own = v?.offers.find(o => o.offer_id === offer.id); if (!v || !own || BigInt(v.remaining) < BigInt(body.cap) || BigInt(own.spending_limit) - BigInt(own.spent) - BigInt(own.reserved) < BigInt(body.cap)) return reply({error: 'Customer allowance unavailable or exhausted'}, 409); }
      if (body.blockerId) { const b = blockers.find(x => x.id === body.blockerId && x.member_id === me.id); if (!b) return reply({error: 'Activation agreement link unavailable'}, 404); link(a, b); }
      agreements[a.id] = a; sync(a); return reply(a, 201);
    }
    if ((m = p.match(/^\/commerce\/agreements\/([^/]+)(?:\/(start|stop|media-token|consent|notes))?$/))) {
      const a = agreements[m[1]]; if (!a) return reply({error: 'Not found'}, 404);
      if (m[2] === 'start') {
        if (a.kind === 'session') { a.state = 'active'; a.sessionEnteredAt ??= new Date().toISOString(); tick(a); }
        else if (a.kind === 'resource' && failPay) { a.state = 'failed'; a.units = [{id: crypto.randomUUID(), sequence: 1, state: 'failed', amount_shannons: a.cap_shannons}]; }
        else if (a.kind === 'resource') { a.state = 'finished'; a.spent_shannons = a.cap_shannons; a.units = [{id: crypto.randomUUID(), sequence: 1, state: 'settled', amount_shannons: a.cap_shannons, actual_fee_shannons: '0', payment_hash: '0x5b…fixture', provider_receipt: true, delivery: {markdown: doc}}]; }
        else { a.state = 'active'; a.units = [{id: crypto.randomUUID(), sequence: 1, state: 'held', amount_shannons: a.cap_shannons, input: body, outcome_deadline: new Date(Date.now() + a.review_seconds * 1000).toISOString()}]; }
        sync(a); return reply(a);
      }
      if (m[2] === 'stop') { a.state = 'stopping'; sync(a); setTimeout(() => { a.state = 'finished'; sync(a); }, 2500); return reply(a); }
      if (m[2] === 'media-token') return reply({url: '', token: ''});
      return reply(a);
    }
    if ((m = p.match(/^\/programmes\/([^/]+)\/invitations$/)) && method === 'POST') return reply({token: 'E'.repeat(43), expiresIn: '7 days'}, 201);
    if ((m = p.match(/^\/invitations\/([^/]+)$/)) && method === 'GET') {
      const inv = invitations.find(x => x.token === m![1]);
      if (!inv && scenario !== 'invite') return reply({error: 'Invitation preview unavailable'}, 404);
      if (inv && (inv.revoked_at || inv.used_by || Date.parse(inv.expires_at) <= Date.now())) return reply({error: 'Invitation preview unavailable'}, 404);
      const pid = inv?.programme_id ?? uuid(20);
      return reply({settlementAssetId: programmeAsset(uuid(20)) ?? 'CKB', sponsor_name: 'Relay', programme_name: 'Customer Rescue', spending_limit: inv?.spending_limit ?? '1200000', milestone_definition: milestones[pid]?.definition ?? null, expires_at: inv?.expires_at ?? iso(3 * 86400e3), allowance_expires_at: inv?.allowance_expires_at ?? iso(14 * 86400e3)});
    }
    if ((m = p.match(/^\/commerce\/programmes\/([^/]+)\/activation\/incentive-cycles$/))) {
      if (method === 'GET') return reply(cycles);
      const merchant = body.confirmationMode === 'merchant';
      const cycle = {settlementAssetId: tokenFixture ? TOKEN : undefined, id: uuid(900 + cycles.length), integrationId: uuid(950 + cycles.length), name: body.integration?.name ?? 'Benefit', label: body.label ?? null, activity: body.activity, threshold: body.threshold, maxAwards: body.maxAwards, awarded: 0, unlocked: 0, participants: 0, redeemed: 0, reserved: '0', spent: '0', closesAt: body.closesAt, redeemBy: body.redeemBy, closedAt: null, awardShannons: body.integration?.spendingLimit ?? '1000', confirmationMode: merchant ? 'merchant' : 'integration', revokedAt: null};
      cycles.unshift(cycle);
      return reply({...cycle, ...(merchant ? {} : {secret: btoa(crypto.randomUUID() + crypto.randomUUID()).replace(/[=+/]/g, 'x').slice(0, 43)})}, 201);
    }
    if ((m = p.match(/^\/commerce\/programmes\/([^/]+)\/activation\/incentive-cycles\/([^/]+)\/close$/)) && method === 'POST') {
      const c = cycles.find((x: any) => x.id === m![2]); if (!c) return reply({error: 'Incentive cycle unavailable'}, 409); c.closedAt = iso(0); return reply({id: c.id, closedAt: c.closedAt});
    }
    if (p === '/commerce/merchant-benefits' && method === 'GET') return reply(passes.map(x => ({passId: x.passId, cycleId: x.cycleId, label: x.label, activity: 'purchase.completed', threshold: x.threshold, redeemBy: x.redeemBy, name: x.name, settlementAssetId: tokenFixture ? TOKEN : undefined, businessName: String(x.name).split(' · ')[0], progress: x.progress, unlocked: x.progress >= x.threshold})));
    if ((m = p.match(/^\/commerce\/merchant-benefits\/([^/]+)(?:\/(join|confirm|handoff))?$/))) {
      const cid = m[1], action = m[2] ?? 'status';
      let pass = action === 'confirm' ? passes.find(x => x.passId === body.passId) : passes.find(x => x.cycleId === cid);
      const cyc = cycles.find((x: any) => x.id === cid);
      if (!pass && action === 'join' && cyc) { pass = {passId: crypto.randomUUID(), cycleId: cid, label: cyc.label ?? cyc.activity, threshold: cyc.threshold, redeemBy: cyc.redeemBy, name: cyc.name, progress: 0, award: cyc.awardShannons, refs: [], ended: false}; passes.push(pass); cyc.participants++; }
      if (!pass && action === 'confirm' && cyc) { pass = {passId: body.passId, cycleId: cid, label: cyc.label ?? cyc.activity, threshold: cyc.threshold, redeemBy: cyc.redeemBy, name: cyc.name, progress: 0, award: cyc.awardShannons, refs: [], ended: false}; passes.push(pass); cyc.participants++; }
      if (!pass) return reply({error: 'Incentive cycle unavailable'}, 409);
      let eventStatus = 'counted', alreadyCounted = false;
      if (action === 'confirm') { const ref = String(body.reference ?? '').trim().toLowerCase(); if (!ref) return reply({error: 'Invalid activation input'}, 400);
        const other = passes.find(x => x !== pass && x.cycleId === cid && x.refs.includes(ref)); if (other) return reply({error: 'Incentive event conflict'}, 409);
        if (pass.refs.includes(ref)) { eventStatus = 'duplicate'; alreadyCounted = true; } else if (cyc && (cyc.closedAt || Date.parse(cyc.closesAt) <= Date.now())) eventStatus = 'closed'; else if (pass.progress >= pass.threshold) eventStatus = 'complete';
        else { pass.refs.push(ref); pass.progress++; if (cyc && pass.progress === pass.threshold) cyc.unlocked++; } }
      const state = pass.ended ? 'expired' : pass.progress >= pass.threshold ? 'unlocked' : 'earning';
      if (action === 'handoff') { if (state !== 'unlocked') return reply({error: 'Incentive award required'}, 409); return reply({caseId: uuid(500), path: '/app/sponsored?fixture=sponsored&state=reward#handoff=fixture', expiresAt: iso(300e3), passId: pass.passId}); }
      return reply({...(action === 'confirm' ? {eventStatus, alreadyCounted} : {}), ...(state === 'unlocked' && new URLSearchParams(location.search).get('resume') ? {activeAgreement: {id: uuid(700), kind: 'session', state: 'active', consentUntil: null}} : {}), settlementAssetId: tokenFixture ? TOKEN : undefined, cycleId: pass.cycleId, passId: pass.passId, confirmationMode: 'merchant', activity: 'purchase.completed', label: pass.label, progress: pass.progress, threshold: pass.threshold, state, redeemBy: pass.redeemBy, awardShannons: pass.award ?? '1500000'});
    }
    if ((m = p.match(/^\/commerce\/programmes\/([^/]+)\/activation\/incentive-cycles\/([^/]+)\/passes$/))) {
      if (!organizes(m[1])) return reply({error: 'Forbidden'}, 403);
      const rows = passes.filter(x => x.cycleId === m![2]).map((x, i) => ({passId: x.passId, joinedAt: iso(-(i + 1) * 3600e3), progress: x.progress, threshold: x.threshold, unlocked: x.progress >= x.threshold}));
      return reply({threshold: rows[0]?.threshold ?? 3, items: rows.map(({threshold, ...r}) => r), nextCursor: null});
    }
    if ((m = p.match(/^\/commerce\/programmes\/([^/]+)\/activation\/integrations$/))) {
      const pr = Object.values(programmes).flat().find((x: any) => x.id === m![1]) as Json | undefined;
      if (!organizes(m[1]) || pr?.status !== 'published' || !milestones[m[1]]) return reply({error: 'Activation offers unavailable'}, 409);
      if (!String(body.name ?? '').trim() || !(BigInt(body.spendingLimit ?? 0) > 0n) || !body.offers?.length) return reply({error: 'Invalid activation input'}, 400);
      const rec = {id: crypto.randomUUID(), programme_id: m[1], name: body.name, expires_at: iso(30 * 86400e3), revoked_at: null, return_url: body.returnUrl ?? null}; integrations.push(rec);
      return reply({id: rec.id, name: body.name, expires_at: rec.expires_at, secret: btoa(crypto.randomUUID() + crypto.randomUUID()).replace(/[=+/]/g, 'x').slice(0, 43)}, 201);
    }
    if ((m = p.match(/^\/commerce\/programmes\/([^/]+)\/activation\/integrations\/([^/]+)\/revoke$/))) { const r = integrations.find(i => i.id === m![2]); if (r) r.revoked_at = iso(0); return reply({id: m[2], revoked_at: iso(0)}); }
    if ((m = p.match(/^\/commerce\/programmes\/([^/]+)\/activation\/integrations\/([^/]+)\/rotate$/))) return reply({secret: btoa(crypto.randomUUID() + crypto.randomUUID()).replace(/[=+/]/g, 'x').slice(0, 43)});
    if ((m = p.match(/^\/commerce\/activation\/allowances\/([^/]+)\/adjustments$/))) {
      const a = allowances.find(x => x.id === m![1]); if (!a || a.revoked_at) return reply({error: 'Customer allowance cannot be adjusted'}, 409);
      const amount = BigInt(body.amount ?? 0); if (!(amount > 0n) || !body.key) return reply({error: 'Invalid activation input'}, 400);
      const expired = Date.parse(a.expires_at) <= Date.now();
      if (body.kind === 'top_up') { if (expired) return reply({error: 'Customer allowance cannot be adjusted'}, 409); a.spending_limit = String(BigInt(a.spending_limit) + amount); for (const k of Object.keys(a.caps ?? {})) a.caps[k] = String(BigInt(a.caps[k]) + amount); }
      else if (body.kind === 'renew') { if (!expired) return reply({error: 'Customer allowance cannot be adjusted'}, 409); a.spending_limit = String(BigInt(a.spent ?? 0) + amount); a.expires_at = body.expiresAt; }
      else return reply({error: 'Invalid activation input'}, 400);
      return reply({allowanceId: a.id, kind: body.kind});
    }
    if (p === '/commerce/external-checkout/context' && method === 'POST') return body.plannerRequest === 'bad' ? reply({error: 'External checkout context unavailable'}, 404) : reply({external_app: {name: 'Workshop Planner', origin: 'https://planner.example.test'}, offer_id: body.offerId, expires_at: iso(600000)});
    if ((m = p.match(/^\/invitations\/([^/]+)\/join$/))) {
      let inv = invitations.find(x => x.token === m![1]);
      if (!inv && scenario === 'invite') { const al0 = mineAllowance(uuid(20)); if (!al0) { const a2 = addAllowance(me.id, uuid(20), 1200000, {[uuid(30)]: '1200000', [uuid(31)]: '600000', [uuid(32)]: '300000'}); joined = true; if (!communities.length) communities.push({id: uuid(10), name: 'Relay', role: 'member'}); return reply({communityId: uuid(10), programmeId: uuid(20), allowanceId: a2.id}); } }
      if (!inv || inv.revoked_at || (inv.used_by && inv.used_by !== me.id) || Date.parse(inv.expires_at) <= Date.now() || (inv.recipient_id && inv.recipient_id !== me.id)) return reply({error: 'Invitation invalid or used'}, 400);
      let al = mineAllowance(inv.programme_id);
      if (!al) { const caps: Record<string, string> = {}; for (const o of inv.offers) caps[o.offerId] = o.spendingLimit ?? inv.spending_limit; al = addAllowance(me.id, inv.programme_id, Number(inv.spending_limit), caps); al.expires_at = inv.allowance_expires_at; inv.used_by = me.id; }
      joined = true; if (!communities.some(c => (programmes[c.id] as Json[] ?? []).some(x => x.id === inv.programme_id))) communities.push({id: uuid(10), name: 'Relay', role: 'member'});
      const cid = communities.find(c => (programmes[c.id] as Json[] ?? []).some(x => x.id === inv.programme_id))?.id ?? uuid(10);
      return reply({communityId: cid, programmeId: inv.programme_id, allowanceId: al.id});
    }
    if (method !== 'GET') return reply({ok: true});
    return reply({error: 'No fixture for ' + p}, 404);
  };
}
