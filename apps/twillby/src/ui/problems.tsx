import React, {useState} from 'react';
import {Icon} from './art.js';
import {EVIDENCE_MAX, activationApi, heldOn, issueTitle, resolution, spentOn, type Blocker, type OutcomeEvent, useMyBlockers, type MyBlocker} from './activation.js';
import {BlockerCard, HelpSheet, isOpen, saveDraft} from './blocker.js';
import {useAssetMoney, useAssets} from './assets.js';
import {Button, Sheet, kindInfo, receiptPath, statusText, useAction, useApp, useFetch} from './core.js';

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
    {rows.filter(([, , , source]) => !b.verified_milestone || source !== 'Sponsor' || r.sponsor).map(([, tone, text, source]) => <li key={source} className={tone}><span className="vd" aria-hidden="true">{tone === 'good' ? <Icon name="check" size={14} /> : tone === 'warn' ? <Icon name="alert" size={14} /> : null}</span><span className="grow">{text}</span><small className="src">{source}</small></li>)}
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
  const money = useAssetMoney(view?.programme.settlementAssetId);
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
  const {data} = useApp(), {fmt} = useAssets();
  const [open, setOpen] = useState<MyBlocker | null>(null);
  const live = open ? items.find(x => x.blocker.id === open.blocker.id) ?? open : null;
  if (!enabled) return null;
  if (loading && !items.length) return <section className="section" style={{marginTop: 0}}><header><h2>Your problems</h2></header><div className="skel" style={{height: 84}} /></section>;
  if (error && !items.length) return null;
  const hero = heroOf(items), others = items.filter(x => x !== hero);
  if (!others.length) return null;
  return <section className="section" style={{marginTop: 0}}><header><h2>Earlier tasks</h2></header>
    <div className="panel list" style={{padding: '4px 16px'}}>{others.slice(0, 4).map(it => { const r = resolution(it.blocker); const spent = spentOn(it.blocker);
      return <button key={it.blocker.id} type="button" className="item rowbtn" onClick={() => setOpen(it)}>
        <span className={'dot ' + (r.sponsor === 'resolved' ? 'mint' : '')}><Icon name={r.sponsor === 'resolved' ? 'check' : 'bolt'} size={20} /></span>
        <span className="grow"><b>{issueTitle(it.blocker.issue)}</b><small>{r.sponsor === 'resolved' ? 'Sponsor confirmed it is resolved' : r.customer === 'resolved' ? 'You reported it resolved · awaiting sponsor' : it.blocker.assistance.length ? it.blocker.assistance.length + (it.blocker.assistance.length === 1 ? ' help' : ' helps') + (spent > 0n ? ' · ' + fmt(data?.programmes.find(v => v.programme.id === it.programmeId)?.programme.settlementAssetId)(String(spent)) : '') : 'No expert yet'}</small></span>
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


const heroOf = (items: MyBlocker[]) => items.find(x => isOpen(x.blocker)) ?? items[0];
const ENDED = ['failed', 'cancelled', 'expired', 'declined'];
type Phase = 'describe' | 'help' | 'working' | 'check' | 'done';
/** Where the customer is on their own task, from the records the server already keeps. */
export function taskPhase(b: Blocker): {phase: Phase; active?: Blocker['assistance'][number]; delivered?: Blocker['assistance'][number]} {
  const r = resolution(b);
  const active = b.assistance.find(a => ['authorized', 'active', 'stopping'].includes(a.state));
  const delivered = b.assistance.find(a => a.state === 'finished');
  if (r.customer === 'resolved' || r.sponsor === 'resolved') return {phase: 'done', delivered};
  if (active) return {phase: 'working', active};
  if (delivered) return {phase: 'check', delivered};
  return {phase: 'help'};
}
const STEPS: [Phase, string][] = [['describe', 'Described'], ['help', 'Get help'], ['check', 'Check the result'], ['done', 'Resolved']];

/** The customer's current objective: what they are doing, who covers it, where they are, and the one next thing to do. */
export function TaskHero() {
  const {items, enabled, loading} = useMyBlockers();
  const {data, go} = useApp();
  const {fmt} = useAssets();
  const [help, setHelp] = useState(false), [answer, setAnswer] = useState<MyBlocker | null>(null);
  if (!enabled || !data) return null;
  const mine = heroOf(items);
  if (!mine) {
    if (loading) return null;
    const sponsor = data.programmes.find(v => Object.keys(data.activation).includes(v.programme.id) && data.activation[v.programme.id].allowances.length > 0)?.community.name;
    return <section className="task" aria-label="Start a task"><span className="eyebrow">{sponsor ? 'Covered by ' + sponsor : 'Get started'}</span>
      <h2 className="task-title">What do you need to get done?</h2>
      <p className="task-goal">Describe it in a sentence or two. Then pick the help that fits. You pay nothing{sponsor ? '; ' + sponsor + ' covers it' : ''}.</p>
      <div className="task-next"><p>Takes under a minute. You can stop at any step.</p><Button tone="primary" onClick={() => { saveDraft(null); setHelp(true); }}>Describe your task</Button></div>
      {help && <HelpSheet open onClose={() => setHelp(false)} />}</section>;
  }
  const {blocker: b, programmeId} = mine;
  const view = data.programmes.find(v => v.programme.id === programmeId);
  if (!view) return null;
  const t = taskPhase(b);
  const cur = t.phase === 'working' ? 'help' : t.phase;
  const at = STEPS.findIndex(([k]) => k === cur);
  const spent = spentOn(b), failed = b.assistance.filter(a => ENDED.includes(a.state)).length;
  const next = t.phase === 'working' && t.active!.has_delivery ? {label: 'Read and decide', go: () => go(receiptPath(view, t.active!.id)), line: 'Your ' + t.active!.title.toLowerCase() + ' is ready. Read it, then accept it to pay the expert or cancel.'}
    : t.phase === 'working' ? {label: t.active!.kind === 'session' ? 'Rejoin your session' : 'See progress', go: () => go(receiptPath(view, t.active!.id)), line: t.active!.title + (t.active!.state === 'authorized' ? ' is ready to start.' : ' is in progress.')}
    : t.phase === 'check' ? {label: 'Did this solve it?', go: () => setAnswer(mine), line: (t.delivered!.has_delivery ? 'Your result is ready.' : 'Help finished.') + ' Tell your sponsor whether it worked.'}
    : t.phase === 'done' ? null
    : {label: failed ? 'Try other help' : 'Get help with this', go: () => { saveDraft({issue: b.issue, ticket: b.ticket_reference ?? '', blockerId: b.id, programmeId}); setHelp(true); }, line: failed ? 'The last attempt did not complete. You were not charged for it.' : 'Pick the help that fits. You can stop at any step.'};
  const doneAssists = b.assistance.filter(a => (!ENDED.includes(a.state) || spentOn({assistance: [a]}) > 0n) && !(t.phase === 'done' && a.state === 'authorized'));
  return <section className="task" aria-label="Your task">
    <div className="task-top"><span className="eyebrow">Your task · supported by {view.community.name}</span>{t.phase === 'done' && <span className="tag mint">Resolved</span>}</div>
    <h2 className="task-title">{issueTitle(b.issue)}</h2>
    {b.milestone_definition && <p className="task-goal"><b>Goal</b> {b.milestone_definition}</p>}
    <ol className="taskprog" aria-label="Progress">{STEPS.map(([k, label], i) => <li key={k} className={i < at || t.phase === 'done' ? 'done' : i === at ? 'now' : ''} aria-current={i === at && t.phase !== 'done' ? 'step' : undefined}><span className="n">{i < at || t.phase === 'done' ? <Icon name="check" size={12} /> : i + 1}</span>{label}</li>)}</ol>
    {next && <div className="task-next"><p>{next.line}</p><Button tone="primary" onClick={next.go}>{next.label}</Button></div>}
    {t.phase === 'done' && <p className="task-line">Nice work. {resolution(b).sponsor === 'resolved' ? view.community.name + ' confirmed it is resolved.' : 'You reported it resolved · awaiting sponsor confirmation.'} <button className="link" onClick={() => setAnswer(mine)}>See the outcome</button></p>}
    {doneAssists.length > 0 && <div className="task-help"><span className="eyebrow">Help on this task</span>{doneAssists.map(a => <a key={a.id} href={receiptPath(view, a.id)}><Icon name={kindInfo[a.kind].icon} size={16} /><span className="grow">{a.title}</span><small>{statusText(a.state, a.kind)}{a.has_delivery ? ' · delivered' : ''}</small></a>)}{spent > 0n && <small className="muted">{view.community.name} has paid {fmt(view.programme.settlementAssetId)(String(spent))} so far. You pay nothing.</small>}</div>}
    {help && <HelpSheet open onClose={() => setHelp(false)} initial="expert" />}
    <ProblemSheet item={answer} answer onClose={() => setAnswer(null)} />
  </section>;
}
