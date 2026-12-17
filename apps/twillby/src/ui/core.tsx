import React, {createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import {api} from '../api.js';
import {formatShannons} from '../money.js';
import {CKB, formatUnits, formatUnitsExact} from '../asset.js';
import {businessCampaignData, consumerData, type ConsumerData, type Activity, type ProgrammeView, type Offer} from '../consumer-data.js';
import {Icon, Spot, type SpotName} from './art.js';
import {explain} from './explain.js';

export type Member = {id: string; display_name: string};
export type Run = (operation: () => Promise<void>) => Promise<void>;

/* ───────── view-transition navigation ───────── */
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function transition(update: () => void, hero?: HTMLElement | null) {
  const doc = document as Document & {startViewTransition?: (cb: () => void) => {finished: Promise<void>}};
  if (!doc.startViewTransition || reduced()) return update();
  if (hero) hero.style.viewTransitionName = 'hero-art';
  const t = doc.startViewTransition(() => { flushSync(update); });
  void t.finished.finally(() => { if (hero) hero.style.viewTransitionName = ''; });
}

/* ───────── context ───────── */
type Ctx = {
  member: Member; data?: ConsumerData; error: string; loading: boolean; path: string; search: string;
  go: (to: string, hero?: HTMLElement | null) => void; refresh: () => Promise<void>; run: Run; toast: (m: string, tone?: 'bad') => void;
  signOut: () => Promise<void>; views: ProgrammeView[]; mine: {view: ProgrammeView; item: Activity}[]; live: {view: ProgrammeView; item: Activity}[];
};
const Context = createContext<Ctx>(null as never);
export const useApp = () => useContext(Context);

export function useFetch<T>(load: () => Promise<T>, deps: unknown[], every?: number) {
  const [state, set] = useState<{value?: T; error?: string; loading: boolean}>({loading: true});
  const reload = useCallback(async () => {
    try { const value = await load(); set({value, loading: false}); } catch (e) { set(s => ({...s, error: explain((e as Error).message, 'We couldn’t load this. Check your connection and try again.'), loading: false})); }
  }, deps);
  useEffect(() => { set(s => ({...s, loading: true})); void reload(); if (!every) return; const t = setInterval(() => { if (!document.hidden) void reload(); }, every); return () => clearInterval(t); }, [reload]);
  return {...state, reload};
}

export function AppProvider({member, onSignOut, children}: {member: Member; onSignOut: () => void; children: (c: Ctx) => React.ReactNode}) {
  const [data, setData] = useState<ConsumerData>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [path, setPath] = useState(location.pathname.replace(/\/$/, '') || '/');
  const [search, setSearch] = useState(location.search);
  const [toasts, setToasts] = useState<{id: number; text: string; tone?: 'bad'}[]>([]);
  const seq = useRef(0);

  const go = useCallback((to: string, hero?: HTMLElement | null) => {
    if (to === location.pathname + location.search) return;
    const u = new URL(to, location.origin);
    transition(() => { history.pushState(null, '', to); setPath(u.pathname.replace(/\/$/, '') || '/'); setSearch(u.search); window.scrollTo(0, 0); }, hero);
  }, []);
  useEffect(() => {
    const pop = () => transition(() => { setPath(location.pathname.replace(/\/$/, '') || '/'); setSearch(location.search); });
    const follow = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="/app"]');
      if (!link || link.target || link.hasAttribute('download')) return;
      event.preventDefault();
      const u = new URL(link.href); go(u.pathname + u.search, link.querySelector<HTMLElement>('[data-hero]'));
    };
    document.addEventListener('click', follow); window.addEventListener('popstate', pop);
    return () => { document.removeEventListener('click', follow); window.removeEventListener('popstate', pop); };
  }, [go]);

  const outcomesOnly = path === '/app/organizer' && new URLSearchParams(search).get('tab') === 'outcomes';
  const refreshSequence = useRef(0);
  const refresh = useCallback(async () => {
    const attempt = ++refreshSequence.current;
    setLoading(true);
    try {
      const loaded = await (outcomesOnly ? businessCampaignData() : consumerData());
      if (attempt === refreshSequence.current) { setData(loaded); setError(''); }
    } catch (e) {
      if (attempt === refreshSequence.current) setError(explain((e as Error).message, 'We couldn’t load Twillby. Check your connection and try again.'));
    } finally {
      if (attempt === refreshSequence.current) setLoading(false);
    }
  }, [outcomesOnly]);
  useEffect(() => { setData(undefined); void refresh(); }, [member.id, refresh]);

  const toast = useCallback((text: string, tone?: 'bad') => {
    const id = ++seq.current; setToasts(t => [...t.slice(-2), {id, text, tone}]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), tone ? 7000 : 4200);
  }, []);
  const run: Run = useCallback(async operation => { try { await operation(); } catch (e) { toast(explain((e as Error).message), 'bad'); } }, [toast]);
  const signOut = useCallback(async () => { try { await api('/auth/sign-out', 'POST', {}); } catch { /* signed out locally regardless */ } onSignOut(); history.pushState(null, '', '/'); }, [onSignOut]);

  const views = useMemo(() => data?.programmes.filter(v => v.programme.status === 'published') ?? [], [data]);
  const mine = useMemo(() => (data?.programmes ?? []).flatMap(view => view.activity.filter(i => i.member_id === member.id).map(item => ({view, item}))).sort((a, b) => Date.parse(b.item.created_at) - Date.parse(a.item.created_at)), [data, member.id]);
  const live = useMemo(() => mine.filter(({view, item}) => ['active', 'stopping'].includes(item.state) && view.offers.find(o => o.id === item.offer_id)?.kind === 'session'), [mine]);

  // Keep money honest: while anything is in flight, re-read the backend rather than trusting local state.
  const inflight = mine.some(({item}) => ['authorized', 'active', 'stopping'].includes(item.state));
  useEffect(() => {
    if (!inflight || outcomesOnly) return;
    const t = setInterval(() => { if (!document.hidden) void consumerData().then(setData).catch(() => {}); }, 4000);
    return () => clearInterval(t);
  }, [inflight, outcomesOnly]);
  // An expert's desk has to notice new requests by itself, including while its tab is in the background.
  const hosting = data?.programmes.some(v => v.offers.some(o => o.host_id === member.id)) ?? false;
  useEffect(() => {
    if (!hosting || outcomesOnly) return;
    const t = setInterval(() => void consumerData().then(setData).catch(() => {}), 5000);
    return () => clearInterval(t);
  }, [hosting, outcomesOnly]);
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!data) return;
    const waiting = data.programmes.flatMap(v => v.activity.filter(a => a.host_id === member.id && a.state === 'authorized'));
    const fresh = seen.current ? waiting.filter(a => !seen.current!.has(a.id)) : [];
    seen.current = new Set([...(seen.current ?? []), ...waiting.map(a => a.id)]);
    document.title = waiting.length ? '(' + waiting.length + ') Customer waiting · Twillby' : 'Twillby: get your stuck customers moving';
    for (const a of fresh) {
      toast('A customer is waiting: ' + a.title);
      try { if (Notification.permission === 'granted') new Notification('A customer is waiting', {body: a.title, tag: a.id}); } catch { /* this browser only shows the in-page alert */ }
    }
  }, [data, member.id, toast]);
  useEffect(() => { const f = () => { if (!document.hidden) void refresh(); }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, [refresh]);

  const value: Ctx = {member, data, error, loading, path, search, go, refresh, run, toast, signOut, views, mine, live};
  return <Context.Provider value={value}>
    {children(value)}
    <div className="toasts" role="status" aria-live="polite">{toasts.map(t => <div key={t.id} className={'toast' + (t.tone ? ' ' + t.tone : '')}>{t.text}<button aria-label="Dismiss" onClick={() => setToasts(x => x.filter(y => y.id !== t.id))}>×</button></div>)}</div>
  </Context.Provider>;
}

/* ───────── small building blocks ───────── */
/** Exact CKB amount, for receipts and anywhere a figure must be checked to the last shannon. Malformed input is reported, never shown as zero. */
export const moneyExact = (v: unknown) => { try { return formatUnitsExact(v, CKB); } catch { return 'Unavailable'; } };
/** Ordinary CKB summaries: 0.01 CKB and above read to two decimals at most, smaller amounts stay exact. This formats CKB only; screens that can hold
 *  another asset use `useMoney()` or `useAssets().fmt(id)` from assets.tsx. */
export const money = (v: unknown) => { try { return formatUnits(v, CKB); } catch { return 'Unavailable'; } };
export function Amount({value, className, tone}: {value: string; className?: string; tone?: 'sun' | 'mint'}) {
  const [shown, setShown] = useState(value);
  const prev = useRef(value);
  useEffect(() => {
    if (prev.current === value) return;
    const from = Number(prev.current), to = Number(value); prev.current = value;
    if (reduced() || !isFinite(from) || !isFinite(to)) { setShown(value); return; }
    const start = performance.now(); let raf = 0;
    const step = (now: number) => { const k = Math.min(1, (now - start) / 650); const e = 1 - Math.pow(1 - k, 3); if (k < 1) { setShown(String(Math.round(from + (to - from) * e))); raf = requestAnimationFrame(step); } else setShown(value); };
    raf = requestAnimationFrame(step); return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span className={'num ' + (className ?? '')} data-tone={tone}>{money(shown)}</span>;
}

export function Button({busy, tone, small, block, className, children, ...rest}: React.ButtonHTMLAttributes<HTMLButtonElement> & {busy?: boolean; tone?: 'primary' | 'soft' | 'line' | 'danger' | 'sun' | 'mint'; small?: boolean; block?: boolean}) {
  return <button {...rest} disabled={rest.disabled || busy} className={['btn', tone, small && 'small', block && 'block', busy && 'busy', className].filter(Boolean).join(' ')}>{children}</button>;
}

/** Runs an async action with an immediate busy state; the financial result still comes from the server. */
export function useAction(run: Run) {
  const [busy, setBusy] = useState(false);
  const act = useCallback(async (fn: () => Promise<void>) => { if (busy) return; setBusy(true); try { await run(fn); } finally { setBusy(false); } }, [busy, run]);
  return [busy, act] as const;
}

export function Segmented<T extends string>({value, options, onChange, label}: {value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const b = el.querySelector<HTMLElement>('[aria-pressed=true]'); if (!b) return;
    el.style.setProperty('--tx', b.offsetLeft - 4 + 'px'); el.style.setProperty('--tw', b.offsetWidth + 'px');
    b.scrollIntoView({block: 'nearest', inline: 'nearest'});
  }, [value, options.length]);
  return <div className="seg" ref={ref} role="group" aria-label={label}>
    <span className="thumb" style={{left: 4}} />
    {options.map(([v, text]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{text}</button>)}
  </div>;
}

export function Sheet({open, onClose, title, children}: {open: boolean; onClose: () => void; title: string; children: React.ReactNode}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return <dialog ref={ref} className="sheet" aria-label={title} onClose={onClose} onClick={e => { if (e.target === ref.current) onClose(); }}>
    {open && <div className="inner"><div className="grab" />
      <div className="sh-head"><h2>{title}</h2><button className="iconbtn" aria-label="Close" onClick={onClose}><Icon name="close" size={20} fill={false} /></button></div>
      <div className="sh-body">{children}</div></div>}
  </dialog>;
}

export function Empty({spot, title, children}: {spot: SpotName; title: string; children?: React.ReactNode}) {
  return <div className="empty"><Spot name={spot} /><h3>{title}</h3>{children}</div>;
}
export function ErrorPanel({message, retry}: {message: string; retry?: () => void}) {
  return <div className="empty" role="alert"><Spot name="error" /><h3>That did not load</h3><p>{message}</p>{retry && <Button tone="soft" onClick={retry}><Icon name="refresh" size={18} fill={false} /> Try again</Button>}</div>;
}
export function Skeletons({rows = 3, h = 120}: {rows?: number; h?: number}) {
  return <div className="col" aria-busy="true" aria-label="Loading">{Array.from({length: rows}, (_, i) => <div key={i} className="skel" style={{height: h}} />)}</div>;
}
/** Page-shaped placeholder: a title line, a lead panel and a side column, so loading looks like where content will land. */
export function PageSkeleton() {
  return <div className="page" role="status" aria-busy="true" aria-label="Loading">
    <h1 style={{position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap'}}>Loading</h1>
    <div className="skel" style={{height: 38, width: 'min(280px,60%)', margin: '12px 0 26px'}} />
    <div className="split"><div className="col" style={{gap: 14}}>{[96, 96, 260].map((h, i) => <div key={i} className="skel" style={{height: h, animationDelay: i * 120 + 'ms'}} />)}</div>
      <div className="side"><div className="skel" style={{height: 190}} /><div className="skel" style={{height: 110, animationDelay: '150ms'}} /></div></div>
  </div>;
}
export function Pending({title, children}: {title: string; children?: React.ReactNode}) {
  return <div className="empty" role="status"><Spot name="pending" /><h3>{title}</h3>{children}</div>;
}

export function Crumbs({items}: {items: [string, string?][]}) {
  return <nav className="crumbs" aria-label="Breadcrumb">{items.map(([label, href], i) => <React.Fragment key={i}>{i > 0 && <Icon name="chevron" size={14} fill={false} />}{href ? <a href={href}>{label}</a> : <span aria-current="page">{label}</span>}</React.Fragment>)}</nav>;
}

/* ───────── domain helpers ───────── */
export const GENERIC_NAMES = /^(public|member|user|guest|test|tester|demo|admin|anonymous|account|me|you|null|undefined)$/i;
export function firstName(display: string) { const n = (display || '').trim().split(/\s+/)[0] ?? ''; return n.length < 2 || GENERIC_NAMES.test(n) || /@/.test(n) ? '' : n; }
export function greeting() { const h = new Date().getHours(); return h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; }

export const kindInfo = {
  session: {label: 'Live session', icon: 'live', verb: 'Join session', tone: 'violet'},
  review: {label: 'Review', icon: 'review', verb: 'Request review', tone: 'violet'},
  resource: {label: 'Resource', icon: 'resource', verb: 'Get resource', tone: 'violet'},
  task: {label: 'Earn', icon: 'task', verb: 'Contribute', tone: 'mint'},
} as const;

const FIXTURE = /\b(test|fixture|qualif\w*|smoke|e2e|devnet|sandbox|lorem|placeholder|dummy|probe)\b/i;
export const fixtureLike = (o: {title: string; brief?: string}) => FIXTURE.test(o.title) || FIXTURE.test((o.brief ?? '').slice(0, 80));
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export type Listing = {key: string; offer: Offer; view: ProgrammeView; also: ProgrammeView[]; fixture: boolean};
/** One card per distinct service: identical title + host + kind + price across programmes collapse together. */
export function listings(views: ProgrammeView[], data: ConsumerData, memberId: string): Listing[] {
  const by = new Map<string, Listing>();
  for (const view of views) for (const offer of view.offers) {
    if (offer.state !== 'published' || offer.host_id === memberId) continue;
    const key = [norm(offer.title), norm(offer.host ?? ''), offer.kind, offer.rate_shannons].join('|');
    const current = by.get(key);
    if (!current) by.set(key, {key, offer, view, also: [], fixture: fixtureLike(offer)});
    else {
      const better = sponsoredFor(data, offer) && !sponsoredFor(data, current.offer);
      if (better) { current.also.push(current.view); current.offer = offer; current.view = view; } else current.also.push(view);
    }
  }
  return [...by.values()];
}
/** What this person can spend on one service. Uses the canonical shared allowance when the sponsor issued one; legacy per-service grants otherwise. */
export function allowanceFor(data: ConsumerData, offer: Offer) {
  // The CKB network fee is a CKB charge. A token programme's routes carry no fee, so it never counts against a token allowance.
  const fee = (offer.settlementAssetId ?? 'CKB') === 'CKB' ? BigInt(data.status.maxFeeShannons) : 0n, price = BigInt(offer.rateUnits ?? offer.rate_shannons);
  const pos = (n: bigint) => n > 0n ? n : 0n;
  const shared = sharedAllowance(data, offer.id);
  if (shared) {
    const entry = shared.allowance.offers.find(o => o.offer_id === offer.id);
    const gone = shared.allowance.revoked_at ? 'Withdrawn by your sponsor' : Date.parse(shared.allowance.expires_at) <= Date.now() ? 'Your sponsored help has expired' : '';
    if (gone) return {left: 0n, pool: 0n, shared: shared.allowance, milestone: shared.milestone, covers: false, reason: gone};
    const own = entry && !entry.revoked_at ? pos(BigInt(entry.spending_limit) - BigInt(entry.spent) - BigInt(entry.reserved)) : 0n;
    const pool = BigInt(shared.allowance.remaining);
    const left = own < pool ? own : pool;
    return {left, pool, shared: shared.allowance, milestone: shared.milestone, covers: !!entry?.eligible && left >= price + fee, reason: !entry ? 'Not covered by your sponsor' : entry.revoked_at ? 'Removed by your sponsor' : !entry.eligible ? 'Unavailable right now' : left < price + fee ? 'Not enough sponsored funding left for this' : ''};
  }
  const left = pos(data.access.filter(g => g.offer_id === offer.id).reduce((s, g) => s + (BigInt(g.spending_limit) - BigInt(g.spent) - BigInt(g.reserved)), 0n));
  return {left, pool: left, shared: undefined, milestone: null as {id: string; definition: string} | null, covers: left >= price + fee, reason: ''};
}
export function sharedAllowance(data: ConsumerData, offerId: string) {
  const view = data.programmes.find(v => v.offers.some(o => o.id === offerId));
  const a = view && data.activation[view.programme.id];
  return a && a.allowances[0] ? {allowance: a.allowances[0], milestone: a.milestone, view: view!} : null;
}
/** What each sponsor still covers for this person, one total per asset (amounts in different assets are never added), largest asset id order.
 *  Reads the shared allowance where there is one, otherwise legacy per-service grants. */
export function sponsoredTotals(data: ConsumerData): {assetId: string; amount: bigint}[] {
  const totals = new Map<string, bigint>(); const seen = new Set<string>();
  const add = (assetId: string | undefined, n: bigint) => { const id = assetId ?? 'CKB'; totals.set(id, (totals.get(id) ?? 0n) + n); };
  const assetOf = (programmeId: string) => data.programmes.find(v => v.programme.id === programmeId)?.programme.settlementAssetId;
  for (const [pid, act] of Object.entries(data.activation)) { const a = act.allowances[0]; if (a) { seen.add(pid); if (!a.revoked_at && Date.parse(a.expires_at) > Date.now()) add(assetOf(pid), BigInt(a.remaining)); } }
  for (const g of data.access) { const v = data.programmes.find(x => x.offers.some(o => o.id === g.offer_id)); if (v && seen.has(v.programme.id)) continue; const l = BigInt(g.spending_limit) - BigInt(g.spent) - BigInt(g.reserved); if (l > 0n) add(v?.programme.settlementAssetId, l); }
  return [...totals].filter(([, n]) => n > 0n).map(([assetId, amount]) => ({assetId, amount}));
}
export const sponsoredFor = (data: ConsumerData, offer: Offer) => allowanceFor(data, offer).covers;

export const statusText = (state: string, kind?: string) => kind === 'review' && state === 'stopping' ? 'Review in progress' : ({authorized: 'Ready to start', active: 'In progress', stopping: 'Checking committed payments', finished: 'Finished', failed: 'Payment not completed'} as Record<string, string>)[state] ?? 'Checking status';
export const base = (v: ProgrammeView) => '/app/communities/' + v.community.id + '/programmes/' + v.programme.id;
export const servicePath = (v: ProgrammeView, id: string) => base(v) + '/services/' + id;
export const receiptPath = (v: ProgrammeView, id: string) => base(v) + '/activity/' + id;
export const earnPath = (v: ProgrammeView, id: string) => base(v) + '/opportunities/' + id;

export function useTheme() {
  const [theme, set] = useState<'light' | 'dark' | 'auto'>(() => (localStorage.getItem('twillby:theme') as never) ?? 'auto');
  useEffect(() => { const r = document.documentElement; if (theme === 'auto') r.removeAttribute('data-theme'); else r.dataset.theme = theme; localStorage.setItem('twillby:theme', theme); const m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', getComputedStyle(r).getPropertyValue('--bg').trim() || '#f5f3fb'); }, [theme]);
  return [theme, set] as const;
}
