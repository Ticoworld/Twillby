import React, {useEffect, useMemo, useState} from 'react';
import {UNAVAILABLE, useAssetMoney, useAssets} from './assets.js';
import {CKB_ID, units} from '../asset.js';
import {api} from '../api.js';
import type {Activity, ProgrammeView} from '../consumer-data.js';
import {Icon, Spot} from './art.js';
import {BlockerCard} from './blocker.js';
import {duration} from './activation.js';
import {Metric} from './kit.js';
import {priceTerms, releaseRule} from './terms.js';
import {Button, ErrorPanel, Sheet, Skeletons, kindInfo, receiptPath, statusText, useFetch} from './core.js';

type Case = {view: ProgrammeView; item: Activity};
const live = (s: string) => ['authorized', 'active', 'stopping'].includes(s);
const ago = (iso: string) => { const m = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000)); return m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };

/** One place for an expert's day: who is stuck, what is running, what was delivered, what was paid. */
export function ExpertDesk({cases}: {cases: Case[]}) {
  const [sel, setSel] = useState('');
  const [narrow, setNarrow] = useState(() => matchMedia('(max-width: 980px)').matches);
  useEffect(() => { const q = matchMedia('(max-width: 980px)'); const f = () => setNarrow(q.matches); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, []);
  const groups = useMemo(() => [['Now', cases.filter(c => c.item.state === 'active' || c.item.state === 'stopping')], ['Requested', cases.filter(c => c.item.state === 'authorized')], ['Finished', cases.filter(c => ['finished', 'failed'].includes(c.item.state))]] as const, [cases]);
  const current = cases.find(c => c.item.id === sel) ?? (narrow ? undefined : groups.flatMap(g => g[1])[0]);
  const {fmt, get} = useAssets();
  // The programme's own asset, never a guess: a case whose asset the registry cannot name is counted apart and its amount stays hidden.
  const idOf = (c: Case) => c.view.programme.settlementAssetId ?? CKB_ID;
  const spentOf = (c: Case) => { try { return units(c.item.spent_shannons); } catch { return null; } };
  const done = cases.filter(c => c.item.state === 'finished').length;
  const open = cases.filter(c => live(c.item.state)).length;
  const bySponsor = useMemo(() => { const m = new Map<string, {name: string; n: number; sum: bigint | null; asset: string}>(); for (const c of cases) if (c.item.state === 'finished') { const k = c.view.community.id + '/' + idOf(c), e = m.get(k) ?? {name: c.view.community.name, n: 0, sum: 0n, asset: idOf(c)}, n = spentOf(c); m.set(k, {...e, n: e.n + 1, sum: e.sum === null || n === null ? null : e.sum + n}); } return [...m.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name)); }, [cases]);

  const waiting = cases.filter(c => c.item.state === 'authorized').length;
  // The ledger's provider principal is what actually reached this expert; case totals also carry routing fees.
  const ledger = useFetch(() => api<Earning[]>('/commerce/provider-earnings'), [], 30000);
  const earned = useMemo(() => { const m = new Map<string, bigint>(); for (const r of ledger.value ?? []) m.set(r.settlementAssetId, (m.get(r.settlementAssetId) ?? 0n) + BigInt(r.provider_principal_units)); return m.size ? [...m] : [[CKB_ID, 0n] as [string, bigint]]; }, [ledger.value]);
  return <section className="desk-wrap" aria-label="Cases">
    <div className="metrics">
      <Metric label="Waiting" value={waiting} sub={waiting === 1 ? 'customer' : 'customers'} info="Requests where the customer has not started yet." />
      <Metric label="Active" value={open - waiting} sub="in progress" />
      <Metric label="Finished" value={done} sub={done === 1 ? 'case' : 'cases'} />
      {(ledger.value ? earned : [[CKB_ID, null] as [string, bigint | null]]).map(([id, sum]) => <Metric key={id} tone="good" label={'Earned' + (earned.length > 1 ? ' in ' + (get(id)?.symbol ?? 'unknown currency') : '')} value={sum === null ? (ledger.error ? UNAVAILABLE : '…') : fmt(id)(String(sum))} sub="paid to you" info="Paid into your payout wallet. Money still being held is not included." />)}
    </div>
    <UpNext cases={cases} />
    {cases.length === 0 ? <div className="desk-empty"><Spot name="activity" /><b>No cases yet</b><small>When a customer picks you, their problem shows up here.</small></div> :
      <div className="desk">
        <nav className="desk-list" aria-label="Cases list">{groups.map(([name, list]) => list.length > 0 && <div key={name}><h3 aria-level={2}>{name} <span>{list.length}</span></h3>
          {list.map(c => <button key={c.item.id} className={'case' + (current?.item.id === c.item.id ? ' on' : '')} onClick={() => setSel(c.item.id)} aria-current={current?.item.id === c.item.id}>
            <span className={'sd ' + c.item.state} aria-hidden="true" /><span className="grow"><b>{c.item.title}</b><small>{(() => { const k = c.view.offers.find(o => o.id === c.item.offer_id)?.kind; return k ? kindInfo[k].label + ' · ' : ''; })()}{statusText(c.item.state, c.view.offers.find(o => o.id === c.item.offer_id)?.kind)} · {c.view.community.name} · {ago(c.item.created_at)}</small></span>
          </button>)}</div>)}</nav>
        {!narrow && (current ? <CaseDetail key={current.item.id} c={current} /> : <div className="desk-empty">Pick a case</div>)}
        {narrow && <Sheet open={!!current} onClose={() => setSel('')} title={current?.item.title || 'Case'}>{current && <CaseDetail c={current} bare />}</Sheet>}
      </div>}
    <EarningsLedger rows={ledger.value ?? []} />
    {bySponsor.length > 1 && <div className="paid-by"><h3 aria-level={2}>Paid by</h3><ul>{bySponsor.map(([key, e]) => <li key={key}><span>{e.name}</span><small>{e.n} {e.n === 1 ? 'case' : 'cases'}</small><b className="num">{e.sum === null ? UNAVAILABLE : fmt(e.asset)(String(e.sum))}</b></li>)}</ul></div>}
  </section>;
}

/** What needs the expert now, before any totals. */
function UpNext({cases}: {cases: Case[]}) {
  const kindOf = (c: Case) => c.view.offers.find(o => o.id === c.item.offer_id)?.kind;
  const deliver = cases.find(c => kindOf(c) === 'review' && ['active', 'stopping'].includes(c.item.state));
  const live = cases.find(c => kindOf(c) === 'session' && c.item.state === 'active');
  const waiting = cases.filter(c => c.item.state === 'authorized');
  if (!deliver && !live && !waiting.length) return cases.length ? <p className="upnext quiet" role="status"><Icon name="check" size={18} />Nothing needs you right now. New requests appear here.</p> : null;
  const c = deliver ?? live;
  if (c) return <a className="upnext now" href={receiptPath(c.view, c.item.id)}><span className="grow"><b>{c.item.title}</b><small>{deliver ? 'Waiting for your review' : 'The customer is waiting in the room'} · paid by {c.view.community.name}</small></span><span className="btn primary small">{deliver ? 'Open and deliver' : 'Join the room'}</span></a>;
  return <p className="upnext quiet" role="status"><Icon name="clock" size={18} />{waiting.length === 1 ? '1 request is waiting for the customer to start.' : waiting.length + ' requests are waiting for customers to start.'} You will be told here when you are needed.</p>;
}

function CaseDetail({c, bare}: {c: Case; bare?: boolean}) {
  const {item, view} = c;
  const money = useAssetMoney(view.programme.settlementAssetId);
  const a = useFetch(() => api<any>('/commerce/agreements/' + item.id), [item.id], ['finished', 'failed'].includes(item.state) ? undefined : 3000);
  const g = a.value;
  const state = g?.state ?? item.state;
  const spent = BigInt(g?.spent_shannons ?? item.spent_shannons), cap = BigInt(g?.cap_shannons ?? item.spent_shannons);
  const unit = g?.units?.at(-1);
  const unpaid = state === 'finished' && spent === 0n;
  const needsDelivery = g?.kind === 'review' && unit?.state === 'held' && !unit?.delivery;
  const offer = view.offers.find(o => o.id === item.offer_id);
  const verified = g?.blocker?.verified_milestone, productDecides = g?.outcome_authority === 'product_verifier';
  return <div className={bare ? 'cd bare' : 'cd panel'}>
    {!bare && <div className="row between wrap"><h2>{item.title}</h2><span className={'status ' + (live(state) ? 'on' : 'wait')}>{unpaid ? 'Closed, not paid' : statusText(state, g?.kind ?? view.offers.find(o => o.id === item.offer_id)?.kind)}</span></div>}
    {a.loading && !g ? <Skeletons rows={2} h={80} /> : a.error && !g ? <ErrorPanel message="This case could not be opened." retry={() => void a.reload()} /> : <>
      {g?.blocker ? <BlockerCard issue={g.blocker.issue} ticket={g.blocker.ticket_reference} who="Their problem" /> : <p className="muted small">No written problem was sent with this request.</p>}
      <dl className="sum cd-terms">
        {g?.blocker?.milestone_definition && <div><dt>Their goal</dt><dd>{g.blocker.milestone_definition}</dd></div>}
        {offer && <div><dt>You are paid</dt><dd>{priceTerms(offer, money)} {releaseRule(offer)}</dd></div>}
        {g?.requirements?.length > 0 && <div><dt>Agreed deliverables</dt><dd>{g.requirements.join(' · ')}</dd></div>}
        {g?.blocker && <div><dt>Verification</dt><dd>{verified ? 'The sponsor’s product verified the goal' + (verified.request_to_verification_seconds != null ? ', ' + duration(verified.request_to_verification_seconds) + ' after the request' : '') + '.' : 'Not verified by the sponsor’s product yet.'}</dd></div>}
      </dl>
      <ol className="trail">
        <li className="done"><span />Requested {ago(item.created_at)}</li>
        <li className={state === 'authorized' ? 'now' : 'done'}><span />{g?.kind === 'review' ? 'Funds held' : 'Payment held'} · limit {money(String(cap))}</li>
        <li className={state === 'active' || state === 'stopping' ? 'now' : state === 'authorized' ? '' : 'done'}><span />{g?.kind === 'review' ? (unit?.delivery ? 'Delivered' : unpaid ? 'Not delivered in time' : 'Deliver the review') : state === 'active' ? 'Session running' : 'Session'}</li>
        <li className={state === 'finished' ? 'done' : ''}><span />{unpaid ? 'Closed without payment' : state === 'finished' ? 'Paid by ' + view.community.name : productDecides ? 'Paid after verification' : g?.kind === 'review' ? 'Paid on acceptance' : 'Paid on delivery'} · <b className="num">{money(String(spent))}</b></li>
      </ol>
      <div className="row wrap">
        <a className="btn primary" href={receiptPath(view, item.id)}><Icon name={state === 'authorized' || state === 'active' ? 'live' : 'receipt'} size={18} fill={false} />{state === 'active' ? 'Open room' : state === 'authorized' || needsDelivery ? (g?.kind === 'review' ? 'Open and deliver' : 'Open room') : 'Receipt and details'}</a>
        <span className="muted small">{kindInfo[(g?.kind ?? 'session') as 'session'].label} · {view.community.name}</span></div>
      {state === 'finished' && !unpaid && !productDecides && <p className="small muted">Payment shows delivered work, not a solved problem. That is reported separately.</p>}
    </>}
  </div>;
}

type Earning = {sponsor_id: string; sponsor_name: string; network: string; settlementAssetId: string; paid_agreements: number; settled_units: number; provider_principal_units: string; routing_fee_units: string; sponsor_debit_units: string};
/** What was actually settled to this provider, from the ledger: each sponsor and asset on its own line, with the provider's principal and the routing fee shown as separate figures. */
function EarningsLedger({rows}: {rows: Earning[]}) {
  const {fmt, get} = useAssets();
  if (!rows.length) return null;
  return <section className="panel" aria-label="Earnings paid to you" style={{padding: '12px 16px'}}>
    <h3 aria-level={2} style={{margin: '0 0 6px'}}>Earnings paid to you</h3>
    <div className="list">{rows.map(r => { const a = get(r.settlementAssetId), f = fmt(r.settlementAssetId);
      return <div className="item earn-item" key={r.sponsor_id + r.settlementAssetId + r.network}><span className="grow"><b>{r.sponsor_name}</b><small>{r.settled_units} {r.settled_units === 1 ? 'payment' : 'payments'} in {a?.symbol ?? 'an unknown currency'}{a?.testnet ? ' (test currency)' : ''}</small></span>
        <span className="earn-amt"><b className="num">{f(r.provider_principal_units)}</b><small className="muted"> you received</small><br /><small className="muted num">{f(r.routing_fee_units)} routing fee, paid by the sponsor</small></span></div>; })}</div></section>;
}
