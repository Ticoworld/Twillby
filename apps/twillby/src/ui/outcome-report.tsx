import React, {useMemo, useState} from 'react';
import type {ProgrammeView} from '../consumer-data.js';
import {Icon} from './art.js';
import {usePlan} from './campaign.js';
import {Empty, money} from './core.js';
import {feature} from './features.js';

type Row = {id: string; title: string; blocker?: string; expert: string; who: string; spent: bigint; state: string; outcome: 'resolved' | 'unresolved' | null; created: string};
const label = (r: Row) => r.outcome === 'resolved' ? 'Resolved' : r.outcome === 'unresolved' ? 'Not resolved' : r.state === 'finished' ? 'Awaiting confirmation' : r.state === 'failed' ? 'Not completed' : 'In progress';

/** What the sponsor paid for, and whether it cleared a blocker. Spend is settled payments; outcomes are confirmed by recipients. */
export function OutcomeReport({view}: {view: ProgrammeView}) {
  const plan = usePlan(view.programme.id);
  const [filter, setFilter] = useState<'all' | 'resolved' | 'unresolved' | 'open'>('all');
  const tracked = feature('outcomes') || view.activity.some(a => 'outcome' in (a as object));
  const rows: Row[] = useMemo(() => {
    const people = new Map<string, string>();
    return view.activity.filter(a => !/test|qualif/i.test(a.title)).map(a => {
      if (!people.has(a.member_id)) people.set(a.member_id, 'Recipient ' + String.fromCharCode(65 + people.size));
      const x = a as typeof a & {outcome?: string | null; blocker_title?: string};
      return {id: a.id, title: a.title, blocker: x.blocker_title, expert: view.offers.find(o => o.id === a.offer_id)?.host ?? 'Expert', who: people.get(a.member_id)!, spent: BigInt(a.spent_shannons), state: a.state, outcome: x.outcome === 'resolved' || x.outcome === 'unresolved' ? x.outcome : null, created: a.created_at};
    });
  }, [view]);
  const done = rows.filter(r => r.state === 'finished');
  const resolved = done.filter(r => r.outcome === 'resolved'), unresolved = done.filter(r => r.outcome === 'unresolved'), waiting = done.filter(r => !r.outcome);
  const sum = (l: Row[]) => l.reduce((n, r) => n + r.spent, 0n);
  const paid = sum(done);
  const people = new Set(view.activity.map(a => a.member_id)).size;
  const shown = rows.filter(r => filter === 'all' || (filter === 'resolved' ? r.outcome === 'resolved' : filter === 'unresolved' ? r.outcome === 'unresolved' : r.state !== 'finished' || !r.outcome));
  const bar = (n: number) => ({width: (done.length ? Math.max(n ? 6 : 0, Math.round(n / done.length * 100)) : 0) + '%'});

  if (rows.length === 0) return <Empty spot="activity" title="No help requested yet"><p>Cases appear here as soon as invited users ask an expert for help.</p></Empty>;
  return <div className="report">
    <div className="rp-head">
      <div className="rp-hero"><span className="eyebrow">Cost per resolved blocker</span>
        {tracked && resolved.length > 0 ? <span className="num rp-big">{money(String(paid / BigInt(resolved.length)))}</span> : <span className="rp-big na">Not yet available</span>}
        <small>{money(String(paid))} paid to experts · {resolved.length} confirmed resolved</small></div>
      <div className="rp-bars" role="img" aria-label={`${resolved.length} resolved, ${unresolved.length} not resolved, ${waiting.length} awaiting confirmation`}>
        <div><span>Resolved</span><i className="g" style={bar(resolved.length)} /><b>{resolved.length}</b></div>
        <div><span>Not resolved</span><i className="r" style={bar(unresolved.length)} /><b>{unresolved.length}</b></div>
        <div><span>Awaiting confirmation</span><i className="s" style={bar(waiting.length)} /><b>{waiting.length}</b></div>
      </div></div>
    {plan && <div className="rp-plan"><span className="eyebrow">Goal</span><b>{plan.objective}</b>{plan.milestone && <span className="muted"> · milestone: {plan.milestone}</span>}
      <span className="muted"> · {people} of {plan.people} people have asked for help</span>{!plan.syncedToServer && <small className="faint"> · saved on this device</small>}</div>}
    {!tracked && <p className="notice"><Icon name="clock" size={18} />Outcomes are not being recorded yet. Spend is accurate; resolution will appear here once recipients can confirm.</p>}
    <div className="rp-split"><span className="small muted">Paid on resolved <b className="num">{money(String(sum(resolved)))}</b> · not resolved <b className="num">{money(String(sum(unresolved)))}</b> · unconfirmed <b className="num">{money(String(sum(waiting)))}</b></span></div>
    <div className="chips" role="group" aria-label="Filter cases">{([['all', 'All'], ['resolved', 'Resolved'], ['unresolved', 'Not resolved'], ['open', 'Open']] as const).map(([k, l]) => <button key={k} className={'chip' + (filter === k ? ' on' : '')} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}</div>
    <div className="panel list" style={{padding: '4px 16px'}}>{shown.length === 0 ? <p className="muted" style={{padding: 16}}>Nothing in this view.</p> : shown.map(r => <div className="item" key={r.id}>
      <span className={'sd ' + (r.outcome === 'resolved' ? 'active' : r.state === 'finished' ? 'finished' : 'authorized')} aria-hidden="true" />
      <span className="grow"><b>{r.blocker || r.title}</b><small>{r.who} · {r.expert} · {label(r)}</small></span><span className="num">{money(String(r.spent))}</span></div>)}</div>
  </div>;
}
