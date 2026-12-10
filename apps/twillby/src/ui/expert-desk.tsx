import React, {useEffect, useMemo, useState} from 'react';
import {api} from '../api.js';
import type {Activity, ProgrammeView} from '../consumer-data.js';
import {Icon, Spot} from './art.js';
import {BlockerCard} from './blocker.js';
import {duration} from './activation.js';
import {Amount, Button, ErrorPanel, Sheet, Skeletons, kindInfo, money, receiptPath, statusText, useFetch} from './core.js';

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
  const settled = cases.filter(c => c.item.state === 'finished').reduce((n, c) => n + BigInt(c.item.spent_shannons), 0n);
  const done = cases.filter(c => c.item.state === 'finished').length;
  const open = cases.filter(c => live(c.item.state)).length;
  const bySponsor = useMemo(() => { const m = new Map<string, {n: number; sum: bigint}>(); for (const c of cases) if (c.item.state === 'finished') { const k = c.view.community.name, e = m.get(k) ?? {n: 0, sum: 0n}; m.set(k, {n: e.n + 1, sum: e.sum + BigInt(c.item.spent_shannons)}); } return [...m.entries()].sort((a, b) => (b[1].sum > a[1].sum ? 1 : -1)); }, [cases]);

  return <section className="desk-wrap" aria-label="Cases">
    <UpNext cases={cases} />
    <div className="earn-line"><div><Amount value={String(settled)} className="" /><small>settled to you</small></div>
      <div><b className="num">{open}</b><small>{open === 1 ? 'case open' : 'cases open'}</small></div>
      <div><b className="num">{done}</b><small>{done === 1 ? 'case finished' : 'cases finished'}</small></div></div>
    {bySponsor.length > 1 && <div className="paid-by"><h3 aria-level={2}>Paid by</h3><ul>{bySponsor.map(([name, e]) => <li key={name}><span>{name}</span><small>{e.n} {e.n === 1 ? 'case' : 'cases'}</small><b className="num">{money(String(e.sum))}</b></li>)}</ul></div>}
    {cases.length === 0 ? <div className="desk-empty"><Spot name="activity" /><b>No cases yet</b><small>When a customer picks you, their problem shows up here.</small></div> :
      <div className="desk">
        <nav className="desk-list" aria-label="Cases list">{groups.map(([name, list]) => list.length > 0 && <div key={name}><h3 aria-level={2}>{name} <span>{list.length}</span></h3>
          {list.map(c => <button key={c.item.id} className={'case' + (current?.item.id === c.item.id ? ' on' : '')} onClick={() => setSel(c.item.id)} aria-current={current?.item.id === c.item.id}>
            <span className={'sd ' + c.item.state} aria-hidden="true" /><span className="grow"><b>{c.item.title}</b><small>{(() => { const k = c.view.offers.find(o => o.id === c.item.offer_id)?.kind; return k ? kindInfo[k].label + ' · ' : ''; })()}{statusText(c.item.state, c.view.offers.find(o => o.id === c.item.offer_id)?.kind)} · {c.view.community.name} · {ago(c.item.created_at)}</small></span>
          </button>)}</div>)}</nav>
        {!narrow && (current ? <CaseDetail key={current.item.id} c={current} /> : <div className="desk-empty">Pick a case</div>)}
        {narrow && <Sheet open={!!current} onClose={() => setSel('')} title={current?.item.title || 'Case'}>{current && <CaseDetail c={current} bare />}</Sheet>}
      </div>}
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
  if (c) return <a className="upnext now" href={receiptPath(c.view, c.item.id)}><span className="grow"><small>{deliver ? 'Waiting for your review' : 'Customer is in the room'}</small><b>{c.item.title}</b><small>Paid by {c.view.community.name}</small></span><span className="btn primary small">{deliver ? 'Open and deliver' : 'Join the room'}</span></a>;
  return <p className="upnext quiet" role="status"><Icon name="clock" size={18} />{waiting.length === 1 ? '1 request is waiting for the customer to start.' : waiting.length + ' requests are waiting for customers to start.'} You will be told here when you are needed.</p>;
}

function CaseDetail({c, bare}: {c: Case; bare?: boolean}) {
  const {item, view} = c;
  const a = useFetch(() => api<any>('/commerce/agreements/' + item.id), [item.id], ['finished', 'failed'].includes(item.state) ? undefined : 3000);
  const g = a.value;
  const state = g?.state ?? item.state;
  const spent = BigInt(g?.spent_shannons ?? item.spent_shannons), cap = BigInt(g?.cap_shannons ?? item.spent_shannons);
  const unit = g?.units?.at(-1);
  const unpaid = state === 'finished' && spent === 0n;
  const needsDelivery = g?.kind === 'review' && unit?.state === 'held' && !unit?.delivery;
  return <div className={bare ? 'cd bare' : 'cd panel'}>
    {!bare && <div className="row between wrap"><h2>{item.title}</h2><span className={'status ' + (live(state) ? 'on' : 'wait')}>{unpaid ? 'Closed, not paid' : statusText(state, g?.kind ?? view.offers.find(o => o.id === item.offer_id)?.kind)}</span></div>}
    {a.loading && !g ? <Skeletons rows={2} h={80} /> : a.error && !g ? <ErrorPanel message="This case could not be opened." retry={() => void a.reload()} /> : <>
      {g?.blocker ? <BlockerCard issue={g.blocker.issue} ticket={g.blocker.ticket_reference} who="Their problem" /> : <p className="muted small">No written problem was sent with this request.</p>}
      <ol className="trail">
        <li className="done"><span />Requested {ago(item.created_at)}</li>
        <li className={state === 'authorized' ? 'now' : 'done'}><span />{g?.kind === 'review' ? 'Funds held' : 'Funds reserved'} · limit {money(String(cap))}</li>
        <li className={state === 'active' || state === 'stopping' ? 'now' : state === 'authorized' ? '' : 'done'}><span />{g?.kind === 'review' ? (unit?.delivery ? 'Delivered' : unpaid ? 'Not delivered in time' : 'Deliver the review') : state === 'active' ? 'Session running' : 'Session'}</li>
        <li className={state === 'finished' ? 'done' : ''}><span />{unpaid ? 'Closed without payment' : state === 'finished' ? 'Paid by ' + view.community.name : 'Paid on delivery'} · <b className="num">{money(String(spent))}</b></li>
        {g?.blocker?.verified_milestone && <li className="done"><span />Customer activated, verified by the sponsor&apos;s product{typeof g.blocker.verified_milestone.time_to_milestone_seconds === 'number' ? ' · ' + duration(g.blocker.verified_milestone.time_to_milestone_seconds) : ''}</li>}
      </ol>
      <div className="row wrap">
        <a className="btn primary" href={receiptPath(view, item.id)}><Icon name={state === 'authorized' || state === 'active' ? 'live' : 'receipt'} size={18} fill={false} />{state === 'active' ? 'Open room' : state === 'authorized' || needsDelivery ? (g?.kind === 'review' ? 'Open and deliver' : 'Open room') : 'Receipt and details'}</a>
        <span className="muted small">{kindInfo[(g?.kind ?? 'session') as 'session'].label} · {view.community.name}</span></div>
      {state === 'finished' && <p className="small muted">Payment shows delivered work, not a resolved problem. The customer and the sponsor report resolution separately; you are paid either way.{g?.blocker?.verified_milestone ? ' This case was also verified by the sponsor’s product.' : ''}</p>}
    </>}
  </div>;
}
