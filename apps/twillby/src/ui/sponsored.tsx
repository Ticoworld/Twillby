import {TourBar} from './tour.js';
import {Status} from './kit.js';
import React, {Suspense, lazy, useCallback, useEffect, useRef, useState} from 'react';
import {api} from '../api.js';
import {Icon, Logo} from './art.js';
import {Button, kindInfo, useTheme} from './core.js';
import {AssetNote, useAssetMoney, useAssets} from './assets.js';
import {issueTitle, type Blocker} from './activation.js';
import {emptyAttempt, taskPhase} from './problems.js';
import type {Offer} from '../consumer-data.js';
import {explain} from './explain.js';
import {CustomerFeedback} from './customer-feedback.js';
import {maxSessionIntervals} from './terms.js';
import {latestSessionNotes, RejoinNotice, SessionSummary} from './session-summary.js';
import {openSponsoredCase, type LinkAttempt} from './sponsored-link.js';

const Room = lazy(() => import('./room.js'));
const Doc = lazy(() => import('./doc.js'));
const S = '/sponsored';

type Allowance = {offers?: {offer_id: string; spending_limit: string; spent: string; reserved: string}[]; id: string; remaining: string; expires_at: string; spending_limit: string; spent: string; reserved: string; revoked_at: string | null};
type Case = {activeAgreement?: {id: string} | null; settlementAssetId?: string; caseId: string; programmeId: string; sponsorName: string; programmeName: string; returnUrl: string | null; expiresAt: string; blocker: Blocker; allowance: Allowance; offers: Offer[]; verifiedAt: string | null; maxFeeShannons?: string; maxFeeUnits?: string; incentive?: {name: string; activity: string; label?: string; progress: number; threshold: number; redeemBy: string} | null};
type Gate = 'loading' | 'ready' | 'ended' | 'none' | 'link' | 'unavailable';
/** A visitor who never opened sponsored help in this browser has no session to end; tell them where help starts instead. */
const SEEN = 'twillby:sponsored:seen';
const hadSession = () => { try { return localStorage.getItem(SEEN) === '1'; } catch { return true; } };

/** A benefit case is a sponsored case opened after a customer completed the sponsor's qualifying activity. The server names it in `incentive`; until it does, the fixed wording of the issue identifies it. */
const REWARD_ISSUE = 'Redeem the sponsored benefit earned for ';
const rewardOf = (c: Case) => c.incentive ?? (c.blocker.issue.startsWith(REWARD_ISSUE) ? {activity: c.blocker.issue.slice(REWARD_ISSUE.length).replace(/\.$/, '')} : null);
const plain = (activity: string) => activity.replace(/[._:-]+/g, ' ').trim();
const hostOf = (u: string | null) => { try { return u ? new URL(u).hostname : ''; } catch { return ''; } };
const until = (iso: string) => new Date(iso).toLocaleString(undefined, {weekday: 'short', hour: 'numeric', minute: '2-digit'});

const benefitSponsor = () => { try { return sessionStorage.getItem('twillby:sponsored:benefit') || ''; } catch { return ''; } };

/** A case-scoped page for a customer who arrived from a sponsor's own product: no sign-up, no password, no wallet, no navigation to the rest of Twillby. */
export default function Sponsored({fixture, tour}: {fixture?: string; tour?: boolean}) {
  useTheme();
  const [gate, setGate] = useState<Gate>('loading');
  const [c, setC] = useState<Case | null>(null);
  const [notice, setNotice] = useState('');
  const [stale, setStale] = useState(false);
  const acceptCase = useCallback((next: Case) => { try { localStorage.setItem(SEEN, '1'); } catch { /* private mode */ } try { sessionStorage.setItem('twillby:sponsored:benefit', rewardOf(next) ? (next.sponsorName || '1') : ''); } catch { /* private mode */ } setC(next); setStale(false); return next; }, []);
  const load = useCallback(async () => {
    try { return acceptCase(await api<Case>(S + '/case')); }
    catch (error) {
      if ((error as {status?: number}).status === 401) setGate('ended');
      else setStale(true);
      throw error;
    }
  }, [acceptCase]);
  const open = useCallback(async () => {
    setGate('loading');
    const code = new URLSearchParams(location.hash.slice(1)).get('handoff');
    const attempt: LinkAttempt | null = history.state?.sponsoredLinkAttempt ?? null;
    const result = await openSponsoredCase(code, () => api<Case>(S + '/case'),
      code => api(S + '/exchange', 'POST', {code}), attempt,
      next => history.replaceState({...history.state, sponsoredLinkAttempt: next}, ''));
    if (code && (result.gate === 'ready' || result.gate === 'link')) history.replaceState(null, '', location.pathname + location.search);
    if (result.gate === 'ready') acceptCase(result.value);
    setGate(result.gate === 'ended' && !code && !hadSession() ? 'none' : result.gate);
  }, [acceptCase]);
  useEffect(() => { void open(); }, [open]);
  const run = useCallback(async (fn: () => Promise<unknown>) => { setNotice(''); try { await fn(); } catch (e) { const s = (e as {status?: number}).status; if (s === 401) setGate('ended'); else setNotice(explain((e as Error).message, 'We couldn’t confirm what happened. Check this page before trying again.')); } }, []);
  const assetsLoaded = useAssets().loaded;
  const back = c?.returnUrl ? {url: c.returnUrl, host: hostOf(c.returnUrl)} : null;

  return <div className="sp">
    {tour ? <TourBar /> : fixture && <div className="fixture-bar" role="note">FIXTURE DATA · NOT REAL FUNDS · {fixture}</div>}
    <header className="sp-top"><Logo size={24} /><span className="grow" /><span className="tag"><i style={{background: 'var(--mint)'}} />Test funds only</span></header>
    <main className="sp-main">
      {gate === 'loading' && <div className="sp-card" role="status" aria-busy="true"><h1>Opening your help</h1><div className="skel" style={{height: 120}} /></div>}
      {gate === 'unavailable' && <div className="sp-card" role="alert"><h1>We couldn’t open your help</h1><p>Try again. If it still won’t open, return to the product you came from and ask for a fresh link.</p><Button tone="primary" onClick={() => void open()}>Retry</Button></div>}
      {gate === 'ready' && stale && <div className="notice warn" role="status"><span>We couldn’t refresh your help. The details below may be out of date.</span><Button tone="soft" onClick={() => void load().catch(() => {})}>Retry</Button></div>}
      {gate === 'none' && <Ended title="Start from the business that sponsors you" body="Sponsored help opens from a business’s own product, for example the Relay demo. Open help there first, then come back here. Nothing was charged." />}
      {gate === 'link' && <Ended title="This link has been used or has expired" body="Each link works once. Go back to the product you came from and ask for help again." />}
      {gate === 'ended' && benefitSponsor() ? <Ended title="This benefit has ended" body={'The time to use it is over, so nothing more can be started. Anything you already used stays with you. Go back to ' + (benefitSponsor() === '1' ? 'the product you came from' : benefitSponsor()) + ' to see what is available now.'} /> : gate === 'ended' && <Ended title="Your help session has ended" body="Sessions last at most eight hours. Go back to the product you came from and open help again. Your task and anything already delivered will be waiting." />}
      {gate === 'ready' && c && !assetsLoaded && <div className="sp-card" role="status" aria-label="Opening your help"><div className="skel" style={{height: 120}} /></div>}
      {gate === 'ready' && c && assetsLoaded && <Case c={c} reload={load} run={run} notice={notice} back={back} showProgress={!tour} onLogout={async () => { await api(S + '/logout', 'POST', {}).catch(() => {}); try { sessionStorage.removeItem('twillby:sponsored:benefit'); } catch { /* private mode */ } setGate('ended'); }} />}
    </main>
    <footer className="sp-foot">Twillby · Pudge testnet. Test funds only, nothing here is real money.</footer>
  </div>;
}

function Ended({title, body}: {title: string; body: string}) {
  return <div className="sp-card center"><Icon name="clock" size={32} fill={false} /><h1>{title}</h1><p className="muted">{body}</p></div>;
}

type Run = (fn: () => Promise<unknown>) => Promise<void>;
const STEPS = [['describe', 'Described'], ['help', 'Get help'], ['check', 'Check the result'], ['done', 'Resolved']] as const;

function Case({c, reload, run, notice, back, showProgress, onLogout}: {c: Case; reload: () => Promise<Case>; run: Run; notice: string; back: {url: string; host: string} | null; showProgress: boolean; onLogout: () => void}) {
  const money = useAssetMoney(c.settlementAssetId), asset = money.asset;
  const b = c.blocker, t = taskPhase(b);
  // Resolved means the sponsor's PRODUCT verified it. A customer's answer or a sponsor's manual note is recorded separately and never moves this step.
  const verified = !!c.verifiedAt;
  const phase = t.phase === 'working' ? 'help' : t.phase === 'done' && !verified ? 'check' : t.phase;
  const at = STEPS.findIndex(([k]) => k === phase);
  const focus = (c.activeAgreement && b.assistance.find(a => a.id === c.activeAgreement?.id)) || t.active || t.delivered || b.assistance.filter(a => !emptyAttempt(a)).at(-1);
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
      <h1>{gone ? 'This benefit has ended' : spentAll ? (committed ? 'Your benefit is committed' : 'You have used your benefit') : 'You unlocked help paid for by ' + c.sponsorName}</h1>
      <p className="muted">{gone ? 'It ended on ' + new Date(c.allowance.expires_at).toLocaleDateString(undefined, {month: 'long', day: 'numeric'}) + '. ' : ''}You earned this for <b>{('label' in reward && reward.label) || plain(reward.activity)}</b>{'progress' in reward && reward.threshold ? ' (' + reward.progress + ' of ' + reward.threshold + ' verified by ' + c.sponsorName + ')' : ''}.{gone ? ' What you already used stays below.' : spentAll ? (committed ? ' A payment is being checked.' : ' Everything it covered has been used.') : ' Nothing is charged until you choose a service.'}</p>
      {!gone && !spentAll && <ol className="taskprog" aria-label="Progress">{[['Earned', 2], ['Choose a service', used ? 2 : 1], ['Use it', used && !t.active ? 2 : 0]].map(([label, st], n) => <li key={label as string} className={st === 2 ? 'done' : st === 1 ? 'now' : ''} aria-current={st === 1 ? 'step' : undefined}><span className="n">{st === 2 ? <Icon name="check" size={12} /> : n + 1}</span>{label}</li>)}</ol>}
      <p className="sp-pay">You pay <b>0 {asset?.symbol ?? ''}</b>. {funding} {(!asset || asset.kind === 'native') && <span className="muted">These are test funds with no monetary value.</span>}</p>
      <AssetNote asset={asset} who="customer" />
    </section>
    {notice && <p className="notice warn" role="alert"><Icon name="alert" size={20} /><span>{notice}</span></p>}
    <External c={c} fee={fee} run={run} reload={reload} />
    {focus && <Agreement key={focus.id} id={focus.id} c={c} run={run} reload={reload} />}
    {!t.active && !gone && !spentAll && <Offers c={c} fee={fee} left={left} gone={gone} run={run} reload={reload} reward={used ? 'more' : 'first'} retry={b.assistance.some(emptyAttempt)} />}
    <div className="sp-actions">
      {back && <a className={'btn ' + (used ? 'primary' : 'soft')} href={back.url} rel="noreferrer">Back to {back.host || c.sponsorName}</a>}
      <button className="link small" onClick={onLogout}>End this session</button>
      <small className="faint">This session ends {until(c.expiresAt)}.{gone || spentAll ? '' : ' Your benefit stays available until ' + new Date(c.allowance.expires_at).toLocaleDateString(undefined, {month: 'long', day: 'numeric'}) + '; open it again from ' + c.sponsorName + '.'}</small>
    </div>
  </>;

  return <>
    <section className="sp-head sp-plain" aria-label={c.incentive ? 'Your benefit' : 'Your task'}>
      <h1>{c.incentive?.name ?? issueTitle(b.issue)}</h1>
      <p className="sp-who">{c.incentive ? 'Benefit unlocked' : 'Paid by ' + c.sponsorName} · you pay <b>0 {asset?.symbol ?? ''}</b></p>
      {c.incentive && <p className="muted">{c.incentive.progress} of {c.incentive.threshold} activities verified. Use your benefit by {new Date(c.incentive.redeemBy).toLocaleString()}.</p>}
      {showProgress && !c.incentive && <><div className="sp-bar" aria-hidden="true">{STEPS.map(([k], i) => <i key={k} className={i < at || phase === 'done' ? 'done' : i === at ? 'now' : ''} />)}</div>
        <p className="sp-step">{phase === 'done' ? 'Resolved' : 'Step ' + (at + 1) + ' of ' + STEPS.length + ' · ' + STEPS[at]?.[1]}</p></>}
      {c.verifiedAt && <p className="sp-ok"><Icon name="check" size={16} />{c.sponsorName}'s product confirmed this on {new Date(c.verifiedAt).toLocaleDateString(undefined, {month: 'long', day: 'numeric'})}.</p>}
      {(expired || !!c.allowance.revoked_at || (left <= 0n && !committed)) && <p className="sp-pay">{funding}</p>}
    </section>

    {notice && <p className="notice warn" role="alert"><Icon name="alert" size={20} /><span>{notice}</span></p>}

    <External c={c} fee={fee} run={run} reload={reload} />

    {focus && <Agreement key={focus.id} id={focus.id} c={c} run={run} reload={reload} />}

    {phase === 'help' && !t.active && <Offers c={c} fee={fee} left={left} gone={gone} run={run} reload={reload} retry={b.assistance.some(emptyAttempt)} />}
    {!c.incentive && (phase === 'check' || phase === 'done') && <Report c={c} run={run} reload={reload} />}
    {phase === 'check' && !verified && c.blocker.assistance.some(a => a.has_delivery) && <NextStep c={c} back={back} />}
    {(phase === 'check' || phase === 'done') && !c.incentive && <Receipt c={c} />}
    {phase === 'check' && <Offers c={c} fee={fee} left={left} gone={gone} run={run} reload={reload} more />}

    <div className="sp-actions">
      {back && phase !== 'check' && <a className={phase === 'done' ? 'btn primary' : 'link small'} href={back.url} rel="noreferrer">Back to {c.sponsorName}</a>}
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
  if (!offerId || !challenge || done) return null;
  if (!offer) return <section className="sp-card" aria-label="Purchase not covered">
    <h2>{c.sponsorName} doesn&apos;t cover this purchase</h2>
    <p className="muted">{app ? hostOf(app.origin) : 'The app you came from'} asked to buy something that is not part of this help. Nothing was charged. Your help below is unchanged.</p>
    <Button tone="line" small onClick={() => { history.replaceState(null, '', location.pathname); setDone(true); }}>OK</Button>
  </section>;
  const charge = BigInt(offer.rate_shannons) + fee;
  return <section className="sp-card" aria-label="Approve purchase">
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
  const owned = (o: Offer) => o.kind === 'resource' && c.blocker.assistance.some(a => a.offer_id === o.id && a.has_delivery);
  const offers = c.offers.filter(o => o.state === 'published' && !owned(o));
  if (gone && !reward) return <section className="sp-card"><h2>{c.sponsorName} is no longer covering new help</h2><p className="muted">Anything already delivered stays on this page. Go back to the product you came from to ask for more.</p></section>;
  const remainingFor = (offer: Offer) => {
    const grant = c.allowance.offers?.find(item => item.offer_id === offer.id);
    if (!grant) return left;
    const remaining = BigInt(grant.spending_limit) - BigInt(grant.spent) - BigInt(grant.reserved);
    return remaining < left ? remaining : left;
  };
  const intervalPrice = (o: Offer) => BigInt(o.rateUnits ?? o.rate_shannons) + fee;
  const intervals = (o: Offer) => o.kind !== 'session' ? 1 : maxSessionIntervals(o.max_units, remainingFor(o), intervalPrice(o));
  // After help was delivered, offer only what the customer can still use; an option they cannot afford is noise there.
  const trim = more && !reward, list = trim ? offers.filter(o => !(remainingFor(o) < intervalPrice(o) || gone || o.available === false)) : offers;
  const start = async (o: Offer) => { setBusy(o.id); await run(async () => {
    const key = 'twillby:sponsored:' + c.caseId + ':' + o.id, cap = String(intervalPrice(o) * BigInt(intervals(o)));
    let saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (!saved || saved.cap !== cap) { saved = {key: crypto.randomUUID(), cap}; localStorage.setItem(key, JSON.stringify(saved)); }
    const a = await api<{id: string}>(S + '/commerce/agreements', 'POST', {offerId: o.id, ...saved, funding: 'sponsored', confirm: true, blockerId: c.blocker.id});
    if (o.kind === 'resource') await api(S + '/commerce/agreements/' + a.id + '/start', 'POST', {});
    localStorage.removeItem(key);
    await reload();
  }); setBusy(''); };
  const why = (o: Offer) => {
    const room = remainingFor(o), charge = intervalPrice(o);
    if (!(room < charge || gone || o.available === false)) return '';
    if (o.available === false) return o.availabilityReason || 'This service is unavailable right now.';
    if (gone) return 'Your sponsor is no longer covering new help.';
    return (room < charge && left >= charge ? 'You have used everything ' + c.sponsorName + ' set aside for this service.' : reward ? 'You do not have enough of your benefit left for this.' : 'The funding left is too low for this.') + (reward ? '' : ' Ask ' + c.sponsorName + ' for more.');
  };
  const reasons = offers.map(why).filter(Boolean);
  const shared = reasons.find((r, i) => reasons.indexOf(r) !== i);
  if (!offers.length) return <section className="sp-card"><h2>No help is available right now</h2><p className="muted">{c.sponsorName} has not made a service available for this task, or has paused it. Go back to {c.sponsorName} to ask for it. Your task is saved.</p></section>;
  if (trim && !list.length) return null;
  return <section className="sp-card" aria-label="Help available">
    {(!!reward || more || retry || offers.length > 1) && <h2>{reward === 'more' ? 'Use more of your benefit' : reward ? 'Choose how to use your benefit' : more ? 'More help' : retry ? 'Try another way' : 'Choose your help'}</h2>}
    {retry && <p className="muted">The last attempt did not complete and you were not charged.</p>}
    {shared && left > 0n && <p className="sp-warn" role="status">{shared}</p>}
    <div className="sp-offers">{list.map((o, oi) => { const room = remainingFor(o), charge = intervalPrice(o), short = room < charge || gone || o.available === false; const k = kindInfo[o.kind];
      const span = (sec: number) => sec >= 120 ? Math.round(sec / 60) + ' min' : sec + ' s';
      const time = o.kind === 'session' ? 'Up to ' + span(intervals(o) * o.unit_seconds) : o.kind === 'review' ? 'Within ' + span(o.review_seconds) : 'Instant';
      return <div className="sp-offer" key={o.id}>
        <span className="sp-ico"><Icon name={k.icon} size={22} fill={false} /></span>
        <div className="grow"><b>{o.title}</b><span className="sp-what">{o.kind === 'review' ? 'An expert looks at your setup and writes back what to change.' : o.kind === 'resource' ? 'Step-by-step fix you can follow right now.' : 'Talk it through live with an expert.'}</span><small>{o.host} · {time}{o.kind === 'session' ? ' · billed only while you are both connected' : ''}</small>
          {short && (o.available !== false && (left <= 0n || why(o) === shared) ? <small className="sp-first">Not available</small> : <small className="sp-warn">{why(o)}</small>)}</div>
        <Button tone={oi === 0 ? 'primary' : 'soft'} small busy={busy === o.id} disabled={short || !!busy} onClick={() => void start(o)}>{reward ? 'Use' : o.kind === 'session' ? 'Start' : o.kind === 'review' ? 'Request' : 'Get'}</Button>
      </div>; })}</div>
  </section>;
}

/** What happened, in the customer's terms: what was paid, by whom and to whom. Built only from the case's own payment records. */
type ReceiptData = {caseId: string; settlementAssetId: string; sponsorExpenditureUnits: string; providerPrincipalUnits: string; routingFeeUnits: string; settledPayments: number; pendingPayments: number; failedPayments: number; payoutStatus: 'pending' | 'settled' | 'failed' | 'not_started'; productOutcome: {status: 'verified' | 'pending'; verifiedAt: string | null}};

/** Server-authoritative receipt (GET /sponsored/receipt). Delivery, payment settlement and the product's verification are three separate facts. */
function Receipt({c}: {c: Case}) {
  const [r, setR] = useState<ReceiptData | null>(null), [err, setErr] = useState(false);
  const money = useAssetMoney(r?.settlementAssetId ?? c.settlementAssetId);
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
    <h2>{verified ? 'Resolved' : 'So far'}</h2>
    <dl className="sp-sum">
      <div><dt>Payment</dt><dd><Status tone={r.payoutStatus === 'settled' ? 'good' : r.payoutStatus === 'failed' ? 'bad' : r.payoutStatus === 'pending' ? 'wait' : 'off'}>{r.payoutStatus === 'settled' ? 'Paid' : r.payoutStatus === 'failed' ? 'Did not go through' : r.payoutStatus === 'pending' ? 'Settling' : 'Not paid yet'}</Status>
        <span>{c.sponsorName} {r.payoutStatus === 'settled' || r.settledPayments ? 'paid' : 'is charged'} <b className="num">{money(r.sponsorExpenditureUnits)}</b>. You paid 0.</span></dd></div>
      <div><dt>Result</dt><dd><Status tone={verified ? 'good' : 'wait'}>{verified ? 'Verified' : 'Not verified yet'}</Status><span>{verified ? 'Checked by ' + c.sponsorName + ' on ' + new Date(r.productOutcome.verifiedAt!).toLocaleDateString(undefined, {month: 'long', day: 'numeric'}) + '.' : 'Waiting for ' + c.sponsorName + ' to check it.'}</span></dd></div>
      {said && <div><dt>You said</dt><dd><span>{said.status === 'resolved' ? 'It worked.' : 'Not resolved yet.'}</span></dd></div>}
      {sponsorNote && <div><dt>Sponsor</dt><dd><span>{c.sponsorName} marked this {sponsorNote.status === 'resolved' ? 'resolved' : 'unresolved'} by hand, not by a product check.</span></dd></div>}
    </dl>
    <a className="link small" href="/?evidence">How payments are recorded</a>
  </section>;
}

/** After the help is delivered the customer's job is to use it in the product they came from. That product checks the result itself. */
function NextStep({c, back}: {c: Case; back: {url: string; host: string} | null}) {
  if (!back || c.incentive) return null;
  return <section className="sp-card sp-next" aria-label="Next step"><h2>Apply it in {back.host || c.sponsorName}</h2>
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
  const joined = Boolean(a.sessionEnteredAt ?? a.session_entered_at);
  const spent = c.blocker.assistance.find(service => service.id === id)?.spent_shannons ?? a.spent_shannons;
  const late = unit?.outcome_deadline && Date.parse(unit.outcome_deadline) <= Date.now();
  const secs = unit?.outcome_deadline ? Math.max(0, Math.ceil((Date.parse(unit.outcome_deadline) - Date.now()) / 1000)) : 0;
  const decide = (decision: 'settle' | 'cancel') => act(async () => { await api(S + '/commerce/units/' + unit.id + '/decision', 'POST', {decision}); await refresh(); });
  const docs = kind === 'session' ? [] : (a.units ?? []).filter((u: any) => u.delivery?.markdown);
  const paid = (a.units ?? []).filter((u: any) => u.state === 'settled').length;
  const sharedNotes = kind === 'session' ? latestSessionNotes(a.units ?? []) : '';
  void tick;

  return <section className="sp-card" aria-label={a.title}>
    {kind === 'session' && <div className="row between wrap"><h2>{a.title}</h2>
      {terminal ? <span className={'tag ' + (a.state === 'failed' ? 'rose' : 'mint')}>{a.state === 'failed' ? 'Not completed' : 'Finished'}</span> : kind === 'session' && a.state === 'active' ? <span className="tag rose live"><i />Live</span> : <span className="tag sun">In progress</span>}</div>}

    {kind === 'session' && !terminal && <>
      <p className="sp-state">{a.state === 'active' ? (media ? 'You are charged only while you and the expert are both connected.' : 'Rejoin to continue. No new charges start without your consent.') : a.state === 'stopping' ? 'Stopped. Confirming the last payments. Nothing new is charged.' : 'Ready when you are. Nothing is charged until you and the expert are both connected.'}</p>
      {microphoneError && <p className="notice warn" role="alert">Allow microphone access in your browser, then try joining again.</p>}
      <div className="sp-stats"><span><small>Used so far</small><b className="num">{money(spent)}</b>{(a.units ?? []).some((u: any) => !['settled', 'failed'].includes(u.state)) && <small>plus 30 seconds being confirmed</small>}</span><span><small>Most it can cost</small><b className="num">{money(a.rate_shannons && a.max_units ? String(BigInt(a.rate_shannons) * BigInt(a.max_units)) : a.cap_shannons)}</b></span></div>
      {joined && !media && a.state !== 'stopping' && <RejoinNotice />}
      <div className="row wrap">{a.state !== 'stopping' && <Button tone={media ? 'line' : 'primary'} busy={busy} onClick={() => void join()}>{media ? 'Reconnect audio' : joined ? 'Rejoin session' : 'Join session'}</Button>}
        {a.state !== 'stopping' && <Button tone="danger" busy={busy} onClick={() => void stop()}><Icon name="stop" size={18} fill={false} />End session</Button>}</div>
      {media?.url && <div className="lk" style={{marginTop: 14}}><Suspense fallback={<div className="skel" style={{height: 300}} />}><Room url={media.url} token={media.token} onDisconnected={() => { consenting.current = false; setMedia(null); }} /></Suspense></div>}
    </>}

    {kind === 'review' && a.state === 'authorized' && <form className="form" onSubmit={e => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.currentTarget).entries()); void act(async () => {
        consenting.current = true; await api(S + '/commerce/agreements/' + id + '/start', 'POST', {...v, title: issueTitle(c.blocker.issue), question: c.blocker.issue}); await refresh(); }); }}>
      {c.blocker.issue.length >= 40 ? <label className="field"><span>Anything else the expert should see? <span className="muted">(optional)</span></span><textarea name="body" rows={5} minLength={40} maxLength={12000} placeholder="The expert sees the problem you described. Add code, config or logs only if it helps. Remove keys and passwords first." /></label>
        : <label className="field">Paste the code, config or logs the expert should look at<textarea name="body" autoFocus rows={8} minLength={40} maxLength={12000} required placeholder="A few lines is enough. Remove keys, passwords and tokens first." /><small>The expert reads this together with the task above.</small></label>}
      <label className="field">What are you sending?<select name="kind"><option value="code">Code or config</option><option value="document">Document</option><option value="design">Design</option><option value="learning">Learning assignment</option></select></label>
      <Button tone="primary" busy={busy}>Send to the expert</Button></form>}
    {kind === 'review' && unit && !unit.decision && !unit.delivery && !terminal && a.state !== 'authorized' && (unit.state !== 'held' ? <p className="sp-state" role="status">Checking that the sponsor’s payment is held.</p>
      : late ? <p className="notice warn" role="status"><Icon name="clock" size={20} /><span><b>Review deadline passed.</b> Twillby is checking the held funds.</span></p>
      : <div className="sp-wait" role="status"><b className="sp-clock num">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</b><strong>Your expert is working on it</strong><span>Your answer appears here. If time runs out, nothing is paid.</span></div>)}
    {kind === 'resource' && !terminal && !docs.length && <p className="sp-state" role="status">Confirming payment. Your guide appears here as soon as it is released.</p>}

    {kind === 'review' && a.outcome_authority === 'product_verifier' && unit?.state === 'held' && unit.delivery && !unit.decision && !late && <div className="sp-ready">
      <strong>Your review is ready</strong>
      <span>Copy the fix below, then check it in {c.sponsorName} before {new Date(unit.outcome_deadline).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})}. The expert is paid only if it passes.</span>
      {c.returnUrl && <a className="btn primary" href={c.returnUrl} rel="noreferrer">Go to {c.sponsorName} and verify</a>}
      <button type="button" className="link small" disabled={busy} onClick={() => void decide('cancel')}>Cancel the review</button>
    </div>}

    {docs.map((u: any) => <div className="sp-doc" key={u.id}><div className="row between wrap"><h3>{kind === 'resource' ? 'Your guide' : 'Your review'}</h3><a className="btn soft small" download={'twillby-' + u.id + '.md'} href={'data:text/markdown;charset=utf-8,' + encodeURIComponent(u.delivery.markdown)}>Download</a></div>
      <Suspense fallback={<div className="skel" style={{height: 60}} />}><Doc body={u.delivery.markdown} /></Suspense></div>)}

    {kind === 'review' && unit?.state === 'held' && unit.delivery && !unit.decision && !late && a.outcome_authority === 'requester' && <div className="row wrap"><Button tone="mint" busy={busy} onClick={() => void decide('settle')}>Accept the review</Button><Button tone="line" busy={busy} onClick={() => void decide('cancel')}>Cancel, nothing is paid</Button><small className="faint">{c.sponsorName} pays only if you accept.</small></div>}
    {kind === 'review' && !terminal && !unit?.delivery && unit && !unit.decision && <div className="sp-quiet"><button type="button" className="link small" disabled={busy} onClick={() => void decide('cancel')}>Cancel request, nothing is paid</button></div>}
    {kind === 'review' && unit?.state === 'held' && unit.delivery && !unit.decision && late && <p className="sp-state">The review deadline passed. Twillby is checking the held funds.</p>}
    {kind === 'review' && unit?.state === 'settled' && <p className="sp-ok"><Icon name="check" size={16} />{a.outcome_authority === 'product_verifier' ? (unit.decision === 'settle' ? 'The sponsor’s product confirmed the fix, so the expert was paid.' : 'Paid before the sponsor’s product confirmed the fix.') : 'Accepted.'} {c.sponsorName} paid the expert.</p>}
    {kind === 'review' && unit?.decision === 'cancel' && unit.state !== 'failed' && <p className="sp-state">Cancelling. You pay nothing. The sponsor’s money stays held while the payment network checks the cancellation.</p>}
    {kind === 'review' && unit?.state === 'failed' && <p className="sp-state">Cancelled. You weren’t charged, and the sponsor’s hold was released.</p>}
    {a.state === 'failed' && <p className="sp-state">This did not complete, and nothing was charged.</p>}
    {terminal && kind === 'session' && <p className="sp-state"><SessionSummary seconds={paid * Number(a.unit_seconds ?? 30)} payments={paid} total={money(spent)} /></p>}
    {sharedNotes && <div className="sp-doc"><h3>Shared notes</h3><Suspense fallback={<div className="skel" style={{height: 60}} />}><Doc body={sharedNotes} /></Suspense></div>}
  </section>;
}

/** The customer's own answer. It is separate from, and never changes, what the sponsor's product verifies. */
function Report({c, run, reload}: {c: Case; run: Run; reload: () => Promise<Case>}) {
  const b = c.blocker, mine = [...b.outcomes].reverse().find(o => o.kind === 'customer_report');
  const [edit, setEdit] = useState(false), [busy, setBusy] = useState(false);
  if (mine && !edit) return <section className="sp-card"><h2>{mine.status === 'resolved' ? 'You said this is resolved' : 'You said it is not resolved yet'}</h2><p className="muted">{mine.evidence && !/^Customer answered (yes|not yet)\.$/.test(mine.evidence) ? mine.evidence : mine.status === 'resolved' ? 'Thanks. Your answer is shared with the business.' : 'You can try another kind of help below.'}</p><Button tone="line" small onClick={() => setEdit(true)}>Change my answer</Button></section>;
  return <section className="sp-card"><h2>Did this get you unstuck?</h2>
    <CustomerFeedback busy={busy} onAnswer={(status, evidence) => {
      setBusy(true);
      void run(async () => {
        await api(S + '/commerce/activation/blockers/' + b.id + '/outcomes', 'POST', {kind: 'customer_report', status, evidence});
        await reload();
        setEdit(false);
      }).finally(() => setBusy(false));
    }} /></section>;
}
