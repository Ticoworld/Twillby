import React, {useEffect, useState} from 'react';
import {api} from '../api.js';
import {Icon} from './art.js';
import {Button, Empty, money, useFetch} from './core.js';
import {useAssets} from './assets.js';

/** The operator console: platform-wide, read-only. It answers five questions: is it healthy, who holds commitments, who can be paid,
 *  is every payment reconciled, and how much public trial capacity is left. Nothing here changes anything. See docs/architecture/OPERATOR_CONSOLE_CONTRACT.md. */
export type Health = {key: string; label: string; state: 'ok' | 'degraded' | 'down' | 'unknown'; checkedAt?: string; detail?: string};
export type Overview = {
  generatedAt: string; network: string; build: {commit: string; migrations: number}; health: Health[];
  totals: {byAsset?: {settlementAssetId: string; programmes: number; committed: string; reserved: string; spent: string; unallocated: string}[]; settled?: {settlementAssetId: string; principal: string; routingFee: string}[]; businesses: number; programmes: number; customers: number; providers: number; committed: string; reserved: string; spent: string; unallocated: string};
  businesses: {byAsset?: {settlementAssetId: string; allocated: string; reserved: string; spent: string; incentiveCommitted: string}[]; id: string; name: string; programmes: number; state: 'draft' | 'live' | 'paused' | 'ended'; allocated: string; reserved: string; spent: string; customers: number; incentiveCommitted: string; lastActivityAt: string | null}[];
  providers: {byAsset?: {settlementAssetId: string; settled: string; pending: string; routingFee?: string}[]; id: string; name: string; receiving: 'none' | 'provisioning' | 'control_verified' | 'ready' | 'blocked'; liveReady: boolean | null; services: number; settled: string; pending: string; lastSettledAt: string | null}[];
  incentives: {settlementAssetId?: string; cycleId: string; business: string; label: string; mode: 'merchant' | 'integration'; awarded: number; maxAwards: number; committed: string; reserved: string; spent: string; redeemBy: string; phase: 'earning' | 'redeeming' | 'ended' | 'stopped'}[];
  reconciliation: {settled: number; failed: number; inflight: number; ambiguous: number; openAgreements: number; lastBackupAt: string | null; attention: {settlementAssetId?: string; agreement: string; state: string; amount: string; business: string; provider: string; updatedAt: string; note: string}[]};
  trial: {state?: string; places: number; claimed: number; remaining: number; claimsEndAt: string | null; perCaseCap: string; combinedCap: string; spent: string};
};

export const OP_NAV = [['overview', 'Overview', 'home'], ['businesses', 'Businesses', 'store'], ['providers', 'Providers', 'bolt'], ['money', 'Money', 'money'], ['health', 'Health', 'shield'], ['recovery', 'Password resets', 'link']] as const;
export type OpTab = (typeof OP_NAV)[number][0];
export const opTab = (search: string): OpTab => { const t = new URLSearchParams(search).get('tab'); return OP_NAV.some(([k]) => k === t) ? t as OpTab : 'overview'; };

const ago = (iso: string | null | undefined) => {
  if (!iso) return 'never';
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : Math.round(s / 86400) + ' d ago';
};
const pct = (part: string, whole: string) => BigInt(whole) > 0n ? Math.min(100, Number(BigInt(part) * 100n / BigInt(whole))) : 0;
const RECEIVING: Record<Overview['providers'][number]['receiving'], [string, string]> = {
  ready: ['Can be paid', 'mint'], control_verified: ['Verified, not ready to receive', 'sun'], provisioning: ['Being set up', 'sun'], none: ['No payout wallet', ''], blocked: ['Blocked', 'rose'],
};
const STATE_TAG: Record<Health['state'], [string, string]> = {ok: ['Healthy', 'mint'], degraded: ['Degraded', 'sun'], down: ['Down', 'rose'], unknown: ['Not measured', '']};

type Item = {level: 'high' | 'medium'; text: string; where: OpTab};
/** What deserves a person's eyes first, derived from the same data so the list can never disagree with the tables below it. */
export function attention(o: Overview): Item[] {
  const items: Item[] = [];
  for (const a of o.reconciliation.attention) items.push({level: 'high', where: 'money', text: `Payment ${a.agreement} is ${a.state}${a.business ? ' for ' + a.business : ''}. ${a.note}`});
  for (const h of o.health) if (h.state === 'down' || h.state === 'degraded') items.push({level: h.state === 'down' ? 'high' : 'medium', where: 'health', text: `${h.label} is ${h.state}${h.detail ? ': ' + h.detail : ''}.`});
  for (const p of o.providers) if (p.services > 0 && p.receiving !== 'ready') items.push({level: 'medium', where: 'providers', text: `${p.name} has ${p.services} published ${p.services === 1 ? 'service' : 'services'} but cannot be paid yet (${RECEIVING[p.receiving][0].toLowerCase()}).`});
  for (const b of o.businesses) if (b.state === 'live' && BigInt(b.allocated) > 0n && pct(String(BigInt(b.spent) + BigInt(b.reserved)), b.allocated) >= 90) items.push({level: 'medium', where: 'businesses', text: `${b.name} has used ${pct(String(BigInt(b.spent) + BigInt(b.reserved)), b.allocated)}% of its budget.`});
  if ((!o.trial.state || o.trial.state === 'open') && o.trial.remaining <= 1) items.push({level: 'medium', where: 'health', text: o.trial.remaining === 0 ? 'No public trial places are left.' : 'One public trial place is left.'});
  if (o.reconciliation.openAgreements > 0) items.push({level: 'medium', where: 'money', text: `${o.reconciliation.openAgreements} help request${o.reconciliation.openAgreements === 1 ? ' is' : 's are'} still open.`});
  return items.sort((a, b) => Number(b.level === 'high') - Number(a.level === 'high'));
}

/** Does this person have operator access? Quiet: anyone else simply never sees the workspace. */
export function useOperatorAccess() {
  const [ok, setOk] = useState(false);
  useEffect(() => { let live = true; api<{operator: boolean}>('/operator/access').then(r => live && setOk(!!r.operator)).catch(() => live && setOk(false)); return () => { live = false; }; }, []);
  return ok;
}

const Tag = ({tone, children}: {tone: string; children: React.ReactNode}) => <span className={'tag ' + tone}>{children}</span>;
const Stat = ({n, label, sub}: {n: React.ReactNode; label: string; sub?: string}) => <div className="ostat"><b className="num">{n}</b><span>{label}</span>{sub && <small>{sub}</small>}</div>;
const Bar = ({spent, reserved, whole, label}: {spent: string; reserved: string; whole: string; label: string}) => <div className="obar" role="img" aria-label={label}><i className="s" style={{width: pct(spent, whole) + '%'}} /><i className="r" style={{width: Math.min(100 - pct(spent, whole), pct(reserved, whole)) + '%'}} /></div>;

export function Operator({tab}: {tab: OpTab}) {
  const q = useFetch(() => api<Overview>('/operator/overview'), [], 30000);
  const assets = useAssets(), m = (v: string, id?: string) => assets.fmt(id)(v), sym = (id?: string) => assets.get(id)?.symbol ?? 'an unknown asset';
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 15000); return () => clearInterval(t); }, []);
  // Ask the access endpoint directly: fetch errors are reworded for people, so their text cannot say why a read failed.
  const access = useFetch(() => api<{operator: boolean}>('/operator/access'), []);
  const forbidden = access.value?.operator === false;
  if (forbidden) return <div className="page"><Empty spot="offline" title="You do not have operator access"><p>This area is for the people who run this Twillby deployment. Your own businesses and services are in the other workspaces.</p><a className="btn soft" href="/app">Back home</a></Empty></div>;
  if (!q.value) return <div className="page"><h1>Operator console</h1>{q.error ? <p className="notice warn" role="alert"><Icon name="alert" size={20} /><span>The operator overview could not be loaded. <button className="link" onClick={() => void q.reload()}>Retry</button></span></p> : <div role="status" aria-label="Loading operator overview" aria-busy="true"><div className="skel" style={{height: 220, marginTop: 16}} /></div>}</div>;
  const o = q.value, items = attention(o);
  const title = OP_NAV.find(([k]) => k === tab)![1];
  return <div className="page operator">
    <div className="page-head"><div><h1>{tab === 'overview' ? 'Platform overview' : title}</h1>
      <p className="muted small" style={{margin: '4px 0 0'}}>{o.network === 'pudge-testnet' ? 'Pudge testnet' : o.network} · build {o.build.commit} · updated {ago(o.generatedAt)}</p></div>
      <Button tone="soft" small onClick={() => void q.reload()}><Icon name="refresh" size={16} fill={false} />Refresh</Button></div>
    {q.error && <p className="notice warn" role="alert"><Icon name="alert" size={20} /><span>The latest refresh failed, so this may be out of date. <button className="link" onClick={() => void q.reload()}>Retry</button></span></p>}

    {tab === 'overview' && <>
      <section className="panel col" aria-label="Needs attention" style={{gap: 10}}>
        <h2 style={{margin: 0}}>Needs attention</h2>
        {items.length === 0 ? <p className="muted" style={{margin: 0}}><Icon name="check" size={16} fill={false} /> Nothing needs attention. Every payment is accounted for.</p>
          : <ul className="olist">{items.map((i, n) => <li key={n}><span className={'dot ' + (i.level === 'high' ? 'rose' : 'sun')} aria-hidden="true" /><span className="grow">{i.text}</span><a className="link small" href={'/app/operator?tab=' + i.where}>Open</a></li>)}</ul>}
      </section>
      <section className="ostats" aria-label="Totals">
        <Stat n={o.totals.businesses} label="businesses" sub={o.totals.programmes + ' programmes'} />
        <Stat n={o.totals.customers} label="customers" />
        <Stat n={o.totals.providers} label="providers" sub={o.providers.filter(p => p.receiving === 'ready').length + ' can be paid'} />
        {o.totals.byAsset?.length ? o.totals.byAsset.map(t => <React.Fragment key={t.settlementAssetId}>
          <Stat n={m(t.committed, t.settlementAssetId)} label={'committed in ' + sym(t.settlementAssetId)} sub={m(t.unallocated, t.settlementAssetId) + ' unused · ' + t.programmes + (t.programmes === 1 ? ' programme' : ' programmes')} />
          <Stat n={m(t.spent, t.settlementAssetId)} label={'spent in ' + sym(t.settlementAssetId)} sub={m(t.reserved, t.settlementAssetId) + ' reserved'} /></React.Fragment>) : <>
        <Stat n={money(o.totals.committed)} label="committed by businesses" sub={money(o.totals.unallocated) + ' unused campaign budget'} />
        <Stat n={money(o.totals.spent)} label="spent" sub={money(o.totals.reserved) + ' reserved'} /></>}
        {o.totals.settled?.map(t => <Stat key={'s' + t.settlementAssetId} n={m(t.principal, t.settlementAssetId)} label={'settled to providers in ' + sym(t.settlementAssetId)} sub={m(t.routingFee, t.settlementAssetId) + ' routing fees'} />)}
      </section>
      <div className="osplit">
        <section className="panel col" style={{gap: 10}} aria-label="Health summary"><h2 style={{margin: 0}}>Health</h2>
          <ul className="olist">{o.health.map(h => <li key={h.key}><span className={'dot ' + ({ok: 'mint', degraded: 'sun', down: 'rose', unknown: ''}[h.state])} aria-hidden="true" /><span className="grow">{h.label}</span><Tag tone={STATE_TAG[h.state][1]}>{STATE_TAG[h.state][0]}</Tag></li>)}</ul>
          <a className="link small" href="/app/operator?tab=health">All checks</a></section>
        <section className="panel col" style={{gap: 10}} aria-label="Public trial"><h2 style={{margin: 0}}>Public trial</h2>
          <div className="row" style={{gap: 14}}><b className="num" style={{fontSize: '2rem'}}>{o.trial.remaining}</b><span className="muted">of {o.trial.places} places left</span></div>
          <div className="obar" role="img" aria-label={o.trial.claimed + ' of ' + o.trial.places + ' places claimed'}><i className="s" style={{width: Math.round(o.trial.claimed / Math.max(1, o.trial.places) * 100) + '%'}} /></div>
          <p className="muted small" style={{margin: 0}}>New claims end {o.trial.claimsEndAt ? new Date(o.trial.claimsEndAt).toLocaleDateString(undefined, {month: 'long', day: 'numeric'}) : 'at an unconfigured cutoff'}. Each place is capped at {money(o.trial.perCaseCap)}; all places together at {money(o.trial.combinedCap)}.</p></section>
      </div>
    </>}

    {tab === 'businesses' && <>
      <p className="muted" style={{margin: 0}}>Each business sets its own budget. Commitments are money set aside for its customers; spent is what experts have been paid.</p>
      {o.businesses.length === 0 ? <Empty spot="community" title="No businesses yet"><p>They appear here when someone creates a campaign.</p></Empty> :
        <div className="otable" role="table" aria-label="Businesses">
          <div className="orow ohead" role="row"><span role="columnheader">Business</span><span role="columnheader">Status</span><span role="columnheader">Customers</span><span role="columnheader">Budget used</span><span role="columnheader">Benefits and rewards set aside</span><span role="columnheader">Last activity</span></div>
          {o.businesses.map(b => <div className="orow" role="row" key={b.id}>
            <span role="cell" data-label="Business"><b>{b.name}</b><small>{b.programmes} {b.programmes === 1 ? 'programme' : 'programmes'}</small></span>
            <span role="cell" data-label="Status"><Tag tone={b.state === 'live' ? 'mint' : b.state === 'paused' ? 'sun' : ''}>{b.state[0].toUpperCase() + b.state.slice(1)}</Tag></span>
            <span role="cell" data-label="Customers">{b.customers}</span>
            <span role="cell" data-label="Budget used">{(b.byAsset?.length ? b.byAsset : [{settlementAssetId: undefined, allocated: b.allocated, reserved: b.reserved, spent: b.spent, incentiveCommitted: b.incentiveCommitted}]).map(x => <div key={x.settlementAssetId ?? 'ckb'}><Bar spent={x.spent} reserved={x.reserved} whole={x.allocated} label={m(x.spent, x.settlementAssetId) + ' spent of ' + m(x.allocated, x.settlementAssetId)} /><small>{m(x.spent, x.settlementAssetId)} spent · {m(x.reserved, x.settlementAssetId)} reserved of {m(x.allocated, x.settlementAssetId)}{b.byAsset && b.byAsset.length > 1 ? ' in ' + sym(x.settlementAssetId) : ''}</small></div>)}</span>
            <span role="cell" data-label="Benefits committed">{(b.byAsset?.length ? b.byAsset : [{settlementAssetId: undefined, incentiveCommitted: b.incentiveCommitted}]).map(x => <div key={x.settlementAssetId ?? 'ckb'}>{m(x.incentiveCommitted, x.settlementAssetId)}</div>)}</span>
            <span role="cell" data-label="Last activity">{ago(b.lastActivityAt)}</span></div>)}
        </div>}
    </>}

    {tab === 'providers' && <>
      <p className="muted" style={{margin: 0}}>An expert can be paid only when their payout wallet is checked and ready. A published service without that is a business expecting help that cannot be paid for.</p>
      {o.providers.length === 0 ? <Empty spot="community" title="No experts yet"><p>They appear when someone publishes a service.</p></Empty> :
        <div className="otable" role="table" aria-label="Providers">
          <div className="orow ohead" role="row"><span role="columnheader">Expert</span><span role="columnheader">Ready to be paid</span><span role="columnheader">Live sessions</span><span role="columnheader">Services</span><span role="columnheader">Paid</span><span role="columnheader">Pending</span></div>
          {o.providers.map(p => <div className="orow" role="row" key={p.id}>
            <span role="cell" data-label="Provider"><b>{p.name}</b><small>last paid {ago(p.lastSettledAt)}</small></span>
            <span role="cell" data-label="Payout readiness"><Tag tone={RECEIVING[p.receiving][1]}>{RECEIVING[p.receiving][0]}</Tag></span>
            <span role="cell" data-label="Live sessions">{p.liveReady === null ? 'Not measured' : p.liveReady ? 'Ready' : 'Not ready'}</span>
            <span role="cell" data-label="Services">{p.services}</span>
            <span role="cell" data-label="Settled">{p.byAsset?.length ? p.byAsset.map(x => <div key={x.settlementAssetId}>{m(x.settled, x.settlementAssetId)}{p.byAsset!.length > 1 ? ' ' + sym(x.settlementAssetId) : ''}</div>) : money(p.settled)}</span>
            <span role="cell" data-label="Pending">{p.byAsset?.length ? p.byAsset.map(x => <div key={x.settlementAssetId}>{m(x.pending, x.settlementAssetId)}{p.byAsset!.length > 1 ? ' ' + sym(x.settlementAssetId) : ''}</div>) : money(p.pending)}</span></div>)}
        </div>}
    </>}

    {tab === 'money' && <>
      <section className="ostats" aria-label="Reconciliation">
        <Stat n={o.reconciliation.settled} label="settled" /><Stat n={o.reconciliation.inflight} label="open dispatch claims" /><Stat n={o.reconciliation.failed} label="failed" /><Stat n={o.reconciliation.ambiguous} label="ambiguous" sub="status-only, not retried" /><Stat n={o.reconciliation.openAgreements} label="open help requests" sub={'last backup ' + ago(o.reconciliation.lastBackupAt)} />
      </section>
      <section className="panel col" style={{gap: 10}} aria-label="Payments to review"><h2 style={{margin: 0}}>Payments to review</h2>
        {o.reconciliation.attention.length === 0 ? <p className="muted" style={{margin: 0}}>None. Every payment has finished.</p> :
          <ul className="olist">{o.reconciliation.attention.map(a => <li key={a.agreement} className="top"><span className="dot rose" aria-hidden="true" /><span className="grow"><b>…{a.agreement}</b> · {a.state} · {m(a.amount, a.settlementAssetId)}<small className="muted" style={{display: 'block'}}>{a.business} → {a.provider} · {ago(a.updatedAt)}. {a.note}</small></span></li>)}</ul>}</section>
      <section className="panel col" style={{gap: 10}} aria-label="Benefit campaigns"><h2 style={{margin: 0}}>Benefit campaigns</h2>
        {o.incentives.length === 0 ? <p className="muted" style={{margin: 0}}>No benefit campaigns yet.</p> :
          <div className="otable" role="table" aria-label="Benefit campaigns"><div className="orow ohead" role="row"><span role="columnheader">Campaign</span><span role="columnheader">Confirmed by</span><span role="columnheader">Unlocked</span><span role="columnheader">Committed</span><span role="columnheader">Spent</span><span role="columnheader">Status</span></div>
            {o.incentives.map(i => <div className="orow" role="row" key={i.cycleId}>
              <span role="cell" data-label="Programme"><b>{i.label}</b><small>{i.business}</small></span>
              <span role="cell" data-label="Confirmed by">{i.mode === 'merchant' ? 'The business' : 'Its product'}</span>
              <span role="cell" data-label="Unlocked">{i.awarded} of {i.maxAwards}</span>
              <span role="cell" data-label="Committed">{m(i.committed, i.settlementAssetId)}<small>{m(i.reserved, i.settlementAssetId)} reserved</small></span>
              <span role="cell" data-label="Spent">{m(i.spent, i.settlementAssetId)}</span>
              <span role="cell" data-label="Status"><Tag tone={i.phase === 'earning' ? 'mint' : i.phase === 'redeeming' ? 'sun' : ''}>{({earning: 'Open', redeeming: 'Redeeming', ended: 'Ended', stopped: 'Stopped'})[i.phase]}</Tag></span></div>)}</div>}</section>
    </>}

    {tab === 'recovery' && <Recovery />}
    {tab === 'health' && <>
      <section className="panel col" style={{gap: 10}} aria-label="Checks"><h2 style={{margin: 0}}>Checks</h2>
        <ul className="olist">{o.health.map(h => <li key={h.key} className="top"><span className={'dot ' + ({ok: 'mint', degraded: 'sun', down: 'rose', unknown: ''}[h.state])} aria-hidden="true" /><span className="grow"><b>{h.label}</b>{h.detail && <small className="muted" style={{display: 'block'}}>{h.detail}</small>}</span><span className="col" style={{alignItems: 'flex-end', gap: 2}}><Tag tone={STATE_TAG[h.state][1]}>{STATE_TAG[h.state][0]}</Tag><small className="faint">{h.checkedAt ? 'checked ' + ago(h.checkedAt) : 'no timestamp'}</small></span></li>)}</ul></section>
      <section className="panel col" style={{gap: 10}} aria-label="Public trial capacity"><h2 style={{margin: 0}}>Public trial capacity</h2>
        <div className="ostats" style={{margin: 0}}><Stat n={o.trial.remaining} label="places left" sub={'of ' + o.trial.places} /><Stat n={o.trial.claimed} label="claimed" /><Stat n={money(o.trial.spent)} label="spent so far" sub={'of ' + money(o.trial.combinedCap) + ' combined'} /></div>
        <p className="muted small" style={{margin: 0}}>Claims end {o.trial.claimsEndAt ? new Date(o.trial.claimsEndAt).toLocaleString(undefined, {month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit'}) : 'at an unconfigured cutoff'}. Routine automated checks should not use these places.</p></section>
      <p className="tiny faint">Build {o.build.commit} · migration {o.build.migrations} · {o.network}</p>
    </>}
  </div>;
}

/** Open password reset requests. Twillby sends no email: the operator copies the one-time link and sends it to the person. */
function Recovery() {
  const q = useFetch(() => api<{items: {email: string; name: string; requestedAt: string; expiresAt: string; link: string}[]}>('/operator/recovery'), [], 30000);
  const [copied, setCopied] = useState('');
  if (q.error) return <p className="notice warn" role="alert"><Icon name="alert" size={20} /><span>Reset requests could not be loaded. <button className="link" onClick={() => void q.reload()}>Retry</button></span></p>;
  const items = q.value?.items ?? [];
  return <section className="panel col" style={{gap: 10}} aria-label="Password resets">
    <p className="muted small" style={{margin: 0}}>Email the link to the person who asked. Each link works once, for one hour.</p>
    {!q.value ? <p className="muted">Loading…</p> : !items.length ? <p className="muted">No open requests.</p> :
      <ul className="olist">{items.map(r => <li key={r.link} className="top"><span className="grow"><b>{r.email}</b><small className="muted"> · {r.name} · asked {ago(r.requestedAt)} · expires {new Date(r.expiresAt).toLocaleTimeString()}</small></span>
        <Button tone="soft" small onClick={() => void navigator.clipboard.writeText(r.link).then(() => setCopied(r.link))}>{copied === r.link ? 'Copied' : 'Copy link'}</Button></li>)}</ul>}
  </section>;
}
