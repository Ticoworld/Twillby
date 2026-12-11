import React, {useMemo, useState} from 'react';
import {CKB_ID, formatUnitsExact, parseUnits, units} from '../asset.js';
import {AssetNote, UNAVAILABLE, useAssetMoney} from './assets.js';
import type {ProgrammeView} from '../consumer-data.js';
import {Icon} from './art.js';
import {explain} from './activation.js';
import {Button, Empty, Segmented, useApp, useAction, useFetch} from './core.js';
import {api} from '../api.js';
import {ConfirmPanel, CycleCard, PassList, PassPreview, SharePanel, phaseOf, type Cycle} from './merchant.js';

import {when} from './merchant.js';
/** What a business can reward. The key is the stable name its own server reports; the sentence is what customers read. */
const KINDS = [
  ['purchase', 'Complete a purchase', 'purchase.completed', 'purchases'],
  ['visit', 'Come back and use the product', 'visit.completed', 'visits'],
  ['renewal', 'Renew or stay subscribed', 'subscription.renewed', 'renewals'],
  ['referral', 'Refer a friend', 'referral.completed', 'referrals'],
  ['review', 'Leave a review', 'review.published', 'reviews'],
  ['event', 'Attend an event or class', 'event.attended', 'events'],
  ['custom', 'Something else', '', 'times'],
] as const;

const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const end = (d: string) => new Date(d + 'T23:59:59').toISOString();
const CAP_DAYS = 29;

const bodyOf = (cycleId: string, activity: string) => ({
  events: `{"cycleId":"${cycleId}","subject":"customer-8421-a1b2c3","eventId":"order-77120-paid-01","activity":"${activity}"}`,
  status: `{"cycleId":"${cycleId}","subject":"customer-8421-a1b2c3"}`,
});
const code = (origin: string, cycleId: string, activity: string, lang: 'curl' | 'node') => {
  const b = bodyOf(cycleId, activity), root = origin + '/api/sponsor-integrations/incentives/';
  if (lang === 'node') return `// Server only. Check the activity in your own records first, then report it.
const call = (action, body) => fetch('${root}' + action, {
  method: 'POST',
  headers: {Authorization: 'Bearer ' + process.env.TWILLBY_KEY, 'Content-Type': 'application/json'},
  body: JSON.stringify({cycleId: '${cycleId}', subject: customer.id, ...body}),
}).then(r => r.json());

// 1. Your own record shows the customer did it. Use that record's id as eventId.
await call('events', {eventId: order.id, activity: '${activity}'}); // → {progress, threshold, state}

// 2. Show progress in your product.
const status = await call('status', {});   // state: earning | unlocked | capacity_exhausted | expired

// 3. When state is "unlocked", send the customer to their benefit.
const {url} = await call('handoff', {});   // redirect the customer to url`;
  const head = '-H "Authorization: Bearer $TWILLBY_KEY" -H "Content-Type: application/json"';
  return `# 1. Report an activity your own records confirm (one eventId per real event)
curl -X POST ${root}events \\
  ${head} \\
  -d '${b.events}'
# 200 {"progress":2,"threshold":3,"state":"earning","redeemBy":"…","awardUnits":"…"}

# 2. Read progress to show it in your product
curl -X POST ${root}status \\
  ${head} \\
  -d '${b.status}'

# 3. Once state is "unlocked", get the customer's private link
curl -X POST ${root}handoff \\
  ${head} \\
  -d '${b.status}'
# 200 {"caseId":"…","url":"${origin}/app/sponsored#handoff=…","expiresAt":"…"}`;
};

/** Organizer: a benefit programme customers earn by doing something that matters to the business. The business confirms activity itself by default, or connects its own product to confirm automatically. */
export function Benefits({view}: {view: ProgrammeView}) {
  const {run, toast, data, search} = useApp();
  const money = useAssetMoney(view.programme.settlementAssetId), asset = money.asset;
  // Token routes carry no routing fee in the first release; the CKB network fee applies only to CKB programmes.
  const fee = asset?.id === CKB_ID ? BigInt(data?.status.maxFeeShannons ?? '0') : 0n;
  const [busy, act] = useAction(run);
  const pid = view.programme.id, business = view.community.name;
  const offers = view.offers.filter(o => o.state === 'published');
  const published = view.programme.status === 'published';
  const budget = useFetch(() => api<any>('/commerce/programmes/' + pid + '/budget'), [pid]);
  const server = useFetch(() => api<Cycle[]>('/commerce/programmes/' + pid + '/activation/incentive-cycles'), [pid], 20000);
  const q = new URLSearchParams(search);
  type Panel = {k: 'home'} | {k: 'new'; repeat?: Cycle} | {k: 'confirm'; cycle?: string; pass?: string} | {k: 'share'; cycle: Cycle} | {k: 'passes'; cycle: Cycle} | {k: 'code'; cycle: Cycle; secret?: string};
  const [panel, setPanel] = useState<Panel>(q.get('pass') ? {k: 'confirm', cycle: q.get('cycle') ?? undefined, pass: q.get('pass') ?? undefined} : {k: 'home'});
  const list = server.value ?? [];
  const path = '/commerce/programmes/' + pid + '/activation/incentive-cycles';
  const copy = async (text: string, what: string) => { try { await navigator.clipboard.writeText(text); toast(what + ' copied'); } catch { toast('Copy failed. Select the text instead.', 'bad'); } };
  const reloadAll = () => { void server.reload(); void budget.reload(); };
  const room = budget.value ? BigInt(budget.value.allocation) - BigInt(budget.value.spent) - BigInt(budget.value.reserved) - BigInt(budget.value.task_reserved) - BigInt(budget.value.unreserved_permissions ?? '0') : null;

  if (!asset) return money.loaded ? <Empty spot="community" title="This campaign's asset is not recognised"><p>The campaign is funded in an asset this version of Twillby does not know, so amounts and benefits are hidden rather than guessed. Reload, or ask the Twillby team.</p></Empty> : <div className="skel" style={{height: 240}} />;
  if (!published) return <Empty spot="community" title="Activate the campaign first"><p>A benefit is paid from the campaign budget, so the campaign has to be active with experts approved.</p></Empty>;
  if (!offers.length) return <Empty spot="community" title="Approve a service first"><p>Customers redeem a benefit through the services you approved. Approve at least one expert on the Experts tab, then come back.</p></Empty>;

  const openMerchant = list.filter(c => c.confirmationMode === 'merchant' && phaseOf(c) === 'earning');
  const totals = list.reduce((t, c) => ({customers: t.customers + (c.participants ?? 0), unlocked: t.unlocked + (c.unlocked ?? 0), spent: t.spent + BigInt(c.spent ?? '0')}), {customers: 0, unlocked: 0, spent: 0n});
  const back = () => { setPanel({k: 'home'}); reloadAll(); };

  return <div className="integ">
    <header className="integ-h"><span className="eyebrow">Customer benefits</span><h2>Bring customers back with a benefit they earn</h2>
      <p className="muted">Pick what a customer does, such as a purchase, a visit or a referral. When they have done it enough times, they unlock help paid for by you.</p>
      <p className="small" style={{margin: 0}}>Paid in <b>{asset.symbol}</b>, the asset of this campaign's budget. Every benefit, service and payment in this campaign uses it.</p><AssetNote asset={asset} /></header>

    {panel.k === 'new' && <NewBenefit key={panel.repeat?.id ?? 'new'} {...{view, offers, fee, room, business, path, asset}} repeat={panel.repeat} onCancel={back}
      onMade={(cycle) => { reloadAll(); setPanel(cycle.confirmationMode === 'merchant' ? {k: 'share', cycle} : {k: 'code', cycle, secret: cycle.secret}); }} copy={copy} />}
    {panel.k === 'confirm' && <ConfirmPanel cycles={openMerchant} start={panel} onClose={back} />}
    {panel.k === 'passes' && <PassList programmeId={pid} cycle={panel.cycle} onClose={back} onConfirm={passId => setPanel({k: 'confirm', cycle: panel.cycle.id, pass: passId})} />}
    {panel.k === 'share' && <><p className="confirm-ok" role="status"><Icon name="check" size={22} /><span><b>Your benefit is live.</b> {(() => { try { return money(String(units(panel.cycle.awardUnits ?? panel.cycle.awardShannons) * BigInt(panel.cycle.maxAwards))); } catch { return UNAVAILABLE; } })()} is set aside from your campaign budget. Invite customers below, then confirm their visits as they happen.</span></p>
      <SharePanel cycle={panel.cycle} business={business} onClose={back} /></>}
    {panel.k === 'code' && <ConnectPanel cycle={panel.cycle} secret={panel.secret} copy={copy} onClose={back} />}

    {panel.k === 'home' && <>
      <div className="row wrap" style={{gap: 10}}>
        <Button tone="primary" onClick={() => setPanel({k: 'new'})}><Icon name="plus" size={18} fill={false} />New benefit</Button>
        {openMerchant.length > 0 && <Button tone="soft" onClick={() => setPanel({k: 'confirm'})}>Confirm a visit</Button>}
      </div>
      {server.error && <p role="alert" className="notice warn"><Icon name="alert" size={20} /><span>Your benefits could not be loaded. <button className="link" onClick={() => void server.reload()}>Retry</button></span></p>}
      {server.loading && !server.value && <div className="skel" style={{height: 160}} />}
      {server.value && !list.length && <section className="mcard"><h3>Start with one simple benefit</h3><p className="muted" style={{margin: 0}}>For example: after 5 visits, a customer unlocks help worth a few CKB. You choose what counts and how many customers can earn it. You pay only for services customers actually use.</p>
        <div><Button tone="primary" onClick={() => setPanel({k: 'new'})}>Create the first benefit</Button></div></section>}
      {list.length > 0 && <div className="mstats mcard" aria-label="All benefits"><div><b>{totals.customers}</b><small>customers started</small></div><div><b>{totals.unlocked}</b><small>benefits unlocked</small></div><div><b className="num">{money(String(totals.spent))}</b><small>spent so far</small></div><div><b className="num">{room !== null ? money(String(room > 0n ? room : 0n)) : '—'}</b><small>budget still free</small></div></div>}
      {(() => {
        const card = (c: Cycle) => <CycleCard key={c.id} c={c} business={business} busy={busy}
          onConfirm={() => setPanel({k: 'confirm', cycle: c.id})} onShare={() => setPanel({k: 'share', cycle: c})} onCode={() => setPanel({k: 'code', cycle: c})} onPasses={() => setPanel({k: 'passes', cycle: c})}
          onRepeat={() => setPanel({k: 'new', repeat: c})}
          onClose={() => { if (window.confirm('Stop new progress for this benefit? Customers who already unlocked can still use theirs, and unused places are released.')) void act(async () => { await api(path + '/' + c.id + '/close', 'POST', {}); reloadAll(); }); }} />;
        const live = list.filter(c => !['ended', 'stopped'].includes(phaseOf(c))), past = list.filter(c => ['ended', 'stopped'].includes(phaseOf(c)));
        return <>{live.length > 0 && <div className="mgrid">{live.map(card)}</div>}
          {past.length > 0 && <details className="more" open={!live.length || undefined}><summary>Past benefits ({past.length})</summary><div className="mgrid" style={{marginTop: 10}}>{past.map(card)}</div></details>}</>;
      })()}
    </>}
  </div>;
}

type Made = Cycle;
function NewBenefit({view, offers, fee, room, business, path, repeat, onCancel, onMade, copy, asset}: {asset: import('../asset.js').Asset; view: ProgrammeView; offers: ProgrammeView['offers']; fee: bigint; room: bigint | null; business: string; path: string; repeat?: Cycle; onCancel: () => void; onMade: (c: Made) => void; copy: (t: string, w: string) => Promise<void>}) {
  const {run} = useApp();
  const [busy, act] = useAction(run);
  const [mode, setMode] = useState<'merchant' | 'integration'>(repeat?.confirmationMode ?? 'merchant');
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>('purchase');
  const preset = KINDS.find(k => k[0] === kind)!;
  const [custom, setCustom] = useState('');
  const [count, setCount] = useState(repeat ? String(repeat.threshold) : '3');
  const money = useAssetMoney(asset.id);
  const [limit, setLimit] = useState(repeat ? formatUnitsExact(repeat.awardUnits ?? repeat.awardShannons, asset).replace(' ' + asset.symbol, '').replace(/,/g, '') : '');
  const [awards, setAwards] = useState(repeat ? String(repeat.maxAwards) : '20');
  const [closes, setCloses] = useState(day(14));
  const [redeem, setRedeem] = useState(day(CAP_DAYS));
  const [returnUrl, setReturnUrl] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [label, setLabel] = useState(repeat?.label ?? '');
  const [error, setError] = useState('');
  const text = (label.trim() || (kind === 'custom' ? custom.trim() : preset[1]));
  const slug = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const activity = repeat?.activity ?? (mode === 'merchant' ? (kind === 'custom' ? (slug ? 'custom.' + slug : '') : preset[2]) : kind === 'custom' ? custom.trim() : preset[2]);
  const chosen = picked.length ? picked : offers.map(o => o.id);
  const n = Number(count), a = Number(awards);
  const amount = useMemo(() => { try { return parseUnits(limit.trim(), asset); } catch { return ''; } }, [limit]);
  const total = amount && a > 0 ? BigInt(amount) * BigInt(Math.floor(a)) : 0n;
  const over = room !== null && total > room;
  const cheapest = offers.filter(o => chosen.includes(o.id)).reduce<bigint | null>((m, o) => { const cost = BigInt(o.rate_shannons) + fee; return m === null || cost < m ? cost : m; }, null);
  const tooSmall = !repeat && !!amount && cheapest !== null && BigInt(amount) < cheapest;
  const valid = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,79}$/.test(activity) && !!text && Number.isInteger(n) && n >= 1 && n <= 1000 && Number.isInteger(a) && a >= 1 && a <= 100000 && !!amount && chosen.length > 0 && closes < redeem && redeem <= day(CAP_DAYS) && closes > day(0);
  const noun = kind === 'custom' ? 'times' : preset[3];
  const create = () => act(async () => {
    setError('');
    try {
      const cycle = await api<Cycle>(path, 'POST', {
        ...(repeat ? {integrationId: repeat.integrationId} : {integration: {name: (business + ' · ' + text).slice(0, 120), spendingLimit: amount, returnUrl: mode === 'integration' ? returnUrl.trim() || undefined : undefined, offers: chosen.map(offerId => ({offerId}))}}),
        activity, label: text.slice(0, 120), confirmationMode: mode, threshold: n, maxAwards: a, closesAt: end(closes), redeemBy: end(redeem),
      });
      onMade({...cycle, confirmationMode: cycle.confirmationMode ?? mode});
    } catch (e) { setError(friendly((e as Error).message)); }
  });
  return <div className="integ-grid">
    <form className="col" style={{gap: 18}} onSubmit={e => { e.preventDefault(); if (valid && !over && !tooSmall) void create(); }}>
      {repeat && <p className="notice" role="note"><Icon name="refresh" size={20} /><span>Running “{repeat.label ?? repeat.activity}” again with the same funding per customer and services. Change the dates or numbers below.</span></p>}
      {!repeat && <section className="panel col" style={{gap: 10}} aria-labelledby="b0"><h3 id="b0" style={{margin: 0}}>Who confirms what customers did?</h3>
        <div className="modes"><button type="button" className="mode" aria-pressed={mode === 'merchant'} onClick={() => setMode('merchant')}><b>I confirm it</b><span>Scan a customer’s pass, or paste their code, when they buy or visit. No setup.</span></button>
          <button type="button" className="mode" aria-pressed={mode === 'integration'} onClick={() => setMode('integration')}><b>My product reports it</b><span>Your own server reports each verified event with a private key.</span></button></div></section>}
      <section className="panel col" style={{gap: 12}} aria-labelledby="b1"><h3 id="b1" style={{margin: 0}}>What should customers do?</h3>
        {!repeat && <div className="chips" role="group" aria-label="Qualifying activity">{KINDS.map(([k, name]) => <button type="button" key={k} className={'chip' + (kind === k ? ' on' : '')} aria-pressed={kind === k} onClick={() => setKind(k)}>{name}</button>)}</div>}
        <div className="row wrap" style={{gap: 12}}>
          <label className="field" style={{flex: '0 0 120px'}}>How many times<input inputMode="numeric" value={count} onChange={e => setCount(e.target.value)} required /></label>
          <label className="field" style={{flex: '1 1 220px'}}>What customers see<input maxLength={120} value={label} onChange={e => setLabel(e.target.value)} placeholder={kind === 'custom' ? 'e.g. Get a haircut' : preset[1]} required={kind === 'custom' && !repeat} /></label>
        </div>
        {mode === 'integration' && !repeat && (kind === 'custom'
          ? <label className="field">Name your server will report<input value={custom} onChange={e => setCustom(e.target.value)} placeholder="class.attended" maxLength={80} required /><small>Letters, digits, dots and dashes.</small></label>
          : <label className="field">Name your server will report<input value={activity} readOnly aria-readonly="true" /><small>Your server sends this each time a customer does it.</small></label>)}
        <p className="muted small" style={{margin: 0}}>A customer unlocks the benefit after {n >= 1 ? n : 'a number of'} {n === 1 && kind !== 'custom' ? noun.replace(/s$/, '') : noun}. {mode === 'merchant' ? <><b>You confirm each one</b>, not the customer.</> : <><b>Your own system confirms each one</b>, not the customer.</>} Each receipt or event counts once.</p>
      </section>
      <section className="panel col" style={{gap: 12}} aria-labelledby="b2"><h3 id="b2" style={{margin: 0}}>What do they unlock?</h3>
        <div className="row wrap" style={{gap: 12}}>
          <label className="field" style={{flex: '1 1 160px'}}>Most each customer can use ({asset.symbol})<input inputMode="decimal" value={limit} disabled={!!repeat} onChange={e => setLimit(e.target.value)} placeholder="e.g. 20" required /></label>
          <label className="field" style={{flex: '1 1 140px'}}>Customers who can unlock<input inputMode="numeric" value={awards} onChange={e => setAwards(e.target.value)} required /></label>
        </div>
        {!repeat && (offers.length > 1 ? <fieldset className="pick"><legend>Services they can use</legend>{offers.map(o => <label key={o.id}><input type="checkbox" checked={chosen.includes(o.id)} onChange={() => setPicked(chosen.includes(o.id) ? chosen.filter(x => x !== o.id) : [...chosen, o.id])} />{o.host} · {o.title}</label>)}</fieldset>
          : <p className="muted small" style={{margin: 0}}>Customers can use <b>{offers[0].title}</b>.</p>)}
      </section>
      <section className="panel col" style={{gap: 12}} aria-labelledby="b3"><h3 id="b3" style={{margin: 0}}>For how long?</h3>
        <div className="row wrap" style={{gap: 12}}>
          <label className="field" style={{flex: '1 1 160px'}}>Customers can earn until<input type="date" value={closes} min={day(1)} max={redeem} onChange={e => setCloses(e.target.value)} required /></label>
          <label className="field" style={{flex: '1 1 160px'}}>They can use it until<input type="date" value={redeem} min={closes} max={day(CAP_DAYS)} onChange={e => setRedeem(e.target.value)} required /></label>
        </div>
        {mode === 'integration' && !repeat && <label className="field">Where should customers return to? <span className="muted">(optional)</span><input type="url" inputMode="url" value={returnUrl} onChange={e => setReturnUrl(e.target.value)} placeholder="https://yourapp.example/account" /></label>}
      </section>
      <section className={'panel col' + (over ? ' bad' : '')} style={{gap: 8}} aria-label="What you are committing"><h3 style={{margin: 0}}>What this commits</h3>
        {total > 0n ? <div className="mstats"><div><b className="num">{money(String(total))}</b><small>set aside when you publish</small></div><div><b className="num">{room !== null ? money(String(room - total > 0n ? room - total : 0n)) : '—'}</b><small>budget free after</small></div><div><b className="num">{money(amount)}</b><small>most per customer</small></div></div>
          : <p className="muted small" style={{margin: 0}}>Enter an amount and a number of customers to see the commitment.</p>}
        <p className={'small ' + (over ? '' : 'muted')} role={over ? 'alert' : 'note'} style={{margin: 0}}>{over ? 'That is more than your free budget. Lower the amount or the number of customers.' : 'You only pay for services customers actually use. Places nobody unlocks, and unlocked benefits that go unused, are released back to your budget.'}</p>
      </section>
      {tooSmall && <p className="notice bad" role="alert">The cheapest selected service needs {money(String(cheapest))}. Raise the amount or choose another service.</p>}
      {error && <p className="notice bad" role="alert"><Icon name="alert" size={18} /><span>{error}</span></p>}
      <div className="row wrap" style={{gap: 10}}><Button tone="primary" busy={busy} disabled={!valid || over || tooSmall}>Publish benefit</Button><Button tone="line" type="button" onClick={onCancel}>Cancel</Button>
        {!valid && <small className="muted">{!text ? 'Say what customers do.' : closes >= redeem ? 'Using must end after earning ends.' : 'Check the numbers and dates.'}</small>}</div>
    </form>
    {mode === 'merchant' ? <PassPreview business={business} label={text} count={n} limit={amount} until={redeem} assetId={asset.id} /> : <Preview company={business} activity={activity} count={n} kind={kind} noun={noun} limit={amount} until={redeem} assetId={asset.id} />}
  </div>;
}

/** Automated reporting: the key (once), the cycle ID, and the three server calls. Only for businesses that chose it. */
function ConnectPanel({cycle, secret, copy, onClose}: {cycle: Cycle; secret?: string; copy: (t: string, w: string) => Promise<void>; onClose: () => void}) {
  const [lang, setLang] = useState<'curl' | 'node'>('curl');
  return <section className="panel col" role="status" aria-label="Connect your product" style={{gap: 14}}>
    <div className="row" style={{gap: 10}}><span className="tick"><Icon name="check" size={18} /></span><h3 style={{margin: 0}}>{secret ? 'Your benefit is live' : 'Connect your product'}</h3></div>
    {secret ? <div className="secret" role="status"><b>Copy your key now. It is shown once.</b><code>{secret}</code>
      <div className="row wrap"><Button tone="primary" small onClick={() => void copy(secret, 'Key')}>Copy key</Button></div></div> : <p className="muted small" style={{margin: 0}}>Use the server key you saved when this benefit was published.</p>}
    <div className="row wrap" style={{gap: 8}}><span className="tag">Cycle ID</span><code>{cycle.id}</code><Button tone="line" small onClick={() => void copy(cycle.id, 'Cycle ID')}>Copy</Button></div>
    <Connect cycle={cycle} origin={location.origin} lang={lang} setLang={setLang} copy={copy} />
    <div><Button tone="soft" onClick={onClose}>Done</Button></div>
  </section>;
}

const friendly = (message: string) => ({
  'Programme allocation exceeded': 'Your campaign budget cannot cover this many unlocks. Lower the amount or the number of customers, or add funds.',
  'Incentive cycle conflict': 'Close the active cycle before repeating this benefit.',
  'Incentive cycle unavailable': 'The key is no longer valid for these dates. Shorten the dates and publish again.',
  'Activation offers unavailable': 'One of the selected services is no longer approved.',
  'Activation campaign unavailable': 'The campaign needs to be active with an activation goal set on Overview.',
  'Invalid activation input': 'Check the activity name and the dates. Redemption can last at most 29 days.',
} as Record<string, string>)[message] ?? explain(message);

function Connect({cycle, origin, lang, setLang, copy}: {cycle: Cycle; origin: string; lang: 'curl' | 'node'; setLang: (l: 'curl' | 'node') => void; copy: (t: string, w: string) => Promise<void>}) {
  const text = code(origin, cycle.id, cycle.activity, lang);
  return <div className="col" style={{gap: 8}}><h4 style={{margin: 0}}>Connect your product</h4>
    <p className="muted small" style={{margin: 0}}>Three calls from your server. Never from a browser: the key must stay private, and the activity must come from your own records.</p>
    <Segmented label="Language" value={lang} onChange={setLang} options={[['curl', 'curl'], ['node', 'Node']]} />
    <div className="code"><pre tabIndex={0}>{text}</pre><button type="button" className="link small" onClick={() => void copy(text, 'Code')}>Copy</button></div>
    <ul className="rules"><li>The customer is identified by an opaque <code>subject</code> that you keep the same every time. Use 16 to 128 letters, digits, underscores or hyphens for subject and event IDs.</li><li>Reusing an <code>eventId</code> for a different customer returns <b>409</b>.</li><li>Unlocking uses up one slot. Twillby never pays anything until the customer approves a service.</li></ul></div>;
}

/** The customer's path with this business's own activity and terms, from their product to the service they pick. Nothing here moves money. */
function Preview({company, activity, count, kind, noun, limit, until, assetId}: {assetId?: string; company: string; activity: string; count: number; kind: string; noun: string; limit: string; until: string}) {
  const money = useAssetMoney(assetId);
  const [i, setI] = useState(0);
  const words = (activity || 'the activity').replace(/[._:-]+/g, ' ');
  const total = Number.isInteger(count) && count > 0 ? count : 3, at = Math.max(0, total - 1);
  const steps = ['Progress in your product', 'Benefit unlocks', 'Customer uses it'];
  return <aside className="demo" aria-label="How it looks to your customer">
    <div className="demo-h"><span className="eyebrow">Preview</span><span className="tag faint">No money moves</span></div>
    <ol className="demo-steps" aria-label="Steps">{steps.map((f, n) => <li key={f}><button type="button" aria-current={n === i ? 'step' : undefined} onClick={() => setI(n)}><span>{n + 1}</span>{f}</button></li>)}</ol>
    <div className="demo-stage" aria-live="polite">
      {i === 0 && <div className="app-win"><div className="app-bar"><i /><i /><i /><b>{company}</b></div><div className="app-body">
        <p><b>{at} of {total}</b> {kind === 'custom' ? 'times' : noun} done to unlock your benefit</p>
        <div className="meter" role="img" aria-label={at + ' of ' + total}><i style={{width: Math.round(at / total * 100) + '%'}} /></div>
        <p className="muted small">Your product shows this, using the status your server reads from Twillby.</p></div></div>}
      {i === 1 && <div className="app-win"><div className="app-bar"><i /><i /><i /><b>{company}</b></div><div className="app-body">
        <p><b>You unlocked a benefit.</b></p><p className="muted small">Your product confirms it and sends the customer to a private link.</p>
        <button type="button" className="btn primary small" onClick={() => setI(2)}><Icon name="gift" size={16} fill={false} />Use my benefit</button></div></div>}
      {i === 2 && <div className="tw-win"><span className="tick"><Icon name="check" size={20} /></span><h3>You unlocked help paid for by {company}.</h3>
        <p className="num">{limit ? money(limit) : '—'}</p><p className="muted small">to use on a service until {when(until + 'T12:00:00')}. Earned for {words}. You pay nothing.</p>
        <button type="button" className="btn soft small" onClick={() => setI(0)}>Start over</button></div>}
    </div>
  </aside>;
}
