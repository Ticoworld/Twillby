import React, {useMemo, useState} from 'react';
import {ckbToShannons, formatShannons} from '../money.js';
import type {ProgrammeView} from '../consumer-data.js';
import {Icon} from './art.js';
import {explain} from './activation.js';
import {Button, Empty, Segmented, money, useApp, useAction, useFetch} from './core.js';
import {api} from '../api.js';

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

type Cycle = {id: string; integrationId: string; activity: string; threshold: number; maxAwards: number; closesAt: string; redeemBy: string; awardShannons: string; name?: string; label?: string; closedAt?: string; revokedAt?: string; unlocked?: number; redeemed?: number; reserved?: string; spent?: string; secret?: string};
const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const end = (d: string) => new Date(d + 'T23:59:59').toISOString();
const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, {month: 'short', day: 'numeric'});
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
# 200 {"progress":2,"threshold":3,"state":"earning","redeemBy":"…","awardShannons":"…"}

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

/** Organizer: fund a benefit that customers unlock by doing something that matters to the business, redeemed through the services already approved on the campaign. */
export function Benefits({view}: {view: ProgrammeView}) {
  const {run, toast, data} = useApp();
  const fee = BigInt(data?.status.maxFeeShannons ?? '0');
  const [busy, act] = useAction(run);
  const pid = view.programme.id;
  const offers = view.offers.filter(o => o.state === 'published');
  const published = view.programme.status === 'published';
  const budget = useFetch(() => api<any>('/commerce/programmes/' + pid + '/budget'), [pid]);
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>('purchase');
  const preset = KINDS.find(k => k[0] === kind)!;
  const [custom, setCustom] = useState('');
  const [count, setCount] = useState('3');
  const [limit, setLimit] = useState('');
  const [awards, setAwards] = useState('50');
  const [closes, setCloses] = useState(day(14));
  const [redeem, setRedeem] = useState(day(CAP_DAYS));
  const [returnUrl, setReturnUrl] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [lang, setLang] = useState<'curl' | 'node'>('curl');
  const [repeat, setRepeat] = useState<Cycle | null>(null);
  const [label, setLabel] = useState('');
  const [made, setMade] = useState<{cycle: Cycle; secret: string} | null>(null);
  const server = useFetch(() => api<Cycle[]>('/commerce/programmes/' + pid + '/activation/incentive-cycles') , [pid]);
  const activity = repeat?.activity ?? (kind === 'custom' ? custom.trim() : preset[2]);
  const chosen = picked.length ? picked : offers.map(o => o.id);
  const n = Number(count), a = Number(awards);
  const amount = useMemo(() => { try { return ckbToShannons(limit.trim()); } catch { return ''; } }, [limit]);
  const total = amount && a > 0 ? BigInt(amount) * BigInt(Math.floor(a)) : 0n;
  const b = budget.value;
  const room = b ? BigInt(b.allocation) - BigInt(b.spent) - BigInt(b.reserved) - BigInt(b.task_reserved) - BigInt(b.unreserved_permissions ?? '0') : null;
  const over = room !== null && total > room;
  const cheapest = offers.filter(offer => chosen.includes(offer.id)).reduce<bigint | null>((minimum, offer) => {
    const cost = BigInt(offer.rate_shannons) + fee;
    return minimum === null || cost < minimum ? cost : minimum;
  }, null);
  const tooSmall = !repeat && !!amount && cheapest !== null && BigInt(amount) < cheapest;
  const valid = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,79}$/.test(activity) && Number.isInteger(n) && n >= 1 && n <= 1000 && Number.isInteger(a) && a >= 1 && a <= 100000 && !!amount && chosen.length > 0 && closes < redeem && redeem <= day(CAP_DAYS) && closes > day(0);
  const noun = kind === 'custom' ? 'times' : preset[3];
  const origin = location.origin;
  const list = server.value ?? [];
  const path = '/commerce/programmes/' + pid + '/activation/incentive-cycles';

  const create = () => act(async () => {
    setError('');
    try {
      const name = ('Benefit · ' + (kind === 'custom' ? activity : preset[1])).slice(0, 120);
      const cycle = await api<Cycle>(path, 'POST', {
        ...(repeat ? {integrationId: repeat.integrationId} : {integration: {name, spendingLimit: amount,
          returnUrl: returnUrl.trim() || undefined, offers: chosen.map(offerId => ({offerId}))}}),
        activity: repeat?.activity ?? activity, label: label.trim() || repeat?.label || (kind === 'custom' ? undefined : preset[1]),
        threshold: n, maxAwards: a, closesAt: end(closes), redeemBy: end(redeem),
      });
      setMade({cycle, secret: cycle.secret ?? ''}); setRepeat(null); void server.reload(); void budget.reload();
    } catch (e) { setError(friendly((e as Error).message)); }
  });
  const copy = async (text: string, what: string) => { try { await navigator.clipboard.writeText(text); toast(what + ' copied'); } catch { toast('Copy failed. Select the text instead.'); } };

  if (!published) return <Empty spot="community" title="Activate the campaign first"><p>A benefit is paid from the campaign budget, so the campaign has to be active with experts approved.</p></Empty>;
  if (!offers.length) return <Empty spot="community" title="Approve a service first"><p>Customers redeem a benefit through the services you approved. Approve at least one expert on the Experts tab, then come back.</p></Empty>;

  return <div className="integ">
    <header className="integ-h"><span className="eyebrow">Customer benefits</span><h2>Reward customers who keep succeeding with you</h2>
      <p className="muted">Pick something that matters to your business, such as a repeat purchase, a renewal or a referral. When a customer has done it enough times, they unlock help paid for by you, redeemed through the services you already approved. You decide what counts, how many customers, and the most each can use.</p></header>

    {made ? <section className="panel col" role="status" aria-label="Benefit published" style={{gap: 14}}>
      <div className="row" style={{gap: 10}}><span className="tick"><Icon name="check" size={18} /></span><h3 style={{margin: 0}}>Your benefit is live</h3></div>
      <p className="muted" style={{margin: 0}}>Customers unlock it after they {made.cycle.threshold === 1 ? 'do this once' : 'do this ' + made.cycle.threshold + ' times'} before {when(made.cycle.closesAt)}. {made.cycle.maxAwards} {made.cycle.maxAwards === 1 ? 'customer' : 'customers'} can unlock up to {money(made.cycle.awardShannons)} each, and they can use it until {when(made.cycle.redeemBy)}. {money(String(BigInt(made.cycle.awardShannons) * BigInt(made.cycle.maxAwards)))} is set aside now from your campaign budget.</p>
      {made.secret ? <div className="secret" role="status"><b>Copy your key now. It is shown once.</b><code>{made.secret}</code>
        <div className="row wrap"><Button tone="primary" small onClick={() => void copy(made.secret, 'Key')}>Copy key</Button></div></div> : <p>Use your existing server key with the new cycle ID.</p>}
      <div className="row wrap" style={{gap: 8}}><span className="tag">Cycle ID</span><code>{made.cycle.id}</code><Button tone="line" small onClick={() => void copy(made.cycle.id, 'Cycle ID')}>Copy</Button></div>
      <Connect cycle={made.cycle} origin={origin} lang={lang} setLang={setLang} copy={copy} />
      <div><Button tone="soft" onClick={() => setMade(null)}>Done</Button></div>
    </section> : <div className="integ-grid">
      <form className="col" style={{gap: 20}} onSubmit={e => { e.preventDefault(); if (valid && !over && !tooSmall) void create(); }}>
        {repeat && <p>Repeating {repeat.label ?? repeat.activity} with its existing funding per customer, covered services and return URL. <button type="button" className="link" onClick={() => setRepeat(null)}>Cancel repeat</button></p>}
        <section className="panel col" style={{gap: 12}} aria-labelledby="b1"><h3 id="b1" style={{margin: 0}}>1. What should customers do?</h3>
          <div className="chips" role="group" aria-label="Qualifying activity">{KINDS.map(([k, label]) => <button type="button" key={k} className={'chip' + (kind === k ? ' on' : '')} aria-pressed={kind === k} onClick={() => setKind(k)}>{label}</button>)}</div>
          <div className="row wrap" style={{gap: 12}}>
            <label className="field" style={{flex: '0 0 120px'}}>How many times<input inputMode="numeric" value={count} onChange={e => setCount(e.target.value)} required /></label>
            {kind === 'custom' ? <label className="field" style={{flex: '1 1 220px'}}>Name your server will report<input value={custom} onChange={e => setCustom(e.target.value)} placeholder="class.attended" maxLength={80} required /><small>Letters, digits, dots and dashes. Customers see it as plain words.</small></label>
              : <label className="field" style={{flex: '1 1 220px'}}>Name your server will report<input value={activity} readOnly aria-readonly="true" /><small>Your server sends this each time a customer does it.</small></label>}
          </div>
          <label className="field">Customer-facing activity label<input maxLength={120} value={label} onChange={event => setLabel(event.target.value)} placeholder={preset[1]} /></label>
          <p className="muted small" style={{margin: 0}}>A customer unlocks the benefit after {n >= 1 ? n : 'a number of'} {n === 1 && kind !== 'custom' ? noun.replace(/s$/, '') : noun}. <b>Your own system confirms each one</b>, not the customer. Each event counts once, even if you report it twice.</p>
        </section>

        <section className="panel col" style={{gap: 12}} aria-labelledby="b2"><h3 id="b2" style={{margin: 0}}>2. What do they unlock?</h3>
          <div className="row wrap" style={{gap: 12}}>
            <label className="field" style={{flex: '1 1 160px'}}>Most each customer can use (CKB)<input inputMode="decimal" value={limit} disabled={!!repeat} onChange={e => setLimit(e.target.value)} placeholder="0.00002" required /></label>
            <label className="field" style={{flex: '1 1 140px'}}>Customers who can unlock<input inputMode="numeric" value={awards} onChange={e => setAwards(e.target.value)} required /></label>
          </div>
          {offers.length > 1 ? <fieldset className="pick"><legend>Services they can use</legend>{offers.map(o => <label key={o.id}><input type="checkbox" checked={chosen.includes(o.id)} onChange={() => setPicked(chosen.includes(o.id) ? chosen.filter(x => x !== o.id) : [...chosen, o.id])} />{o.host} · {o.title}</label>)}</fieldset>
            : <p className="muted small" style={{margin: 0}}>Customers can use <b>{offers[0].title}</b>.</p>}
          <p className={'notice ' + (over ? 'bad' : '')} role={over ? 'alert' : 'note'}><Icon name={over ? 'alert' : 'lock'} size={20} /><span>{total > 0n ? <>This sets aside <b>{money(String(total))}</b> from your campaign budget as soon as you publish{room !== null ? <>, and you have about {money(String(room > 0n ? room : 0n))} free</> : null}. {over ? 'That is more than is free. Lower the amount or the number of customers.' : 'Slots nobody unlocks are released when activity ends. Unlocked benefits that go unused are released when they expire.'}</> : 'Enter an amount and a number of customers to see what this sets aside.'}</span></p>
        </section>

        <section className="panel col" style={{gap: 12}} aria-labelledby="b3"><h3 id="b3" style={{margin: 0}}>3. For how long?</h3>
          <div className="row wrap" style={{gap: 12}}>
            <label className="field" style={{flex: '1 1 160px'}}>Customers can earn until<input type="date" value={closes} min={day(1)} max={redeem} onChange={e => setCloses(e.target.value)} required /></label>
            <label className="field" style={{flex: '1 1 160px'}}>They can use it until<input type="date" value={redeem} min={closes} max={day(CAP_DAYS)} onChange={e => setRedeem(e.target.value)} required /></label>
          </div>
          <label className="field">Where should customers return to? <span className="muted">(optional)</span><input type="url" inputMode="url" value={returnUrl} onChange={e => setReturnUrl(e.target.value)} placeholder="https://yourapp.example/account" /></label>
          <p className="muted small" style={{margin: 0}}>Each cycle uses a cycle ID. After activity closes you can start another cycle with the same server key.</p>
        </section>
        {tooSmall && <p className="notice bad" role="alert">The cheapest selected service needs {money(String(cheapest))}. Raise the benefit amount or choose another service.</p>}
        {error && <p className="notice bad" role="alert"><Icon name="alert" size={18} /><span>{error}</span></p>}
        <div><Button tone="primary" busy={busy} disabled={!valid || over || tooSmall}>Publish benefit</Button>{!valid && <small className="muted" style={{marginLeft: 10}}>{!activity ? 'Name the activity.' : closes >= redeem ? 'Redemption must end after earning ends.' : 'Check the numbers.'}</small>}</div>
      </form>
      <Preview company={view.community.name} activity={activity} count={n} kind={kind} noun={noun} limit={amount} until={redeem} />
    </div>}

    {server.error && <p role="alert">Benefits could not be loaded. <button className="link" onClick={() => void server.reload()}>Retry</button></p>}
    {list.length > 0 && !made && <section className="panel" aria-label="Your benefits"><h3 style={{margin: '0 0 6px'}}>Your benefits</h3>
      <div className="list">{list.map(c => <div className="item" key={c.id}><span className="grow"><b>{c.name ?? c.activity}</b>{c.revokedAt && <span className="tag rose" style={{marginLeft: 8}}>Key revoked</span>}<small className="muted"> {c.threshold}× · {c.maxAwards} customers · {money(c.awardShannons)} each · earn until {when(c.closesAt)}, use until {when(c.redeemBy)}</small></span>
        <small>{c.unlocked ?? 0} unlocked · {c.redeemed ?? 0} redeemed · {money(c.reserved ?? '0')} reserved · {money(c.spent ?? '0')} spent</small>
        <Button tone="line" small onClick={() => void copy(c.id, 'Cycle ID')}>Copy cycle ID</Button>
        {!c.revokedAt && (c.closedAt || Date.parse(c.closesAt) <= Date.now() ?
          <Button tone="line" small onClick={() => {setRepeat(c);setLabel(c.label ?? '');setCount(String(c.threshold));setAwards(String(c.maxAwards));setLimit(formatShannons(c.awardShannons).replace(' CKB',''));}}>Repeat</Button> :
          <Button tone="line" small onClick={() => {if (window.confirm('Close activity for this cycle? Unlocked benefits remain available until their deadline.')) void act(async () => {await api(path+'/'+c.id+'/close','POST',{});await server.reload();await budget.reload();});}}>Close activity</Button>)}</div>)}</div>
</section>}
  </div>;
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
function Preview({company, activity, count, kind, noun, limit, until}: {company: string; activity: string; count: number; kind: string; noun: string; limit: string; until: string}) {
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
