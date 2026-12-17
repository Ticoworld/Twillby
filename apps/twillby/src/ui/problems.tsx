import React, {useState} from 'react';
import {Icon} from './art.js';
import {CustomerFeedback} from './customer-feedback.js';
import {activationApi, heldOn, issueTitle, resolution, spentOn, type Blocker, type OutcomeEvent, useMyBlockers, type MyBlocker} from './activation.js';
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

/** Customer report, shared with the sponsored-link flow. */
export function ReportForm({blocker, onDone}: {blocker: Blocker; onDone: () => void}) {
  const {run, refresh, toast} = useApp();
  const [busy, act] = useAction(run);
  return <CustomerFeedback busy={busy} onAnswer={(status, evidence) => void act(async () => {
    await activationApi.record(blocker.id, 'customer_report', status, evidence);
    await refresh();
    toast('Thanks. Your answer is saved.');
    onDone();
  })} />;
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
    {r.customer && !writing && <p>{r.customer === 'resolved' ? 'You answered yes.' : 'You answered not yet.'}</p>}
    {(writing || r.customer === null) ? <ReportForm blocker={b} onDone={() => { setWriting(false); void reload(); }} /> : <Button tone="line" small onClick={() => setWriting(true)}>Change my answer</Button>}
  </div>;
}


const heroOf = (items: MyBlocker[]) => items.find(x => isOpen(x.blocker)) ?? items[0];
const ENDED = ['failed', 'cancelled', 'expired', 'declined'];
type Phase = 'describe' | 'help' | 'working' | 'check' | 'done';
/** Where the customer is on their own task, from the records the server already keeps. */
/** Help that ended before anything was delivered or paid, such as a request that timed out. It never moves the task forward. */
export const emptyAttempt = (a: Blocker['assistance'][number]) => a.state === 'failed' || (a.state === 'finished' && !a.has_delivery && BigInt(a.spent_shannons || '0') === 0n);
export function taskPhase(b: Blocker): {phase: Phase; active?: Blocker['assistance'][number]; delivered?: Blocker['assistance'][number]} {
  const r = resolution(b);
  const active = b.assistance.find(a => ['authorized', 'active', 'stopping'].includes(a.state));
  const delivered = b.assistance.find(a => a.state === 'finished' && !emptyAttempt(a));
  if (r.customer === 'resolved' || r.sponsor === 'resolved') return {phase: 'done', delivered};
  if (active) return {phase: 'working', active};
  if (delivered) return {phase: 'check', delivered};
  return {phase: 'help'};
}
const STEPS: [Phase, string][] = [['describe', 'Described'], ['help', 'Get help'], ['check', 'Check the result'], ['done', 'Resolved']];

/** The customer's current objective: what they are doing, who covers it, where they are, and the one next thing to do. */
export function TaskHero() {
  const {items, enabled, loading, error, reload} = useMyBlockers();
  const {data, go} = useApp();
  const {fmt} = useAssets();
  const [help, setHelp] = useState(false), [answer, setAnswer] = useState<MyBlocker | null>(null);
  if (!enabled || !data) return null;
  const mine = heroOf(items);
  if (!mine) {
    if (loading) return <p role="status">Loading your tasks…</p>;
    if (error) return <div className="notice warn" role="status"><span>We couldn’t load your tasks.</span><button className="link" onClick={() => void reload()}>Try again</button></div>;
    const sponsor = data.programmes.find(v => Object.keys(data.activation).includes(v.programme.id) && data.activation[v.programme.id].allowances.length > 0)?.community.name;
    return <section className="task" aria-label="Start a task">
      <h2 className="task-title">What do you need to get done?</h2>
      {sponsor && <p className="task-goal">{sponsor} covers it. You pay nothing.</p>}
      <div className="task-next"><Button tone="primary" onClick={() => { saveDraft(null); setHelp(true); }}>Describe your task</Button></div>
      {help && <HelpSheet open onClose={() => setHelp(false)} />}</section>;
  }
  const {blocker: b, programmeId} = mine;
  const view = data.programmes.find(v => v.programme.id === programmeId);
  if (!view) return null;
  const t = taskPhase(b);
  const cur = t.phase === 'working' ? 'help' : t.phase;
  const at = STEPS.findIndex(([k]) => k === cur);
  const spent = spentOn(b), failed = b.assistance.filter(a => ENDED.includes(a.state)).length;
  const next = t.phase === 'working' && t.active!.has_delivery ? {label: 'Read and decide', go: () => go(receiptPath(view, t.active!.id)), line: 'Your answer is ready to read.'}
    : t.phase === 'working' ? {label: t.active!.kind === 'session' ? 'Rejoin your session' : 'See progress', go: () => go(receiptPath(view, t.active!.id)), line: t.active!.title + (t.active!.state === 'authorized' ? ' is ready to start.' : ' is in progress.')}
    : t.phase === 'check' ? {label: 'Did this solve it?', go: () => setAnswer(mine), line: 'Help finished.'}
    : t.phase === 'done' ? null
    : {label: failed ? 'Try other help' : 'Get help with this', go: () => { saveDraft({issue: b.issue, ticket: b.ticket_reference ?? '', blockerId: b.id, programmeId}); setHelp(true); }, line: failed ? 'The last try did not finish. You were not charged.' : 'Choose who should help.'};
  const doneAssists = b.assistance.filter(a => (!ENDED.includes(a.state) || spentOn({assistance: [a]}) > 0n) && !(t.phase === 'done' && a.state === 'authorized'));
  // Same help used several times reads as one line ("Live session · 4 times"), linking to the latest.
  const used = [...doneAssists.reduce((m, a) => { const k = a.kind + '|' + a.title; const g = m.get(k); m.set(k, g ? {...g, n: g.n + 1} : {a, n: 1}); return m; }, new Map<string, {a: typeof doneAssists[number]; n: number}>()).values()];
  const paidLine = view.community.name + (spent > 0n ? ' has paid ' + fmt(view.programme.settlementAssetId)(String(spent)) : ' pays') + ' · you pay nothing';
  return <section className="task" aria-label="Your task">
    <div className="row between" style={{alignItems: 'flex-start', gap: 12}}><h2 className="task-title">{issueTitle(b.issue)}</h2>{t.phase === 'done' && <span className="tag mint">Resolved</span>}</div>
    <p className="task-goal">{paidLine}</p>
    <ol className="taskprog" aria-label="Progress">{STEPS.map(([k, label], i) => <li key={k} className={i < at || t.phase === 'done' ? 'done' : i === at ? 'now' : ''} aria-current={i === at && t.phase !== 'done' ? 'step' : undefined}><span className="n">{i < at || t.phase === 'done' ? <Icon name="check" size={12} /> : i + 1}</span>{label}</li>)}</ol>
    {next && <div className="task-next"><p>{next.line}</p><Button tone="primary" onClick={next.go}>{next.label}</Button></div>}
    {t.phase === 'done' && <p className="task-line">{resolution(b).sponsor === 'resolved' ? view.community.name + ' confirmed it is fixed.' : 'You said it is fixed. ' + view.community.name + ' will confirm.'} <button className="link" onClick={() => setAnswer(mine)}>See the outcome</button></p>}
    {used.length > 0 && <div className="task-help">{used.map(({a, n}) => <a key={a.id} href={receiptPath(view, a.id)}><Icon name={kindInfo[a.kind].icon} size={16} /><span className="grow">{a.title}{n > 1 && <span className="muted"> · {n} times</span>}</span><small>{statusText(a.state, a.kind)}</small></a>)}</div>}
    {help && <HelpSheet open onClose={() => setHelp(false)} initial="expert" />}
    <ProblemSheet item={answer} answer onClose={() => setAnswer(null)} />
  </section>;
}
