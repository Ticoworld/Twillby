import React, {useState} from 'react';
import {Icon} from './art.js';
import {EVIDENCE_MAX, activationApi, heldOn, issueTitle, resolution, spentOn, type Blocker, type OutcomeEvent, useMyBlockers, type MyBlocker} from './activation.js';
import {BlockerCard} from './blocker.js';
import {Button, Sheet, kindInfo, money, receiptPath, statusText, useAction, useApp, useFetch} from './core.js';

const when = (iso?: string) => iso ? new Date(iso).toLocaleDateString(undefined, {month: 'short', day: 'numeric'}) : '';

/** Two separate facts: what the customer reported, and what the sponsor confirmed. Neither implies the other. */
/** Three separate facts, each with its own source: what the customer says, what the sponsor confirmed, and whether the activation goal was reached. */
export function Verdicts({b, compact, viewer = 'customer'}: {b: Pick<Blocker, 'outcomes' | 'verified_milestone'>; compact?: boolean; viewer?: 'customer' | 'sponsor'}) {
  const r = resolution(b);
  const me = viewer === 'customer';
  const rows: [string, string, string, string][] = [
    [me ? 'You' : 'Customer', r.customer === 'resolved' ? 'good' : r.customer === 'unresolved' ? 'warn' : 'wait', r.customer === 'resolved' ? (me ? 'You reported it resolved' : 'Says it is resolved') : r.customer === 'unresolved' ? (me ? 'You reported it is not resolved' : 'Says it is not resolved') : (me ? 'You have not reported yet' : 'Has not reported yet'), 'Customer'],
    ['Sponsor', r.sponsor === 'resolved' ? 'good' : r.sponsor === 'unresolved' ? 'warn' : 'wait', r.sponsor === 'resolved' ? (me ? 'Sponsor confirmed it is resolved' : 'You confirmed it is resolved') : r.sponsor === 'unresolved' ? (me ? 'Sponsor does not consider it resolved' : 'You do not consider it resolved') : (me ? 'Waiting for the sponsor to review' : 'Waiting for you to review'), 'Sponsor'],
    b.verified_milestone ? ['Product', 'good', 'Verified by the product: the task works', 'Verified']
      : ['Activation', r.milestone === 'achieved' ? 'good' : r.milestone === 'not_achieved' ? 'warn' : 'wait', r.milestone === 'achieved' ? 'Sponsor marked the goal reached' : r.milestone === 'not_achieved' ? 'Sponsor marked the goal not reached' : 'Goal not verified yet', 'Goal'],
  ];
  return <ul className={'verdicts' + (compact ? ' compact' : '')}>
    {rows.map(([, tone, text, source]) => <li key={source} className={tone}><span className="vd" aria-hidden="true">{tone === 'good' ? <Icon name="check" size={14} /> : tone === 'warn' ? <Icon name="alert" size={14} /> : null}</span><span className="grow">{text}</span><small className="src">{source}</small></li>)}
  </ul>;
}

const KIND: Record<string, string> = {customer_report: 'You', resolution: 'Sponsor', milestone: 'Activation'};
const STATUS: Record<string, string> = {resolved: 'resolved', unresolved: 'not resolved', achieved: 'goal reached', not_achieved: 'goal not reached'};
export function History({events}: {events: OutcomeEvent[]}) {
  if (!events.length) return null;
  return <ol className="trail">{[...events].reverse().map(e => <li key={e.id}><span aria-hidden="true" /><b>{KIND[e.kind]}: {STATUS[e.status] ?? e.status}</b><small>{e.created_at ? when(e.created_at) + ' · ' : ''}{e.evidence}</small></li>)}</ol>;
}

/** Customer report. Evidence is required by the server, so the form asks for one honest line. */
export function ReportForm({blocker, onDone}: {blocker: Blocker; onDone: () => void}) {
  const {run, refresh, toast} = useApp();
  const [busy, act] = useAction(run);
  const [status, setStatus] = useState<'resolved' | 'unresolved'>('resolved');
  const [evidence, setEvidence] = useState('');
  const ok = evidence.trim().length >= 5;
  return <form className="form" onSubmit={e => { e.preventDefault(); if (!ok) return; void act(async () => { await activationApi.record(blocker.id, 'customer_report', status, evidence.trim()); await refresh(); toast('Thanks. Your answer is saved.'); onDone(); }); }}>
    <div className="choose2" role="group" aria-label="Did this get you unstuck?">
      <button type="button" aria-pressed={status === 'resolved'} onClick={() => setStatus('resolved')}><Icon name="check" size={18} fill={false} />Yes, it is resolved</button>
      <button type="button" aria-pressed={status === 'unresolved'} onClick={() => setStatus('unresolved')}>Not yet</button></div>
    <label className="field">{status === 'resolved' ? 'What now works?' : 'What is still going wrong?'}
      <textarea rows={3} value={evidence} onChange={e => setEvidence(e.target.value)} maxLength={EVIDENCE_MAX} placeholder={status === 'resolved' ? 'e.g. The first request now returns 200' : 'e.g. The login still loops back'} />
      <small>Your sponsor sees this next to their own confirmation.</small></label>
    <Button tone="primary" block busy={busy} disabled={!ok}>{busy ? 'Saving…' : 'Save my answer'}</Button>
  </form>;
}

/** One problem with its help history and the two verdicts. */
export function ProblemSheet({item, onClose, answer}: {item: MyBlocker | null; onClose: () => void; answer?: boolean}) {
  const {data} = useApp();
  const b = item?.blocker;
  const view = item && data?.programmes.find(v => v.programme.id === item.programmeId);
  const [writing, setWriting] = useState(!!answer);
  const r = b && resolution(b);
  return <Sheet open={!!b} onClose={() => { setWriting(false); onClose(); }} title="Your problem">
    {b && view && r && <>
      <BlockerCard issue={b.issue} ticket={b.ticket_reference} who={view.community.name} />
      <section><h3 className="sh-h">Help so far</h3>
        {b.assistance.length === 0 ? <p className="muted small">No expert yet. <a className="link" href="/app/explore">Find help</a></p> :
          <div className="panel list" style={{padding: '4px 16px'}}>{b.assistance.map(a => <a className="item" key={a.id} href={receiptPath(view, a.id)}>
            <span className="dot"><Icon name={kindInfo[a.kind].icon} size={20} /></span>
            <span className="grow"><b>{a.title}</b><small>{statusText(a.state)}{a.has_delivery ? ' · delivered' : ''}</small></span>
            <span className="num">{money(a.spent_shannons)}</span></a>)}</div>}
        {b.assistance.length > 0 && <p className="small muted" style={{marginTop: 8}}>Paid by your sponsor: <b className="num">{money(String(spentOn(b)))}</b>{heldOn(b) > 0n && <> · <b className="num">{money(String(heldOn(b)))}</b> held</>}</p>}</section>
      <section><h3 className="sh-h">Is it resolved?</h3><Verdicts b={b} />
        {b.assistance.length > 0 && !writing && <Button tone={r.customer ? 'line' : 'primary'} small onClick={() => setWriting(true)}>{r.customer ? 'Change my answer' : 'Tell your sponsor'}</Button>}
        {writing && <ReportForm blocker={b} onDone={() => { setWriting(false); onClose(); }} />}</section>
      {b.outcomes.length > 0 && <section><h3 className="sh-h">History</h3><History events={b.outcomes} /></section>}
    </>}
  </Sheet>;
}

/** "Your problems" on Home: the customer's own cases with real status read back from the API. */
export function MyProblems() {
  const {items, loading, error, enabled} = useMyBlockers();
  const [open, setOpen] = useState<MyBlocker | null>(null);
  const live = open ? items.find(x => x.blocker.id === open.blocker.id) ?? open : null;
  if (!enabled) return null;
  if (loading && !items.length) return <section className="section" style={{marginTop: 0}}><header><h2>Your problems</h2></header><div className="skel" style={{height: 84}} /></section>;
  if (error && !items.length) return null;
  if (!items.length) return null;
  return <section className="section" style={{marginTop: 0}}><header><h2>Your problems</h2></header>
    <div className="panel list" style={{padding: '4px 16px'}}>{items.slice(0, 4).map(it => { const r = resolution(it.blocker); const spent = spentOn(it.blocker);
      return <button key={it.blocker.id} type="button" className="item rowbtn" onClick={() => setOpen(it)}>
        <span className={'dot ' + (r.sponsor === 'resolved' ? 'mint' : '')}><Icon name={r.sponsor === 'resolved' ? 'check' : 'bolt'} size={20} /></span>
        <span className="grow"><b>{issueTitle(it.blocker.issue)}</b><small>{r.sponsor === 'resolved' ? 'Sponsor confirmed it is resolved' : r.customer === 'resolved' ? 'You reported it resolved · awaiting sponsor' : it.blocker.assistance.length ? it.blocker.assistance.length + (it.blocker.assistance.length === 1 ? ' help' : ' helps') + (spent > 0n ? ' · ' + money(String(spent)) : '') : 'No expert yet'}</small></span>
        <Icon name="chevron" size={18} fill={false} /></button>; })}</div>
    <ProblemSheet item={live} onClose={() => setOpen(null)} />
  </section>;
}

/** Home nudge: finished sponsored help that the customer has not yet answered for. */
export function ResolveNudge() {
  const {items} = useMyBlockers();
  const [open, setOpen] = useState<MyBlocker | null>(null);
  const ask = items.find(({blocker}) => blocker.assistance.some(a => a.state === 'finished') && resolution(blocker).customer === null);
  if (!ask) return null;
  return <div className="nudge"><span className="grow"><b>Did the expert get you unstuck?</b><small>{issueTitle(ask.blocker.issue)}</small></span>
    <Button tone="mint" small onClick={() => setOpen(ask)}>Answer</Button>
    <ProblemSheet item={open} answer onClose={() => setOpen(null)} /></div>;
}


/** On a finished agreement: the customer's own answer, shown beside whatever the sponsor has confirmed. */
export function AgreementOutcome({blockerId, programmeId}: {blockerId: string; programmeId: string}) {
  const {value, error, loading, reload} = useFetch(() => activationApi.blockers(programmeId), [programmeId, blockerId], 15000);
  const [writing, setWriting] = useState(false);
  const b = value?.find(x => x.id === blockerId);
  if (loading && !value) return <div className="panel outcome"><div className="skel" style={{height: 90}} /></div>;
  if (!b) return error ? <div className="panel outcome"><p className="muted">Could not load your answer.</p><button className="link" onClick={() => void reload()}>Try again</button></div> : null;
  const r = resolution(b);
  return <div className="panel outcome"><h2>Did this get you unstuck?</h2>
    <Verdicts b={b} />
    {(writing || r.customer === null) ? <ReportForm blocker={b} onDone={() => { setWriting(false); void reload(); }} /> : <Button tone="line" small onClick={() => setWriting(true)}>Change my answer</Button>}
    {b.outcomes.length > 0 && <History events={b.outcomes} />}
  </div>;
}
