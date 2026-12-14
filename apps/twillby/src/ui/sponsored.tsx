import {TourBar} from './tour.js';
import {Status} from './kit.js';
import React, {Suspense, lazy, useCallback, useEffect, useRef, useState} from 'react';
import {api} from '../api.js';
import {Icon, Logo} from './art.js';
import {Button, kindInfo} from './core.js';
import {AssetNote, useAssetMoney, useAssets} from './assets.js';
import {issueTitle, EVIDENCE_MAX, type Blocker} from './activation.js';
import {taskPhase} from './problems.js';
import type {Offer} from '../consumer-data.js';
import {explain} from './explain.js';

const Room = lazy(() => import('./room.js'));
const Doc = lazy(() => import('./doc.js'));
const S = '/sponsored';

type Allowance = {offers?: {offer_id: string; spending_limit: string; spent: string; reserved: string}[]; id: string; remaining: string; expires_at: string; spending_limit: string; spent: string; reserved: string; revoked_at: string | null};
type Case = {activeAgreement?: {id: string} | null; settlementAssetId?: string; caseId: string; programmeId: string; sponsorName: string; programmeName: string; returnUrl: string | null; expiresAt: string; blocker: Blocker; allowance: Allowance; offers: Offer[]; verifiedAt: string | null; maxFeeShannons?: string; maxFeeUnits?: string; incentive?: {name: string; activity: string; label?: string; progress: number; threshold: number; redeemBy: string} | null};
type Gate = 'loading' | 'ready' | 'ended' | 'link';

/** A benefit case is a sponsored case opened after a customer completed the sponsor's qualifying activity. The server names it in `incentive`; until it does, the fixed wording of the issue identifies it. */
const REWARD_ISSUE = 'Redeem the sponsored benefit earned for ';
const rewardOf = (c: Case) => c.incentive ?? (c.blocker.issue.startsWith(REWARD_ISSUE) ? {activity: c.blocker.issue.slice(REWARD_ISSUE.length).replace(/\.$/, '')} : null);
const plain = (activity: string) => activity.replace(/[._:-]+/g, ' ').trim();
const hostOf = (u: string | null) => { try { return u ? new URL(u).hostname : ''; } catch { return ''; } };
const until = (iso: string) => new Date(iso).toLocaleString(undefined, {weekday: 'short', hour: 'numeric', minute: '2-digit'});

const benefitSponsor = () => { try { return sessionStorage.getItem('twillby:sponsored:benefit') || ''; } catch { return ''; } };

/** A case-scoped page for a customer who arrived from a sponsor's own product: no sign-up, no password, no wallet, no navigation to the rest of Twillby. */
export default function Sponsored({fixture, tour}: {fixture?: string; tour?: boolean}) {
  const [gate, setGate] = useState<Gate>('loading');
  const [c, setC] = useState<Case | null>(null);
  const [notice, setNotice] = useState('');
  const load = useCallback(async () => { const next = await api<Case>(S + '/case'); try { sessionStorage.setItem('twillby:sponsored:benefit', rewardOf(next) ? (next.sponsorName || '1') : ''); } catch { /* private mode */ } setC(next); return next; }, []);
  useEffect(() => {
    (async () => {
      const code = new URLSearchParams(location.hash.slice(1)).get('handoff');
      if (code) {
        history.replaceState(null, '', location.pathname + location.search);
        try { await api(S + '/exchange', 'POST', {code}); } catch (e) { if ((e as {status?: number}).status === 404) { setGate('link'); return; } setGate('ended'); return; }
      }
      try { await load(); setGate('ready'); } catch (e) { setGate((e as {status?: number}).status === 401 ? 'ended' : 'link'); }
    })();
  }, []);
  const run = useCallback(async (fn: () => Promise<unknown>) => { setNotice(''); try { await fn(); } catch (e) { const s = (e as {status?: number}).status; if (s === 401) setGate('ended'); else setNotice(explain((e as Error).message) || 'Something went wrong. Nothing was charged without your action.'); } }, []);
  const assetsLoaded = useAssets().loaded;
  const back = c?.returnUrl ? {url: c.returnUrl, host: hostOf(c.returnUrl)} : null;

  return <div className="sp">
    {tour ? <TourBar /> : fixture && <div className="fixture-bar" role="note">FIXTURE DATA · NOT REAL FUNDS · {fixture}</div>}
    <header className="sp-top"><Logo size={24} /><span className="grow" /><span className="tag"><i style={{background: 'var(--mint)'}} />Test funds only</span></header>
    <main className="sp-main">
      {gate === 'loading' && <div className="sp-card" role="status" aria-busy="true"><h1>Opening your help</h1><div className="skel" style={{height: 120}} /></div>}
      {gate === 'link' && <Ended title="This link has been used or has expired" body="For your security each link works once and only for a few minutes. Go back to the product you came from and ask for help again." />}
      {gate === 'ended' && benefitSponsor() ? <Ended title="This benefit has ended" body={'The time to use it is over, so nothing more can be started. Anything you already used stays with you. Go back to ' + (benefitSponsor() === '1' ? 'the product you came from' : benefitSponsor()) + ' to see what is available now.'} /> : gate === 'ended' && <Ended title="Your help session has ended" body="Sessions last at most eight hours. Go back to the product you came from and open help again. Your task and anything already delivered will be waiting." />}
      {gate === 'ready' && c && !assetsLoaded && <div className="sp-card" role="status" aria-label="Opening your help"><div className="skel" style={{height: 120}} /></div>}
      {gate === 'ready' && c && assetsLoaded && <Case c={c} reload={load} run={run} notice={notice} back={back} onLogout={async () => { await api(S + '/logout', 'POST', {}).catch(() => {}); try { sessionStorage.removeItem('twillby:sponsored:benefit'); } catch { /* private mode */ } setGate('ended'); }} />}
    </main>
    <footer className="sp-foot">Twillby · Pudge testnet. Test funds only, nothing here is real money.</footer>
  </div>;
}

function Ended({title, body}: {title: string; body: string}) {
  return <div className="sp-card center"><Icon name="clock" size={32} fill={false} /><h1>{title}</h1><p className="muted">{body}</p></div>;
}

type Run = (fn: () => Promise<unknown>) => Promise<void>;
const STEPS = [['describe', 'Described'], ['help', 'Get help'], ['check', 'Check the result'], ['done', 'Resolved']] as const;

function Case({c, reload, run, notice, back, onLogout}: {c: Case; reload: () => Promise<Case>; run: Run; notice: string; back: {url: string; host: string} | null; onLogout: () => void}) {
  const money = useAssetMoney(c.settlementAssetId), asset = money.asset;
  const b = c.blocker, t = taskPhase(b);
  // Resolved means the sponsor's PRODUCT verified it. A customer's answer or a sponsor's manual note is recorded separately and never moves this step.
  const verified = !!c.verifiedAt;
  const phase = t.phase === 'working' ? 'help' : t.phase === 'done' && !verified ? 'check' : t.phase;
  const at = STEPS.findIndex(([k]) => k === phase);
  const focus = (c.activeAgreement && b.assistance.find(a => a.id === c.activeAgreement?.id)) || t.active || t.delivered || b.assistance.filter(a => a.state !== 'failed').at(-1);
  const left = BigInt(c.allowance.remaining);
  const fee = BigInt(c.maxFeeUnits ?? c.maxFeeShannons ?? '0');
  const expired = Date.parse(c.allowance.expires_at) <= Date.now();
  const gone = !!c.allowance.revoked_at || expired;
  const committed = BigInt(c.allowance.reserved) > 0n;
  const funding = expired ? 'This funding has expired.' : c.allowance.revoked_at ? 'The sponsor closed this funding.' : left <= 0n ? (committed ? 'The remaining funding is committed to a pending payment.' : 'This funding is used up. Ask ' + c.sponsorName + ' for more.') : c.sponsorName + ' covers up to ' + money(String(left)) + ' more.';
  useEffect(() => { const id = setInterval(() => void reload().catch(() => {}), 3000); return () => clearInterval(id); }, [reload]);

  const reward = rewardOf(c);
  const spentAll = !gone && left <= 0n;
  const used = b.assistance.some(x => ['finished', 'active', 'stopping'].includes(x.state));
  if (reward) return <>
    <section className="sp-card sp-head sp-reward" aria-label="Your benefit">
      <span className="eyebrow">Your benefit · from {c.sponsorName}</span>
      <h1>{gone ? 'This benefit has ended' : spentAll ? (committed ? 'Your benefit is committed' : 'You have used your benefit') : 'You unlocked help paid for by ' + c.sponsorName}</h1>
      <p className="muted">{gone ? 'It ended on ' + new Date(c.allowance.expires_at).toLocaleDateString(undefined, {month: 'long', day: 'numeric'}) + '. ' : ''}You earned this for <b>{('label' in reward && reward.label) || plain(reward.activity)}</b>{'progress' in reward && reward.threshold ? ' (' + reward.progress + ' of ' + reward.threshold + ' verified by ' + c.sponsorName + ')' : ''}.{gone ? ' What you already used stays below.' : spentAll ? (committed ? ' A payment is being checked.' : ' Everything it covered has been used.') : ' Nothing is charged until you choose a service.'}</p>
      {!gone && !spentAll && <ol className="taskprog" aria-label="Progress">{[['Earned', 2], ['Choose a service', used ? 2 : 1], ['Use it', used && !t.active ? 2 : 0]].map(([label, st], n) => <li key={label as string} className={st === 2 ? 'done' : st === 1 ? 'now' : ''} aria-current={st === 1 ? 'step' : undefined}><span className="n">{st === 2 ? <Icon name="check" size={12} /> : n + 1}</span>{label}</li>)}</ol>}
      <p className="sp-pay">You pay <b>0 {asset?.symbol ?? ''}</b>. {funding} {(!asset || asset.kind === 'native') && <span className="muted">These are test funds with no monetary value.</span>}</p>
      <AssetNote asset={asset} who="customer" />
    </section>
    {notice && <p className="notice warn" role="alert"><Icon name="alert" size={20} /><span>{notice}</span></p>}
    <External c={c} fee={fee} run={run} reload={reload} />
    {focus && <Agreement key={focus.id} id={focus.id} c={c} run={run} reload={reload} />}
    {!t.active && !gone && !spentAll && <Offers c={c} fee={fee} left={left} gone={gone} run={run} reload={reload} reward={used ? 'more' : 'first'} retry={b.assistance.some(a => a.state === 'failed')} />}
    <div className="sp-actions">
      {back && <a className={'btn ' + (used ? 'primary' : 'soft')} href={back.url} rel="noreferrer">Back to {back.host || c.sponsorName}</a>}
      <button className="link small" onClick={onLogout}>End this session</button>
      <small className="faint">This session ends {until(c.expiresAt)}.{gone || spentAll ? '' : ' Your benefit stays available until ' + new Date(c.allowance.expires_at).toLocaleDateString(undefined, {month: 'long', day: 'numeric'}) + '; open it again from ' + c.sponsorName + '.'}</small>
    </div>
  </>;

  return <>
    <section className="sp-card sp-head" aria-label={c.incentive ? 'Your benefit' : 'Your task'}>
      <span className="eyebrow">{c.incentive ? 'Benefit unlocked' : 'Covered by ' + c.sponsorName}</span>
      <h1>{c.incentive?.name ?? issueTitle(b.issue)}</h1>
      {c.incentive && <p>{c.incentive.progress} of {c.incentive.threshold} activities verified. Use your benefit by {new Date(c.incentive.redeemBy).toLocaleString()}.</p>}
      {b.issue.trim().includes('\n') && <details className="sp-more"><summary>What the expert sees</summary><p style={{whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'}}>{b.issue}</p></details>}
      {!c.incentive && b.milestone_definition && <p className="sp-goal"><b>Goal</b> {b.milestone_definition}</p>}
      {!c.incentive && <ol className="taskprog" aria-label="Progress">{STEPS.map(([k, label], i) => <li key={k} className={i < at || phase === 'done' ? 'done' : i === at ? 'now' : ''} aria-current={i === at && phase !== 'done' ? 'step' : undefined}><span className="n">{i < at || phase === 'done' ? <Icon name="check" size={12} /> : i + 1}</span>{label}</li>)}</ol>}
      {c.verifiedAt && <p className="sp-ok"><Icon name="check" size={16} />{c.sponsorName}'s product confirmed this on {new Date(c.verifiedAt).toLocaleDateString(undefined, {month: 'long', day: 'numeric'})}.</p>}
      <p className="sp-pay">You pay <b>0 {asset?.symbol ?? ''}</b>. {funding} {(!asset || asset.kind === 'native') && <span className="muted">These are test funds with no monetary value.</span>}</p>
    </section>

    {notice && <p className="notice warn" role="alert"><Icon name="alert" size={20} /><span>{notice}</span></p>}

    <External c={c} fee={fee} run={run} reload={reload} />

    {focus && <Agreement key={focus.id} id={focus.id} c={c} run={run} reload={reload} />}

    {phase === 'help' && !t.active && <Offers c={c} fee={fee} left={left} gone={gone} run={run} reload={reload} retry={b.assistance.some(a => a.state === 'failed')} />}
    {phase === 'check' && !verified && c.blocker.assistance.some(a => a.has_delivery) && <NextStep c={c} back={back} />}
    {(phase === 'check' || phase === 'done') && !c.incentive && <Receipt c={c} />}
    {!c.incentive && (phase === 'check' || phase === 'done') && <Report c={c} run={run} reload={reload} phase={phase} />}
    {phase === 'check' && <Offers c={c} fee={fee} left={left} gone={gone} run={run} reload={reload} more />}

    <div className="sp-actions">
      {back && phase !== 'check' && <a className={'btn ' + (phase === 'done' ? 'primary' : 'soft')} href={back.url} rel="noreferrer">Back to {back.host || c.sponsorName}</a>}
      <button className="link small" onClick={onLogout}>End this help session</button>
      <small className="faint">This session ends {until(c.expiresAt)}.</small>
    </div>
  </>;
}

/** The sponsor's own tool asked to buy one covered service. The app's name is shown only after the server verifies the signed request. */
function External({c, fee, run, reload}: {c: Case; fee: bigint; run: Run; reload: () => Promise<Case>}) {
  const money = useAssetMoney(c.settlementAssetId), asset = money.asset;
  const q = new URLSearchParams(location.search), offerId = q.get('offerId'), challenge = q.get('planner'), req = q.get('planner_request');
  const [app, setApp] = useState<{name: string; origin: string} | null | undefined>(offerId && challenge && req ? undefined : null), [busy, setBusy] = useState(false), [done, setDone] = useState(false);
  useEffect(() => { if (!offerId || !challenge || !req) return; api<{external_app: {name: string; origin: string}}>(S + '/commerce/external-checkout/context', 'POST', {offerId, challenge, plannerRequest: req}).then(r => setApp(r.external_app)).catch(() => setApp(null)); }, []);
  const offer = c.offers.find(o => o.id === offerId);
  if (!offerId || !challenge || !offer || done) return null;
  const charge = BigInt(offer.rate_shannons) + fee;
  return <section className="sp-card" aria-label="Approve purchase"><span className="eyebrow">{app ? app.name + ' is asking' : 'Another app is asking'}</span>
    <h2>{offer.title}</h2>
    <p className="muted">{app === undefined ? 'Checking the request…' : app ? 'Verified request from ' + hostOf(app.origin) + '.' : 'This checkout could not be verified. Reopen checkout from the external service to try again.'} You pay 0 {asset?.symbol ?? ''}. {c.sponsorName} pays at most {money(String(charge))}.</p>
    <div><Button tone="primary" busy={busy} disabled={!app || busy} onClick={() => { setBusy(true); void run(async () => {
      const a = await api<{id: string}>(S + '/commerce/agreements', 'POST', {offerId, key: crypto.randomUUID(), cap: String(charge), ...(c.settlementAssetId ? {settlementAssetId: c.settlementAssetId} : {}), funding: 'sponsored', confirm: true, blockerId: c.blocker.id});
      sessionStorage.setItem('twillby:planner:' + a.id, challenge);
      if (offer.kind === 'resource') await api(S + '/commerce/agreements/' + a.id + '/start', 'POST', {});
      history.replaceState(null, '', location.pathname); setDone(true); await reload();
    }).finally(() => setBusy(false)); }}>Approve</Button></div></section>;
}

/** The services the sponsor covers for this task. One tap each; the price shown is what the sponsor can be charged at most. */
function Offers({c, fee, left, gone, run, reload, retry, more, reward}: {c: Case; fee: bigint; left: bigint; gone: boolean; run: Run; reload: () => Promise<Case>; retry?: boolean; more?: boolean; reward?: 'first' | 'more'}) {
  const money = useAssetMoney(c.settlementAssetId), asset = money.asset;
  const [busy, setBusy] = useState('');
  const offers = c.offers.filter(o => o.state === 'published');
  if (gone && !reward) return <section className="sp-card"><h2>{c.sponsorName} is no longer covering new help</h2><p className="muted">Anything already delivered stays on this page. Go back to the product you came from to ask for more.</p></section>;
  const remainingFor = (offer: Offer) => {
    const grant = c.allowance.offers?.find(item => item.offer_id === offer.id);
    if (!grant) return left;
    const remaining = BigInt(grant.spending_limit) - BigInt(grant.spent) - BigInt(grant.reserved);
    return remaining < left ? remaining : left;
  };
  const blocks = (o: Offer) => o.kind !== 'session' ? 1 : Math.max(1, Math.min(o.max_units, 10, Number(remainingFor(o) / (BigInt(o.rate_shannons) + fee || 1n))));
  const start = async (o: Offer) => { setBusy(o.id); await run(async () => {
    const key = 'twillby:sponsored:' + c.caseId + ':' + o.id, cap = String((BigInt(o.rate_shannons) + fee) * BigInt(blocks(o)));
    let saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (!saved || saved.cap !== cap) { saved = {key: crypto.randomUUID(), cap}; localStorage.setItem(key, JSON.stringify(saved)); }
    const a = await api<{id: string}>(S + '/commerce/agreements', 'POST', {offerId: o.id, ...saved, funding: 'sponsored', confirm: true, blockerId: c.blocker.id});
    if (o.kind === 'resource') await api(S + '/commerce/agreements/' + a.id + '/start', 'POST', {});
    localStorage.removeItem(key);
    await reload();
  }); setBusy(''); };
  const why = (o: Offer) => {
    const room = remainingFor(o), charge = BigInt(o.rate_shannons) + fee;
    if (!(room < charge || gone || o.available === false)) return '';
    if (o.available === false) return o.availabilityReason || 'This service is unavailable right now.';
    if (gone) return 'Your sponsor is no longer covering new help.';
    return (room < charge && left >= charge ? 'You have used everything ' + c.sponsorName + ' set aside for this service.' : reward ? 'You do not have enough of your benefit left for this.' : 'The funding left is too low for this.') + (reward ? '' : ' Ask ' + c.sponsorName + ' for more.');
  };
  const reasons = offers.map(why).filter(Boolean);
  const shared = reasons.find((r, i) => reasons.indexOf(r) !== i);
  if (!offers.length) return <section className="sp-card"><h2>No help is available right now</h2><p className="muted">{c.sponsorName} has not made a service available for this task, or has paused it. Go back to {c.sponsorName} to ask for it. Your task is saved.</p></section>;
  return <section className="sp-card" aria-label="Help available">
    <h2>{reward === 'more' ? 'Use more of your benefit' : reward ? 'Choose how to use your benefit' : more ? 'More help' : retry ? 'Try another way' : offers.length === 1 ? 'Your help from ' + c.sponsorName : 'Choose how you want help'}</h2>
    {retry && <p className="muted">The last attempt did not complete and you were not charged.</p>}
    {shared && left > 0n && <p className="sp-warn" role="status">{shared}</p>}
    <div className="sp-offers">{offers.map(o => { const room = remainingFor(o), charge = BigInt(o.rate_shannons) + fee, short = room < charge || gone || o.available === false; const k = kindInfo[o.kind];
      const span = (sec: number) => sec >= 120 ? Math.round(sec / 60) + ' min' : sec + ' s';
      const time = o.kind === 'session' ? 'Up to ' + span(blocks(o) * o.unit_seconds) : o.kind === 'review' ? 'Within ' + span(o.review_seconds) : 'Instant';
      return <div className="sp-offer" key={o.id}>
        <span className="sp-ico"><Icon name={k.icon} size={22} fill={false} /></span>
        <div className="grow"><b>{o.title}</b><small>{k.label} · {o.host}</small>
          <span className="sp-facts"><span><Icon name="clock" size={14} fill={false} />{time}</span><span><Icon name="shield" size={14} fill={false} />{c.sponsorName} pays at most {money(String(charge * BigInt(blocks(o))))}</span></span>
          {o.kind === 'review' && o.outcome_authority === 'product_verifier' && <small className="sp-first">First run the replay and talk to the expert.</small>}
          {short && (o.available !== false && (left <= 0n || why(o) === shared) ? <small className="sp-first">Not available</small> : <small className="sp-warn">{why(o)}</small>)}
          <details className="sp-terms"><summary>Details and terms</summary><p>{o.brief}</p>
            <p>{o.kind === 'session' ? 'Billed per ' + o.unit_seconds + ' seconds, only while you are both connected.' : o.kind === 'review' ? (o.outcome_authority === 'product_verifier' ? 'The time covers delivery and the product check, counted from when the payment is held.' : o.outcome_authority === 'organizer' ? 'The sponsor decides whether to accept it.' : 'You decide whether to accept it.') : 'Delivered as soon as payment is confirmed.'}</p></details></div>
        <Button tone="primary" small busy={busy === o.id} disabled={short || !!busy} onClick={() => void start(o)}>{reward ? 'Use' : o.kind === 'session' ? 'Start' : o.kind === 'review' ? 'Request' : 'Get'}</Button>
      </div>; })}</div>
  </section>;
}

/** What happened, in the customer's terms: what was paid, by whom and to whom. Built only from the case's own payment records. */
type ReceiptData = {caseId: string; settlementAssetId: string; sponsorExpenditureUnits: string; providerPrincipalUnits: string; routingFeeUnits: string; settledPayments: number; pendingPayments: number; failedPayments: number; payoutStatus: 'pending' | 'settled' | 'failed' | 'not_started'; productOutcome: {status: 'verified' | 'pending'; verifiedAt: string | null}};
const PAYOUT: Record<ReceiptData['payoutStatus'], string> = {pending: 'Payment to the provider is still settling.', settled: 'Payment to the provider has settled.', failed: 'The payment to the provider did not settle. Nothing was charged for it.', not_started: 'No payment has been made yet.'};

/** Server-authoritative receipt (GET /sponsored/receipt). Delivery, payment settlement and the product's verification are three separate facts. */
function Receipt({c}: {c: Case}) {
  const [r, setR] = useState<ReceiptData | null>(null), [err, setErr] = useState(false);
  const money = useAssetMoney(r?.settlementAssetId ?? c.settlementAssetId), asset = money.asset;
  const key = c.blocker.assistance.map(a => a.id + a.state + a.spent_shannons).join() + (c.verifiedAt ?? '');
  const [tick, setTick] = useState(0), settling = !r || r.payoutStatus === 'pending' || (r.settledPayments === 0 && r.failedPayments === 0 && c.blocker.assistance.some(a => a.has_delivery));
  useEffect(() => { let live = true; api<ReceiptData>(S + '/receipt').then(x => { if (live) { setR(x); setErr(false); } }).catch(() => { if (live) setErr(true); }); return () => { live = false; }; }, [key, tick]);
  useEffect(() => { if (!settling) return; const id = setTimeout(() => setTick(n => n + 1), 3000); return () => clearTimeout(id); }, [settling, tick]);
  const delivered = c.blocker.assistance.filter(a => a.has_delivery);
  if (!delivered.length && !(r && r.settledPayments + r.pendingPayments > 0)) return null;
  if (!r && err) return <section className="sp-card sp-receipt" aria-label="Receipt unavailable"><h2>Receipt unavailable</h2><p className="notice warn" role="status"><Icon name="alert" size={20} /><span>We could not load your receipt right now. This does not mean the result is unverified or that anything failed. Your help above is not affected. We will keep trying.</span></p><Button tone="line" small onClick={() => setTick(n => n + 1)}>Try again</Button></section>;
  if (!r) return <section className="sp-card sp-receipt" role="status" aria-label="Loading your receipt"><div className="skel" style={{height: 120}} /></section>;
  const said = [...c.blocker.outcomes].reverse().find(o => o.kind === 'customer_report');
  const verified = r.productOutcome.status === 'verified', sponsorNote = [...c.blocker.outcomes].reverse().find(o => o.kind === 'resolution');
  return <section className="sp-card sp-receipt" aria-label="Receipt">
    <h2>{verified ? 'Resolved. Here is what happened.' : 'What happened so far'}</h2>
    <dl className="sp-sum">
      <div><dt>Delivered</dt><dd><Status tone={delivered.length ? 'good' : 'off'}>{delivered.length ? 'Delivered' : 'Not yet'}</Status>{delivered.length > 0 && <span>{delivered.map(a => a.title).join(', ')}</span>}</dd></div>
      <div><dt>Payment</dt><dd><Status tone={r.payoutStatus === 'settled' ? 'good' : r.payoutStatus === 'failed' ? 'bad' : r.payoutStatus === 'pending' ? 'wait' : 'off'}>{r.payoutStatus === 'settled' ? 'Paid' : r.payoutStatus === 'failed' ? 'Did not go through' : r.payoutStatus === 'pending' ? 'Settling' : 'Not paid yet'}</Status>
        <span>{c.sponsorName} {r.payoutStatus === 'settled' || r.settledPayments ? 'paid' : 'is charged'} <b className="num">{money(r.sponsorExpenditureUnits)}</b>. You paid 0.</span></dd></div>
      <div><dt>Result</dt><dd><Status tone={verified ? 'good' : 'wait'}>{verified ? 'Verified' : 'Not verified yet'}</Status><span>{verified ? c.sponsorName + '’s product confirmed it on ' + new Date(r.productOutcome.verifiedAt!).toLocaleDateString(undefined, {month: 'long', day: 'numeric'}) + '.' : c.sponsorName + '’s product has to confirm it.'}</span></dd></div>
      {said && <div><dt>Your answer</dt><dd><span>{said.status === 'resolved' ? 'You said it worked.' : 'You said it is not resolved yet.'} Recorded separately from the result.</span></dd></div>}
      {sponsorNote && <div><dt>Sponsor note</dt><dd><span>{c.sponsorName} marked this {sponsorNote.status === 'resolved' ? 'resolved' : 'unresolved'} by hand. This is not a product check.</span></dd></div>}
    </dl>
    <details className="sp-terms"><summary>Payment details</summary>
      <p>{PAYOUT[r.payoutStatus]} {BigInt(r.routingFeeUnits) > 0n ? money(r.providerPrincipalUnits) + ' to the expert, plus ' + money(r.routingFeeUnits) + ' network fee.' : 'No network fee.'}{r.pendingPayments ? ' ' + r.pendingPayments + ' pending.' : ''}{r.failedPayments ? ' ' + r.failedPayments + ' failed.' : ''}</p>
      <p>{asset?.kind === 'native' || !asset ? 'Test funds with no monetary value. ' : ''}<a className="link" href="/?evidence">How payments are recorded</a></p></details>
  </section>;
}

/** After the help is delivered the customer's job is to use it in the product they came from. That product checks the result itself. */
function NextStep({c, back}: {c: Case; back: {url: string; host: string} | null}) {
  if (!back || c.incentive) return null;
  return <section className="sp-card sp-next" aria-label="Next step"><span className="eyebrow">Next</span><h2>Apply it in {back.host || c.sponsorName}</h2>
    <p className="muted">{c.sponsorName}’s product checks it. Nothing to submit here.</p>
    <a className="btn primary" href={back.url} rel="noreferrer">Back to {back.host || c.sponsorName}</a></section>;
}

/** One service the customer is using on this task: waiting, working, delivered, accepted, cancelled, failed or expired. */
function Agreement({id, c, run, reload}: {id: string; c: Case; run: Run; reload: () => Promise<Case>}) {
  const money = useAssetMoney(c.settlementAssetId), asset = money.asset;
  const [a, setA] = useState<any>(null), [media, setMedia] = useState<any>(null), [busy, setBusy] = useState(false), [tick, setTick] = useState(0);
  const [microphoneError, setMicrophoneError] = useState(false);
  const stopped = useRef(false), consenting = useRef(false), cur = useRef<any>(null);
  const get = async () => { const r = await api<any>(S + '/commerce/agreements/' + id); cur.current = r; setA(r); if (['stopping', 'finished', 'failed'].includes(r.state)) { consenting.current = false; setMedia(null); } return r; };
  useEffect(() => {
    consenting.current = false;
    void get().catch(() => {});
    const poll = setInterval(() => { if (!['finished', 'failed'].includes(cur.current?.state)) void get().then(() => reload()).catch(() => {}); setTick(x => x + 1); }, 2000);
    const beat = setInterval(() => { if (consenting.current && !stopped.current) void api(S + '/commerce/agreements/' + id + '/consent', 'POST', {}).catch(() => { consenting.current = false; setMedia(null); }); }, 750);
    return () => { clearInterval(poll); clearInterval(beat); };
  }, [id]);
  const challenge = sessionStorage.getItem('twillby:planner:' + id), settled = a?.state === 'finished' && a.units?.some((u: any) => u.state === 'settled');
  const returning = useRef(false);
  useEffect(() => { if (!challenge || !settled || returning.current) return; returning.current = true; api<{url: string}>(S + '/commerce/agreements/' + id + '/planner-return', 'POST', {challenge}).then(r => location.assign(r.url)).catch(() => { returning.current = false; }); }, [challenge, settled]);
  if (!a) return <section className="sp-card"><div className="skel" style={{height: 90}} /></section>;
  const unit = a.units?.at(-1), kind = a.kind as 'session' | 'review' | 'resource', terminal = ['finished', 'failed'].includes(a.state);
  const act = async (fn: () => Promise<unknown>) => { setBusy(true); await run(fn); setBusy(false); };
  const refresh = async () => { await get(); await reload(); };
  const join = () => act(async () => {
    setMicrophoneError(false);
    if (!consenting.current) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({audio: true});
        stream.getTracks().forEach(track => track.stop());
      } catch {
        setMicrophoneError(true);
        return;
      }
    }
    stopped.current = false;
    const token = await api(S + '/commerce/agreements/' + id + '/media-token', 'POST', {});
    await api(S + '/commerce/agreements/' + id + '/start', 'POST', {});
    consenting.current = true; setMedia(token); await refresh();
  });
  const stop = () => act(async () => { stopped.current = true; consenting.current = false; setMedia(null); await api(S + '/commerce/agreements/' + id + '/stop', 'POST', {}); await refresh(); });
  const joined = Boolean(a.sessionEnteredAt);
  const spent = c.blocker.assistance.find(service => service.id === id)?.spent_shannons ?? a.spent_shannons;
  const late = unit?.outcome_deadline && Date.parse(unit.outcome_deadline) <= Date.now();
  const secs = unit?.outcome_deadline ? Math.max(0, Math.ceil((Date.parse(unit.outcome_deadline) - Date.now()) / 1000)) : 0;
  const decide = (decision: 'settle' | 'cancel') => act(async () => { await api(S + '/commerce/units/' + unit.id + '/decision', 'POST', {decision}); await refresh(); });
  const docs = (a.units ?? []).filter((u: any) => u.delivery?.markdown);
  void tick;

  return <section className="sp-card" aria-label={a.title}>
    <div className="row between wrap"><div><span className="eyebrow">{kindInfo[kind].label}</span><h2>{a.title}</h2></div>
      {terminal ? <span className={'tag ' + (a.state === 'failed' ? 'rose' : 'mint')}>{a.state === 'failed' ? 'Not completed' : 'Finished'}</span> : kind === 'session' && a.state === 'active' ? <span className="tag rose live"><i />Live</span> : <span className="tag sun">In progress</span>}</div>

    {kind === 'session' && !terminal && <>
      <p className="sp-state">{a.state === 'active' ? (media ? 'You are charged only while you and the expert are both connected.' : 'Rejoin to continue. No new charges start without your consent.') : a.state === 'stopping' ? 'Stopped. Confirming the last payments. Nothing new is charged.' : 'Ready when you are. Nothing is charged until you and the expert are both connected.'}</p>
      {microphoneError && <p className="notice warn" role="alert">Allow microphone access in your browser, then try joining again.</p>}
      <div className="sp-stats"><span><small>Used so far</small><b className="num">{money(spent)}</b>{(a.units ?? []).some((u: any) => !['settled', 'failed'].includes(u.state)) && <small>plus a block being confirmed</small>}</span><span><small>Most it can cost</small><b className="num">{money(a.cap_shannons)}</b></span></div>
      {joined && !media && a.state !== 'stopping' && <p className="notice" role="status" style={{margin: 0}}><Icon name="clock" size={18} fill={false} /><span><b>You are not in the room right now.</b> Your session is still open and nothing is charged while you are away. Rejoin to carry on, or end it.</span></p>}
      <div className="row wrap">{a.state !== 'stopping' && <Button tone={media ? 'line' : 'primary'} busy={busy} onClick={() => void join()}>{media ? 'Reconnect audio' : joined ? 'Rejoin session' : 'Join session'}</Button>}
        {a.state !== 'stopping' && <Button tone="danger" busy={busy} onClick={() => void stop()}><Icon name="stop" size={18} fill={false} />End session</Button>}</div>
      {media?.url && <div className="lk" style={{marginTop: 14}}><Suspense fallback={<div className="skel" style={{height: 300}} />}><Room url={media.url} token={media.token} onDisconnected={() => { consenting.current = false; setMedia(null); }} /></Suspense></div>}
    </>}

    {kind === 'review' && a.state === 'authorized' && <form className="form" onSubmit={e => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.currentTarget).entries()); void act(async () => {
        consenting.current = true; await api(S + '/commerce/agreements/' + id + '/start', 'POST', {...v, title: issueTitle(c.blocker.issue), question: c.blocker.issue}); await refresh(); }); }}>
      <label className="field">Paste the code, config or logs the expert should look at<textarea name="body" autoFocus rows={8} minLength={40} maxLength={12000} required placeholder="A few lines is enough. Remove keys, passwords and tokens first." /><small>The expert reads this together with the task above.</small></label>
      <label className="field">What are you sending?<select name="kind"><option value="code">Code or config</option><option value="document">Document</option><option value="design">Design</option><option value="learning">Learning assignment</option></select></label>
      <Button tone="primary" busy={busy}>Send to the expert</Button></form>}
    {kind === 'review' && unit && !unit.decision && !unit.delivery && !terminal && a.state !== 'authorized' && <p className={'notice ' + (late ? 'warn' : '')} role="status"><Icon name="clock" size={20} /><span>{unit.state !== 'held' ? <>Twillby is confirming the payment hold.</> : late ? <><b>Review deadline passed.</b> The review deadline has passed. Twillby is reconciling the payment.</> : <><b>The expert is working on it.</b> {secs >= 60 ? Math.floor(secs / 60) + ' min ' + String(secs % 60).padStart(2, '0') + ' s' : secs + ' s'} left to deliver. If it is late you can cancel and nothing is paid.</>}</span></p>}
    {kind === 'resource' && !terminal && !docs.length && <p className="sp-state" role="status">Confirming payment. Your guide appears here as soon as it is released.</p>}

    {docs.map((u: any) => <div className="sp-doc" key={u.id}><div className="row between wrap"><h3>{kind === 'resource' ? 'Your guide' : 'Your review'}</h3><a className="btn soft small" download={'twillby-' + u.id + '.md'} href={'data:text/markdown;charset=utf-8,' + encodeURIComponent(u.delivery.markdown)}>Download</a></div>
      <Suspense fallback={<div className="skel" style={{height: 60}} />}><Doc body={u.delivery.markdown} /></Suspense></div>)}

    {kind === 'review' && unit?.state === 'held' && unit.delivery && !unit.decision && !late && a.outcome_authority === 'requester' && <div className="row wrap"><Button tone="mint" busy={busy} onClick={() => void decide('settle')}>Accept the review</Button><Button tone="line" busy={busy} onClick={() => void decide('cancel')}>Cancel, nothing is paid</Button><small className="faint">{c.sponsorName} pays only if you accept.</small></div>}
    {kind === 'review' && a.outcome_authority === 'product_verifier' && unit?.state === 'held' && unit.delivery && !unit.decision && !late && <div className="row wrap">
      <p className="small">Apply the review in {c.sponsorName} by {new Date(unit.outcome_deadline).toLocaleTimeString()}. Its product verifies the result before releasing the expert’s payment.</p>
      {c.returnUrl && <a className="btn mint" href={c.returnUrl} rel="noreferrer">Return to verify the result</a>}
      <Button tone="line" busy={busy} onClick={() => void decide('cancel')}>Cancel the review</Button>
    </div>}
    {kind === 'review' && !terminal && !unit?.delivery && unit && !unit.decision && <div><Button tone="line" small busy={busy} onClick={() => void decide('cancel')}>Cancel and release the funds</Button></div>}
    {kind === 'review' && unit?.state === 'held' && unit.delivery && !unit.decision && late && <p className="sp-state">The review deadline passed. Twillby is checking the held funds.</p>}
    {kind === 'review' && unit?.state === 'settled' && <p className="sp-ok"><Icon name="check" size={16} />{a.outcome_authority === 'product_verifier' ? (unit.decision === 'settle' ? 'The product approved the payout.' : 'Payment settled without recorded product approval.') : 'Accepted.'} {c.sponsorName} paid the expert.</p>}
    {kind === 'review' && unit?.decision === 'cancel' && unit.state !== 'failed' && <p className="sp-state">Cancellation requested. The funds stay reserved until the payment network confirms it can no longer be paid out.</p>}
    {kind === 'review' && unit?.state === 'failed' && <p className="sp-state">Cancelled. The funds were released and nothing was paid to the expert.</p>}
    {a.state === 'failed' && <p className="sp-state">This did not complete. Payments that did not settle were not charged.</p>}
    {a.state === 'finished' && kind === 'session' && <p className="sp-state">Session finished. Total used: <b className="num">{money(spent)}</b>, paid by {c.sponsorName}.</p>}
  </section>;
}

/** The customer's own answer. It is separate from, and never changes, what the sponsor's product verifies. */
function Report({c, run, reload, phase}: {c: Case; run: Run; reload: () => Promise<Case>; phase: string}) {
  const b = c.blocker, mine = [...b.outcomes].reverse().find(o => o.kind === 'customer_report');
  const [status, setStatus] = useState<'resolved' | 'unresolved'>('resolved'), [text, setText] = useState(''), [edit, setEdit] = useState(false), [busy, setBusy] = useState(false);
  // “It worked” is one tap; only “not yet” needs words, because the sponsor needs to know what is still wrong.
  const ok = status === 'resolved' || text.trim().length >= 5;
  if (mine && !edit) return <section className="sp-card"><h2>{mine.status === 'resolved' ? 'You said this is resolved' : 'You said it is not resolved yet'}</h2><p className="muted">{mine.evidence}</p><Button tone="line" small onClick={() => setEdit(true)}>Change my answer</Button></section>;
  return <section className="sp-card"><h2>Your feedback (optional)</h2>
    <p className="muted">{phase === 'check' ? 'Did it work for you?' : 'You can still add your answer.'}</p>
    <form className="form" onSubmit={e => { e.preventDefault(); if (!ok) return; setBusy(true); void run(async () => { await api(S + '/commerce/activation/blockers/' + b.id + '/outcomes', 'POST', {kind: 'customer_report', status, evidence: text.trim() || 'Customer confirmed it worked.'}); setEdit(false); setText(''); await reload(); }).finally(() => setBusy(false)); }}>
      <div className="choose2" role="group" aria-label="Did it work for you?"><button type="button" aria-pressed={status === 'resolved'} onClick={() => setStatus('resolved')}><Icon name="check" size={18} fill={false} />Yes, it is resolved</button><button type="button" aria-pressed={status === 'unresolved'} onClick={() => setStatus('unresolved')}>Not yet</button></div>
      <label className="field">{status === 'resolved' ? 'Add a note (optional)' : 'What is still going wrong?'}<textarea rows={3} value={text} onChange={e => setText(e.target.value)} maxLength={EVIDENCE_MAX} placeholder={status === 'resolved' ? 'e.g. The first request now returns 200' : 'e.g. The login still loops back'} /></label>
      <Button tone="primary" busy={busy} disabled={!ok}>Save my answer</Button></form></section>;
}
