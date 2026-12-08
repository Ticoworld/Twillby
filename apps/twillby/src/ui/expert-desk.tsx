import React, {useEffect, useMemo, useState} from 'react';
import {api} from '../api.js';
import type {Activity, ProgrammeView} from '../consumer-data.js';
import {Icon, Spot} from './art.js';
import {BlockerCard} from './blocker.js';
import {Amount, Button, ErrorPanel, Sheet, Skeletons, kindInfo, money, receiptPath, statusText, useFetch} from './core.js';

type Case = {view: ProgrammeView; item: Activity & {outcome?: string | null; blocker_title?: string}};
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
  const tracked = cases.some(c => 'outcome' in c.item);
  const resolved = cases.filter(c => c.item.outcome === 'resolved').length;
  const open = cases.filter(c => live(c.item.state)).length;

  return <section className="desk-wrap" aria-label="Cases">
    <div className="earn-line"><div><Amount value={String(settled)} className="" /><small>settled to you</small></div>
      <div><b className="num">{open}</b><small>{open === 1 ? 'case open' : 'cases open'}</small></div>
      <div>{tracked ? <b className="num">{resolved}</b> : <b className="na">Not tracked</b>}<small>confirmed resolved</small></div></div>
    {cases.length === 0 ? <div className="desk-empty"><Spot name="activity" /><b>No cases yet</b><small>When a recipient picks you, their problem shows up here.</small></div> :
      <div className="desk">
        <nav className="desk-list" aria-label="Cases list">{groups.map(([name, list]) => list.length > 0 && <div key={name}><h3>{name} <span>{list.length}</span></h3>
          {list.map(c => <button key={c.item.id} className={'case' + (current?.item.id === c.item.id ? ' on' : '')} onClick={() => setSel(c.item.id)} aria-current={current?.item.id === c.item.id}>
            <span className={'sd ' + c.item.state} aria-hidden="true" /><span className="grow"><b>{c.item.blocker_title || c.item.title}</b><small>{statusText(c.item.state)} · {ago(c.item.created_at)}</small></span>
            {c.item.outcome === 'resolved' && <Icon name="check" size={16} />}</button>)}</div>)}</nav>
        {!narrow && (current ? <CaseDetail key={current.item.id} c={current} /> : <div className="desk-empty">Pick a case</div>)}
        {narrow && <Sheet open={!!current} onClose={() => setSel('')} title={current?.item.blocker_title || current?.item.title || 'Case'}>{current && <CaseDetail c={current} bare />}</Sheet>}
      </div>}
  </section>;
}

function CaseDetail({c, bare}: {c: Case; bare?: boolean}) {
  const {item, view} = c;
  const a = useFetch(() => api<any>('/commerce/agreements/' + item.id), [item.id], ['finished', 'failed'].includes(item.state) ? undefined : 3000);
  const g = a.value;
  const state = g?.state ?? item.state;
  const spent = BigInt(g?.spent_shannons ?? item.spent_shannons), cap = BigInt(g?.cap_shannons ?? item.spent_shannons);
  const outcome = g && 'outcome' in g ? g.outcome : item.outcome;
  const unit = g?.units?.at(-1);
  return <div className={bare ? 'cd bare' : 'cd panel'}>
    {!bare && <div className="row between wrap"><h2>{item.blocker_title || item.title}</h2><span className={'status ' + (live(state) ? 'on' : 'wait')}>{statusText(state)}</span></div>}
    {a.loading && !g ? <Skeletons rows={2} h={80} /> : a.error && !g ? <ErrorPanel message="This case could not be opened." retry={() => void a.reload()} /> : <>
      {g?.blocker ? <BlockerCard b={g.blocker} who="Their blocker" /> : <p className="muted small">No written brief was sent with this request.</p>}
      <ol className="trail">
        <li className="done"><span />Requested {ago(item.created_at)}</li>
        <li className={state === 'authorized' ? 'now' : 'done'}><span />{g?.kind === 'review' ? 'Funds held' : 'Funds reserved'} · limit {money(String(cap))}</li>
        <li className={state === 'active' || state === 'stopping' ? 'now' : state === 'authorized' ? '' : 'done'}><span />{g?.kind === 'review' ? (unit?.delivery ? 'Delivered' : 'Deliver the review') : state === 'active' ? 'Session running' : 'Session'}</li>
        <li className={state === 'finished' ? 'done' : ''}><span />Paid · <b className="num">{money(String(spent))}</b></li>
        <li className={outcome === 'resolved' ? 'done' : outcome === 'unresolved' ? 'bad' : ''}><span />{outcome === 'resolved' ? 'Confirmed resolved' : outcome === 'unresolved' ? 'Not resolved yet' : state === 'finished' ? 'Waiting for their confirmation' : 'Outcome'}</li>
      </ol>
      <div className="row wrap">
        <a className="btn primary" href={receiptPath(view, item.id)}><Icon name={state === 'authorized' || state === 'active' ? 'live' : 'receipt'} size={18} fill={false} />{state === 'active' ? 'Open room' : state === 'authorized' ? (g?.kind === 'review' ? 'Open and deliver' : 'Open room') : 'Receipt and details'}</a>
        <span className="muted small">{kindInfo[(g?.kind ?? 'session') as 'session'].label} · {view.community.name}</span></div>
      {state === 'finished' && <p className="small muted">Payment shows delivered time, not a resolved problem. Resolution is confirmed by the recipient.</p>}
    </>}
  </div>;
}
