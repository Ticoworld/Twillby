import React, {useEffect, useMemo, useState} from 'react';
import qrcode from 'qrcode-generator';
import {api} from '../api.js';
import {Icon} from './art.js';
import {Button, Empty, useApp, useAction} from './core.js';
import {AssetNote, useAssetMoney} from './assets.js';

/** A merchant pass: the customer's own account keeps it, the business confirms activity against it, and a funded benefit unlocks at the threshold. */
export type Pass = {passId: string; cycleId: string; label: string; activity?: string; threshold: number; redeemBy: string; name: string; businessName: string; settlementAssetId?: string; progress: number; unlocked?: boolean};
export type PassStatus = {cycleId: string; passId: string; label: string; progress: number; threshold: number; state: 'earning' | 'unlocked' | 'capacity_exhausted' | 'expired'; redeemBy: string; awardUnits?: string; awardShannons?: string; settlementAssetId?: string; confirmationMode?: string;
  /** A paid service this customer already started with the benefit and has not finished (docs/architecture/ASSET_AWARE_FRONTEND.md, "Resume a sponsored agreement"). */
  activeAgreement?: {id: string; kind: 'session' | 'review' | 'resource'; state: string; consentUntil?: string | null} | null};

export const dateOf = (iso: string) => new Date(iso).toLocaleDateString(undefined, {month: 'long', day: 'numeric'});

/** What a merchant's phone camera or scanner opens: their own confirm screen with the pass filled in. */
export const confirmLink = (cycleId: string, passId: string) => location.origin + '/app/organizer?tab=benefits&cycle=' + cycleId + '&pass=' + passId;
export const joinLink = (cycleId: string) => location.origin + '/app/benefit/' + cycleId;

export function Qr({text, label, size = 168}: {text: string; label: string; size?: number}) {
  const cells = useMemo(() => { const q = qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(); let d = ''; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`; return {n, d}; }, [text]);
  return <svg className="qr" role="img" aria-label={label} width={size} height={size} viewBox={`-2 -2 ${cells.n + 4} ${cells.n + 4}`} shapeRendering="crispEdges"><rect x="-2" y="-2" width={cells.n + 4} height={cells.n + 4} fill="#fff" /><path d={cells.d} fill="#111" /></svg>;
}

/** Progress as a ring with the count in the middle. Steps are marked on the ring so the distance left is visible without reading. */
export function Ring({done, total, state}: {done: number; total: number; state: PassStatus['state']}) {
  const r = 44, c = 2 * Math.PI * r, f = Math.min(1, total ? done / total : 0);
  const full = state === 'unlocked' || done >= total;
  return <div className={'pring' + (full ? ' full' : '')} role="img" aria-label={done + ' of ' + total + ' done'}>
    <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r={r} className="track" />
      <circle cx="50" cy="50" r={r} className="bar" strokeDasharray={c} strokeDashoffset={c * (1 - f)} transform="rotate(-90 50 50)" />
      {!full && total > 1 && total <= 12 && Array.from({length: total}, (_, i) => { const a = (i / total) * 2 * Math.PI - Math.PI / 2; return <circle key={i} cx={50 + r * Math.cos(a)} cy={50 + r * Math.sin(a)} r="2.6" className={i < done ? 'dot on' : 'dot'} />; })}</svg>
    <b className="num">{full ? <Icon name="check" size={30} /> : <>{done}<small>/{total}</small></>}</b>
  </div>;
}

const left = (s: {progress: number; threshold: number}) => Math.max(0, s.threshold - s.progress);

export function stateLine(s: PassStatus, activity: string) {
  if (s.state === 'unlocked') return 'Unlocked. Choose how to use it before ' + dateOf(s.redeemBy) + '.';
  if (s.state === 'capacity_exhausted') return 'All places in this programme were taken before you reached it.';
  if (s.state === 'expired') return 'This programme has ended.';
  return left(s) + ' more ' + (left(s) === 1 ? 'time' : 'times') + ' to unlock: ' + activity.toLowerCase() + '.';
}

/** Every pass the signed-in customer holds, with its live state. Used on Home and on the passes page. */
export function usePasses(every = 0) {
  const [items, setItems] = useState<Array<{pass: Pass; status?: PassStatus}> | null>(null);
  const [error, setError] = useState(false);
  const load = async () => {
    try {
      const list = await api<Pass[]>('/commerce/merchant-benefits');
      const statuses = await Promise.all(list.map(p => api<PassStatus>('/commerce/merchant-benefits/' + p.cycleId).catch(() => undefined)));
      setItems(list.map((pass, i) => ({pass, status: statuses[i]}))); setError(false);
    } catch { setError(true); setItems(s => s ?? []); }
  };
  useEffect(() => { void load(); if (!every) return; const t = setInterval(() => { if (!document.hidden) void load(); }, every); return () => clearInterval(t); }, []);
  return {items, error, reload: load};
}

const rank = (s?: PassStatus) => s?.state === 'unlocked' ? 0 : s?.state === 'earning' ? 1 : 2;

/** One pass as a card: what it is, how far along, and the one thing to do next. */
export function PassCard({pass, status, open}: {pass: Pass; status?: PassStatus; open: () => void}) {
  const s = status ?? {progress: pass.progress, threshold: pass.threshold, state: 'earning' as const, redeemBy: pass.redeemBy, awardUnits: undefined, passId: pass.passId, cycleId: pass.cycleId, label: pass.label};
  return <button type="button" className={'mpass ' + s.state} onClick={open}>
    <Ring done={s.progress} total={s.threshold} state={s.state} />
    <span className="grow"><small className="eyebrow">{pass.businessName || 'Benefit'}</small><b>{pass.label}</b>
      <span className="muted small">{status ? stateLine(s, pass.label) : 'Checking…'}</span></span>
    {s.state === 'unlocked' ? <span className="btn primary small" aria-hidden="true">Use</span> : <Icon name="chevron" size={20} />}
  </button>;
}

export function MyPasses({compact}: {compact?: boolean}) {
  const {go} = useApp();
  const {items, error} = usePasses(15000);
  if (!items || (!items.length && !error && compact)) return null;
  const sorted = [...items].sort((a, b) => rank(a.status) - rank(b.status));
  const shown = compact ? sorted.slice(0, 3) : sorted;
  return <section className="section passes" aria-label="Your passes" style={compact ? {marginTop: 0} : undefined}>
    <header><h2>{compact ? 'Your benefits' : 'Your passes'}</h2>{compact && items.length > 3 && <a href="/app/benefits">See all {items.length}</a>}</header>
    {error && !items.length && <p className="notice warn" role="alert"><Icon name="alert" size={20} /><span>Your passes could not be loaded. Check your connection and reopen this page.</span></p>}
    {shown.map(({pass, status}) => <PassCard key={pass.passId} pass={pass} status={status} open={() => go('/app/benefit/' + pass.cycleId)} />)}
  </section>;
}

export function PassesPage() {
  const {items} = usePasses(15000);
  return <div className="page narrow"><div className="page-head"><div><h1>Your passes</h1><p className="muted">Earn progress with each business. Benefits you unlock are paid for by them.</p></div></div>
    {items && !items.length ? <Empty spot="search" title="No passes yet"><p>When a business gives you a link or code to join its programme, your pass is kept here.</p></Empty> : <MyPasses />}</div>;
}

/** A single pass: join if new, see progress, show the code to the business, and use the benefit once it unlocks. */
export function PassPage({cycleId}: {cycleId: string}) {
  const {go, toast} = useApp();
  const [status, setStatus] = useState<PassStatus | null>(null);
  const money = useAssetMoney(status?.settlementAssetId), asset = money.asset;
  const [name, setName] = useState('');
  const [gone, setGone] = useState(false);
  const [busy, act] = useAction(async fn => { try { await fn(); } catch (e) { toast(((e as Error).message === 'Incentive award required' ? 'Your benefit is not unlocked yet.' : 'That did not work. Try again.'), 'bad'); } });
  const [seen, setSeen] = useState(0);
  const load = async (join?: boolean) => {
    try {
      const s = join ? await api<PassStatus>('/commerce/merchant-benefits/' + cycleId + '/join', 'POST', {}) : await api<PassStatus>('/commerce/merchant-benefits/' + cycleId);
      setStatus(prev => { if (prev && s.progress > prev.progress) setSeen(s.progress); return s; });
    } catch { setGone(true); }
  };
  useEffect(() => {
    void load(true).then(() => api<Pass[]>('/commerce/merchant-benefits')).then(l => setName(l.find(p => p.cycleId === cycleId)?.businessName ?? '')).catch(() => {});
    const t = setInterval(() => { if (!document.hidden) void load(); }, 5000); return () => clearInterval(t);
  }, [cycleId]);
  if (gone && !status) return <div className="page narrow"><Empty spot="offline" title="This programme is not open"><p>The link may be old, or the business has closed it. Ask them for a current link.</p><a className="btn soft" href="/app">Back home</a></Empty></div>;
  if (!status) return <div className="page narrow" role="status" aria-busy="true"><h1>Opening your pass</h1><div className="skel" style={{height: 280}} /></div>;
  const s = status, who = name || 'the business', unlocked = s.state === 'unlocked';
  const use = () => act(async () => { const r = await api<{path: string}>('/commerce/merchant-benefits/' + cycleId + '/handoff', 'POST', {}); location.assign(r.path); });
  return <div className="page narrow passpage">
    <a className="link small" href="/app/benefits">All passes</a>
    <section className={'pass-hero ' + s.state} aria-label="Your pass">
      <span className="eyebrow">{name || 'Benefit'}</span>
      <h1>{unlocked ? 'You unlocked a benefit' : s.state === 'earning' ? s.label : s.state === 'expired' ? 'This programme has ended' : 'This programme is full'}</h1>
      <Ring done={s.progress} total={s.threshold} state={s.state} />
      <p className={'pass-line' + (seen === s.progress && s.progress > 0 ? ' fresh' : '')} role="status" aria-live="polite">{stateLine(s, s.label)}</p>
      {unlocked && <>
        <p className="pass-gift"><b className="num">{money(s.awardUnits ?? s.awardShannons)}</b> of help, paid for by {who}. You pay <b>0 {asset?.symbol ?? ''}</b>.</p>
        <AssetNote asset={asset} who="customer" />
        {s.activeAgreement && <p className="notice" role="status" style={{margin: 0, textAlign: 'left'}}><Icon name="clock" size={18} fill={false} /><span><b>{s.activeAgreement.kind === 'session' ? 'Your live session is still open.' : s.activeAgreement.kind === 'review' ? 'Your review request is in progress.' : 'Your request is in progress.'}</b> {s.activeAgreement.state === 'stopping' ? 'It is being closed and settled; nothing new is charged.' : s.activeAgreement.kind === 'session' ? 'Rejoin it to carry on. You are charged only while you and the expert are both connected.' : 'Open it to follow its progress.'}</span></p>}
        <Button tone="primary" block busy={busy} onClick={() => void use()}><Icon name={s.activeAgreement ? 'refresh' : 'gift'} size={18} fill={false} />{s.activeAgreement ? (s.activeAgreement.kind === 'session' ? 'Resume session' : 'Continue service') : 'Choose a service'}</Button>
        <p className="tiny muted">{s.activeAgreement ? 'Your benefit stays reserved for it.' : 'Nothing is charged until you approve a service.'} Available until {dateOf(s.redeemBy)}.</p></>}
      {s.state === 'earning' && <p className="tiny muted">{who} confirms each one. When you reach {s.threshold}, you unlock help they pay for, until {dateOf(s.redeemBy)}.</p>}
    </section>
    {s.state === 'earning' && <section className="panel col pass-code" aria-label="Show this to the business" style={{alignItems: 'center', gap: 10}}>
      <h2 style={{margin: 0, fontSize: 17}}>Show this when you visit</h2>
      <Qr text={confirmLink(cycleId, s.passId)} label="Your pass code" />
      <p className="tiny muted" style={{margin: 0, textAlign: 'center'}}>{who} scans it to confirm. Only {who} can add progress, and only to this pass.</p>
      <div className="row wrap" style={{justifyContent: 'center'}}><Button tone="line" small onClick={() => void navigator.clipboard.writeText(s.passId).then(() => toast('Pass code copied'), () => toast('Copy failed', 'bad'))}><Icon name="copy" size={16} fill={false} />Copy pass code</Button></div>
    </section>}
    <p className="tiny faint" style={{textAlign: 'center'}}>Your pass stays in your Twillby account. Testnet funds only.</p>
    <button className="link small" style={{alignSelf: 'center'}} onClick={() => go('/app/benefits')}>See all my passes</button>
  </div>;
}
