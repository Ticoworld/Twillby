import React, {useEffect, useRef, useState} from 'react';
import {api} from '../api.js';
import {Icon} from './art.js';
import {Button, Empty, money} from './core.js';

/** The platform operator console. It reads the authenticated, audited, read-only API in docs/architecture/PLATFORM_ADMIN.md and nothing else:
 *  no repair, payment or account action exists here, and none is offered. */
export type Overview = {auditId: string; observedAt: string; businesses: number; sponsoredCustomers: number; merchantPassholders: number; enabledProviderProfiles: number; publishedProgrammes: number;
  programmeLedger: {allocated: string; checkoutReserved: string; benefitAndRewardReserved: string; spent: string}; settledCommerce: {units: number; principal: string; fees: string}; openDispatchClaims: number};
export type Business = {id: string; name: string; programmes: number; allocated: string; reserved: string; spent: string};
export type Dispatch = {id: string; sourceKind: string; state: string; amountShannons: string; maxFeeShannons: string; paymentSuffix: string | null; createdAt: string; claimedAt: string | null};
export type Page<T> = {auditId: string; items: T[]; nextCursor: string | null};
export type HealthInfo = {auditId: string; observedAt: string; network: string | null; commerceWorker: boolean; paymentWorker: boolean;
  trial: {state: 'unconfigured' | 'unavailable' | 'ended' | 'open'; claimed?: number; slots?: number; remaining?: number; aggregateCapShannons?: string; endsAt?: string}};

export const OP_NAV = [['overview', 'Overview', 'home'], ['businesses', 'Businesses', 'store'], ['payments', 'Payments', 'money'], ['health', 'Health', 'shield']] as const;
export type OpTab = (typeof OP_NAV)[number][0];
export const opTab = (search: string): OpTab => { const t = new URLSearchParams(search).get('tab'); return OP_NAV.some(([k]) => k === t) ? t as OpTab : 'overview'; };

const ago = (iso: string | null | undefined) => {
  if (!iso) return 'never';
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : Math.round(s / 86400) + ' d ago';
};
const pct = (part: bigint, whole: bigint) => whole > 0n ? Math.min(100, Number(part * 100n / whole)) : 0;
const used = (b: Business) => BigInt(b.spent) + BigInt(b.reserved);
const STALE_MS = 15 * 60e3;

/** Is this person a platform administrator? The API has no separate access check, and every authorized read is audited, so ask once per browser session and remember the answer. */
export function useOperatorAccess() {
  const [ok, setOk] = useState(() => { try { return sessionStorage.getItem('twillby:operator') === '1'; } catch { return false; } });
  useEffect(() => {
    let known: string | null = null; try { known = sessionStorage.getItem('twillby:operator'); } catch { /* private mode */ }
    if (known !== null) return;
    let live = true;
    api<Overview>('/platform-admin/overview').then(() => { try { sessionStorage.setItem('twillby:operator', '1'); } catch { /* private mode */ } if (live) setOk(true); })
      .catch(e => { if ((e as {status?: number}).status === 403) { try { sessionStorage.setItem('twillby:operator', '0'); } catch { /* private mode */ } } });
    return () => { live = false; };
  }, []);
  return ok;
}

/** One audited read with its own freshness. Errors keep the last good data on screen, marked as out of date. */
function useRead<T>(path: string, every = 0) {
  const [state, set] = useState<{value?: T; error?: number | string; at?: number}>({});
  const [busy, setBusy] = useState(false);
  const load = async () => { setBusy(true); try { const value = await api<T>(path); set({value, at: Date.now()}); } catch (e) { set(s => ({...s, error: (e as {status?: number}).status ?? (e as Error).message})); } finally { setBusy(false); } };
  useEffect(() => { set({}); void load(); if (!every) return; const t = setInterval(() => { if (!document.hidden) void load(); }, every); return () => clearInterval(t); }, [path]);
  return {...state, busy, reload: load};
}

/** Cursor pages: the first page loads at once, "Show more" asks for the next. */
function usePaged<T>(path: string) {
  const [items, setItems] = useState<T[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<number | string | undefined>();
  const [auditId, setAudit] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const more = async (reset = false) => {
    setBusy(true);
    try { const page = await api<Page<T>>(path + (!reset && next ? '?after=' + next : '')); setItems(i => reset ? page.items : [...i, ...page.items]); setNext(page.nextCursor); setAudit(page.auditId); setLoaded(true); setError(undefined); }
    catch (e) { setError((e as {status?: number}).status ?? (e as Error).message); } finally { setBusy(false); }
  };
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; } setItems([]); setNext(null); setLoaded(false); void more(true); }, [path]);
  return {items, next, error, auditId, loaded, busy, more: () => more(false), refresh: () => more(true)};
}

const Tag = ({tone, children}: {tone: string; children: React.ReactNode}) => <span className={'tag ' + tone}>{children}</span>;
const Stat = ({n, label, sub}: {n: React.ReactNode; label: string; sub?: string}) => <div className="ostat"><b className="num">{n}</b><span>{label}</span>{sub && <small>{sub}</small>}</div>;
const Bar = ({spent, reserved, whole, label}: {spent: bigint; reserved: bigint; whole: bigint; label: string}) => <div className="obar" role="img" aria-label={label}><i className="s" style={{width: pct(spent, whole) + '%'}} /><i className="r" style={{width: Math.min(100 - pct(spent, whole), pct(reserved, whole)) + '%'}} /></div>;
const DENIED = (e: unknown) => e === 403 || e === 401;

function Unavailable({error, retry}: {error: number | string; retry: () => void}) {
  if (DENIED(error)) return <div className="page"><Empty spot="offline" title="You do not have operator access"><p>This area is for the people who run this Twillby deployment. Your own businesses and services are in the other workspaces.</p><a className="btn soft" href="/app">Back home</a></Empty></div>;
  return <div className="page"><p className="notice warn" role="alert"><Icon name="alert" size={20} /><span>{error === 503 ? 'Operator reads are not available on this deployment right now. Nothing was recorded.' : 'The operator console could not be loaded.'} <button className="link" onClick={retry}>Try again</button></span></p></div>;
}

function Head({title, observedAt, auditId, busy, reload}: {title: string; observedAt?: string; auditId?: string; busy: boolean; reload: () => void}) {
  return <div className="page-head"><div><span className="eyebrow">Operator console · read only</span><h1>{title}</h1>
    <p className="muted small" style={{margin: '4px 0 0'}}>{observedAt ? 'Observed ' + ago(observedAt) : 'Loading'}{auditId ? ' · audit ' + auditId.slice(-8) : ''} · every read here is recorded in the audit log</p></div>
    <Button tone="soft" small busy={busy} onClick={reload}><Icon name="refresh" size={16} fill={false} />Refresh</Button></div>;
}

type Item = {level: 'high' | 'medium'; text: string; where: OpTab};
/** What deserves a person's eyes first. Built only from what the API reports, never inferred. */
export function attention(o: Overview | undefined, h: HealthInfo | undefined, open: Dispatch[]): Item[] {
  const items: Item[] = [];
  if (h) {
    if (!h.commerceWorker) items.push({level: 'high', where: 'health', text: 'The commerce worker has not started.'});
    if (!h.paymentWorker) items.push({level: 'high', where: 'health', text: 'The payment worker has not started.'});
    if (h.trial.state === 'open' && (h.trial.remaining ?? 99) <= 1) items.push({level: 'medium', where: 'health', text: h.trial.remaining === 0 ? 'No public trial places are left.' : 'One public trial place is left.'});
    if (h.trial.state === 'unavailable') items.push({level: 'medium', where: 'health', text: 'Public trial capacity could not be read.'});
  }
  const old = open.filter(d => Date.now() - Date.parse(d.claimedAt ?? d.createdAt) > STALE_MS);
  if (old.length) items.push({level: 'high', where: 'payments', text: `${old.length} payment dispatch${old.length === 1 ? ' has' : 'es have'} been open for more than 15 minutes. They may need reconciliation.`});
  if (o && o.openDispatchClaims > 0 && !old.length) items.push({level: 'medium', where: 'payments', text: `${o.openDispatchClaims} payment dispatch${o.openDispatchClaims === 1 ? ' is' : 'es are'} in progress.`});
  return items.sort((a, b) => Number(b.level === 'high') - Number(a.level === 'high'));
}

export function Operator({tab}: {tab: OpTab}) {
  const ov = useRead<Overview>('/platform-admin/overview', tab === 'overview' ? 30000 : 0);
  const health = useRead<HealthInfo>('/platform-admin/health', tab === 'overview' || tab === 'health' ? 30000 : 0);
  const open = usePaged<Dispatch>('/platform-admin/exceptions');
  const biz = usePaged<Business>('/platform-admin/businesses');
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 15000); return () => clearInterval(t); }, []);
  const denied = [ov.error, open.error, biz.error].some(DENIED);
  if (denied && !ov.value) return <Unavailable error={403} retry={() => void ov.reload()} />;
  if (!ov.value) return ov.error ? <Unavailable error={ov.error} retry={() => void ov.reload()} /> : <div className="page"><div className="skel" style={{height: 40, width: 260}} /><div className="skel" style={{height: 220, marginTop: 16}} /></div>;
  const o = ov.value, led = o.programmeLedger, h = health.value;
  const items = attention(o, h, open.items);
  const stale = !!ov.error;
  return <div className="page operator">
    <Head title={OP_NAV.find(([k]) => k === tab)![1] === 'Overview' ? 'Platform overview' : OP_NAV.find(([k]) => k === tab)![1]} observedAt={o.observedAt} auditId={o.auditId} busy={ov.busy || health.busy} reload={() => { void ov.reload(); void health.reload(); void open.refresh(); void biz.refresh(); }} />
    {stale && <p className="notice warn" role="alert"><Icon name="alert" size={20} /><span>The latest refresh failed, so what you see may be out of date. <button className="link" onClick={() => void ov.reload()}>Retry</button></span></p>}

    {tab === 'overview' && <>
      <section className="panel col" aria-label="Needs attention" style={{gap: 10}}><h2 style={{margin: 0}}>Needs attention</h2>
        {items.length === 0 ? <p className="muted" style={{margin: 0}}><Icon name="check" size={16} fill={false} /> Nothing needs attention right now.{!h && ' Health is still loading.'}</p>
          : <ul className="olist">{items.map((i, n) => <li key={n}><span className={'dot ' + (i.level === 'high' ? 'rose' : 'sun')} aria-hidden="true" /><span className="grow">{i.text}</span><a className="link small" href={'/app/operator?tab=' + i.where}>Open</a></li>)}</ul>}</section>
      <section className="ostats" aria-label="Totals">
        <Stat n={o.businesses} label="businesses" sub={o.publishedProgrammes + ' published programmes'} />
        <Stat n={o.sponsoredCustomers} label="sponsored customers" sub={o.merchantPassholders + ' pass holders (may overlap)'} />
        <Stat n={o.enabledProviderProfiles} label="enabled provider profiles" />
        <Stat n={money(led.allocated)} label="allocated to programmes" sub={money(String(BigInt(led.checkoutReserved) + BigInt(led.benefitAndRewardReserved))) + ' reserved'} />
        <Stat n={money(o.settledCommerce.principal)} label="settled to providers" sub={o.settledCommerce.units + ' payments · ' + money(o.settledCommerce.fees) + ' network fees'} />
      </section>
      <section className="panel col" style={{gap: 10}} aria-label="Programme ledger"><h2 style={{margin: 0}}>Where programme money is</h2>
        <Bar spent={BigInt(led.spent)} reserved={BigInt(led.checkoutReserved) + BigInt(led.benefitAndRewardReserved)} whole={BigInt(led.allocated)} label="Spent and reserved of allocated" />
        <p className="muted small" style={{margin: 0}}>{money(led.spent)} spent · {money(led.checkoutReserved)} reserved for checkouts · {money(led.benefitAndRewardReserved)} reserved for benefits and rewards · of {money(led.allocated)} allocated.</p></section>
    </>}

    {tab === 'businesses' && <>
      <p className="muted" style={{margin: 0}}>Each business sets its own budget. Reserved is money set aside for its customers' checkouts, benefits and rewards; spent has settled.</p>
      {biz.error && !biz.loaded ? <Unavailable error={biz.error} retry={() => void biz.refresh()} /> : !biz.loaded ? <div className="skel" style={{height: 180}} /> : biz.items.length === 0 ? <Empty spot="community" title="No businesses yet"><p>They appear here when someone creates a campaign.</p></Empty> :
        <div className="otable ocols-b" role="table" aria-label="Businesses">
          <div className="orow ohead" role="row"><span role="columnheader">Business</span><span role="columnheader">Programmes</span><span role="columnheader">Budget used</span><span role="columnheader">Allocated</span></div>
          {biz.items.map(b => <div className="orow" role="row" key={b.id}>
            <span role="cell" data-label="Business"><b>{b.name}</b><small>…{b.id.slice(-8)}</small></span>
            <span role="cell" data-label="Programmes">{b.programmes}</span>
            <span role="cell" data-label="Budget used"><Bar spent={BigInt(b.spent)} reserved={BigInt(b.reserved)} whole={BigInt(b.allocated)} label={money(b.spent) + ' spent of ' + money(b.allocated)} /><small>{money(b.spent)} spent · {money(b.reserved)} reserved{BigInt(b.allocated) > 0n ? ' · ' + pct(used(b), BigInt(b.allocated)) + '% used' : ''}</small></span>
            <span role="cell" data-label="Allocated">{money(b.allocated)}</span></div>)}
        </div>}
      {biz.next && <div><Button tone="line" busy={biz.busy} onClick={() => void biz.more()}>Show more businesses</Button></div>}
      {biz.error && biz.loaded && <p className="notice warn" role="alert"><Icon name="alert" size={20} /><span>The next page could not be loaded. <button className="link" onClick={() => void biz.more()}>Retry</button></span></p>}
    </>}

    {tab === 'payments' && <>
      <section className="ostats" aria-label="Settled payments">
        <Stat n={o.settledCommerce.units} label="settled payments" sub={money(o.settledCommerce.principal) + ' paid to providers'} /><Stat n={money(o.settledCommerce.fees)} label="network fees paid" /><Stat n={o.openDispatchClaims} label="open dispatches" sub="prepared or claimed, not yet settled" />
      </section>
      <section className="panel col" style={{gap: 10}} aria-label="Open payment dispatches"><h2 style={{margin: 0}}>Open payment dispatches</h2>
        <p className="muted small" style={{margin: 0}}>A dispatch is prepared, then claimed while the payment is sent. It normally closes within moments. One that stays open is worth a look; this console cannot change it.</p>
        {open.error && !open.loaded ? <p className="notice warn" role="alert"><Icon name="alert" size={20} /><span>Dispatches could not be read. <button className="link" onClick={() => void open.refresh()}>Retry</button></span></p>
          : !open.loaded ? <div className="skel" style={{height: 100}} /> : open.items.length === 0 ? <p className="muted" style={{margin: 0}}><Icon name="check" size={16} fill={false} /> No open dispatches. Everything sent has settled or closed.</p> :
          <ul className="olist">{open.items.map(d => { const old = Date.now() - Date.parse(d.claimedAt ?? d.createdAt) > STALE_MS; return <li key={d.id} className="top"><span className={'dot ' + (old ? 'rose' : 'sun')} aria-hidden="true" /><span className="grow"><b>{money(d.amountShannons)}</b> · {d.state}{d.paymentSuffix ? ' · …' + d.paymentSuffix : ''}<small className="muted" style={{display: 'block'}}>{d.sourceKind.replace(/_/g, ' ')} · up to {money(d.maxFeeShannons)} fee · created {ago(d.createdAt)}{d.claimedAt ? ' · claimed ' + ago(d.claimedAt) : ''}{old ? ' · open for more than 15 minutes' : ''}</small></span></li>; })}</ul>}
        {open.next && <div><Button tone="line" small busy={open.busy} onClick={() => void open.more()}>Show more</Button></div>}</section>
    </>}

    {tab === 'health' && <>
      {health.error && !h ? <Unavailable error={health.error} retry={() => void health.reload()} /> : !h ? <div className="skel" style={{height: 160}} /> : <>
        <section className="panel col" style={{gap: 10}} aria-label="Checks"><h2 style={{margin: 0}}>Checks</h2>
          <ul className="olist">
            <li><span className="dot mint" aria-hidden="true" /><span className="grow"><b>Network</b><small className="muted" style={{display: 'block'}}>{h.network ?? 'Not reported'}</small></span></li>
            <li><span className={'dot ' + (h.commerceWorker ? 'mint' : 'rose')} aria-hidden="true" /><span className="grow"><b>Commerce worker</b></span><Tag tone={h.commerceWorker ? 'mint' : 'rose'}>{h.commerceWorker ? 'Started' : 'Not started'}</Tag></li>
            <li><span className={'dot ' + (h.paymentWorker ? 'mint' : 'rose')} aria-hidden="true" /><span className="grow"><b>Payment worker</b></span><Tag tone={h.paymentWorker ? 'mint' : 'rose'}>{h.paymentWorker ? 'Started' : 'Not started'}</Tag></li>
          </ul>
          <p className="tiny faint" style={{margin: 0}}>Worker status is whether each worker started in this process. It is not a measure of recent successful payments. Observed {ago(h.observedAt)}.</p></section>
        <section className="panel col" style={{gap: 10}} aria-label="Public trial capacity"><h2 style={{margin: 0}}>Public trial capacity</h2>
          {h.trial.state === 'unconfigured' ? <p className="muted" style={{margin: 0}}>Not configured on this server. Capacity is not measured here.</p>
            : h.trial.state === 'unavailable' ? <p className="notice warn" role="alert"><Icon name="alert" size={20} /><span>The trial configuration could not be read, so capacity is unknown.</span></p>
            : <><div className="ostats" style={{margin: 0}}><Stat n={h.trial.remaining ?? 0} label="places left" sub={'of ' + h.trial.slots} /><Stat n={h.trial.claimed ?? 0} label="claimed" /><Stat n={money(h.trial.aggregateCapShannons ?? '0')} label="combined cap" /></div>
              <div className="obar" role="img" aria-label={(h.trial.claimed ?? 0) + ' of ' + h.trial.slots + ' places claimed'}><i className="s" style={{width: Math.round((h.trial.claimed ?? 0) / Math.max(1, h.trial.slots ?? 1) * 100) + '%'}} /></div>
              <p className="muted small" style={{margin: 0}}>{h.trial.state === 'ended' ? 'Claims ended ' : 'Claims end '}{h.trial.endsAt ? new Date(h.trial.endsAt).toLocaleString(undefined, {month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit'}) : ''}. Routine automated checks should not use these places.</p></>}</section>
      </>}
    </>}
  </div>;
}
