import React, {useMemo, useState} from 'react';
import {api} from '../api.js';
import type {Activation, ProgrammeView} from '../consumer-data.js';
import {Icon} from './art.js';
import {EVIDENCE_MAX, activationApi, duration, heldOn, medianSeconds, issueTitle, resolution, spentOn, type Blocker, type Metrics, type OutcomeKind} from './activation.js';
import {BlockerCard} from './blocker.js';
import {roundUnits} from '../asset.js';
import {useAssetMoney} from './assets.js';
import {Button, ErrorPanel, Empty, Sheet, Skeletons, kindInfo, statusText, useAction, useApp, useFetch} from './core.js';
import {History, Verdicts} from './problems.js';
import {Budget} from './panels.js';
import {Metric, Status, Table} from './kit.js';

type Filter = 'all' | 'verified' | 'review' | 'confirmed' | 'open';
/** Where a case stands, from its payment records: nothing chosen, work under way, delivered or closed without delivery. */
/** A case counts as delivered when something was handed over or paid work was settled. The chart and the table share this rule. */
const wasDelivered = (b: Blocker) => b.assistance.some(a => a.has_delivery || BigInt(a.spent_shannons) > 0n);
const caseState = (b: Blocker) => !b.assistance.length ? 'No help chosen' : b.assistance.some(a => ['authorized', 'active', 'stopping'].includes(a.state)) ? 'Help in progress' : wasDelivered(b) ? 'Help delivered' : 'Closed without payment';
function verificationSummary(evidence: string) {
  try {
    const record = JSON.parse(evidence);
    if (record?.type === 'relay.inventory-repair.v2' && typeof record.summary === 'string') return record.summary;
  } catch { /* Plain-text verification evidence. */ }
  return evidence;
}
const whole = (v: string) => { try { return roundUnits(v); } catch { return v; } };

/** Sponsor judgement for one blocker: one honest line of evidence per decision. Customer reports are never copied into it. */
function Confirm({blocker, kind, options, title, hint, reload}: {reload: () => Promise<unknown>; blocker: Blocker; kind: OutcomeKind; options: [string, string][]; title: string; hint: string}) {
  const {run, toast} = useApp();
  const [busy, act] = useAction(run);
  const last = resolution(blocker)[kind === 'resolution' ? 'sponsor' : 'milestone'];
  const [status, setStatus] = useState(options[0][0]);
  const [evidence, setEvidence] = useState('');
  const [open, setOpen] = useState(!last);
  const [done, setDone] = useState(0);
  if (!open) return <div className="confirm"><h3 className="sh-h">{title}</h3><p className="small">Your latest answer: <b>{options.find(o => o[0] === last)?.[1] ?? last}</b></p><Button tone="line" small onClick={() => setOpen(true)}>Change</Button></div>;
  return <form className="confirm form" key={done} onSubmit={e => { e.preventDefault(); if (evidence.trim().length < 5) return; void act(async () => { await activationApi.record(blocker.id, kind, status, evidence.trim()); setEvidence(''); setOpen(false); setDone(n => n + 1); toast('Recorded'); await reload(); }); }}>
    <h3 className="sh-h">{title}</h3>
    <div className="choose2" role="group" aria-label={title}>{options.map(([v, l]) => <button key={v} type="button" aria-pressed={status === v} onClick={() => setStatus(v)}>{status === v && <Icon name="check" size={16} fill={false} />}{l}</button>)}</div>
    <label className="field">Evidence<textarea rows={2} value={evidence} onChange={e => setEvidence(e.target.value)} maxLength={EVIDENCE_MAX} placeholder={hint} /><small>Required. Saved with your name in the history.</small></label>
    <Button tone="primary" busy={busy} disabled={evidence.trim().length < 5}>{busy ? 'Saving…' : 'Record'}</Button>
  </form>;
}

function CaseSheet({view, blocker, who, milestone, onClose, reload}: {view: ProgrammeView; blocker: Blocker | null; who: string; milestone: string | null; onClose: () => void; reload: () => Promise<unknown>}) {
  const b = blocker;
  const money = useAssetMoney(view.programme.settlementAssetId);
  return <Sheet open={!!b} onClose={onClose} title="Case">
    {b && <>
      <BlockerCard issue={b.issue} ticket={b.ticket_reference} who={who} />
      <section><h3 className="sh-h">Help paid for</h3>
        {b.assistance.length === 0 ? <p className="muted small">Nothing yet. The customer has not chosen an expert.</p> :
          <div className="panel list" style={{padding: '4px 16px'}}>{b.assistance.map(a => <div className="item" key={a.id}>
            <span className="dot"><Icon name={kindInfo[a.kind].icon} size={20} /></span><span className="grow"><b>{a.title}</b><small>{statusText(a.state)}{a.has_delivery ? ' · delivered' : ''}</small></span><span className="num">{money(a.spent_shannons)}</span></div>)}</div>}
        {b.assistance.length > 0 && <p className="small muted" style={{marginTop: 8}}>Spent <b className="num">{money(String(spentOn(b)))}</b>{heldOn(b) > 0n && <> · held <b className="num">{money(String(heldOn(b)))}</b></>}</p>}</section>
      <section><h3 className="sh-h">What each side says</h3><Verdicts b={b} viewer="sponsor" /></section>
      {!b.verified_milestone && <Confirm reload={reload} blocker={b} kind="resolution" title="Is the problem resolved?" hint="What you checked, e.g. reproduced the fix" options={[['resolved', 'Resolved'], ['unresolved', 'Not resolved']]} />}
      {b.verified_milestone && <section><h3 className="sh-h">Verified by your product</h3><p style={{margin: 0}}>{verificationSummary(b.verified_milestone.evidence)}</p>
        <dl className="small muted">{([
          ['Invitation issued', b.verified_milestone.invitation_issued_at],
          ['Assistance requested', b.verified_milestone.assistance_requested_at],
          ['Product verified', b.verified_milestone.observed_at],
          ['Payment reconciled', b.verified_milestone.payment_reconciled_at],
        ] as const).map(([label, timestamp]) => <React.Fragment key={label}><dt>{label}</dt><dd>{timestamp ? new Date(timestamp).toLocaleString() : 'No timestamp recorded'}</dd></React.Fragment>)}</dl>
      </section>}
      {milestone && !b.verified_milestone && <Confirm reload={reload} blocker={b} kind="milestone" title="Did they reach the goal?" hint="What you observed, e.g. first live request in production" options={[['achieved', 'Goal reached'], ['not_achieved', 'Not reached']]} />}
      {milestone && <p className="small muted">Goal when this was filed: {b.milestone_definition ?? milestone}</p>}
      {b.outcomes.length > 0 && <section><h3 className="sh-h">History</h3><History events={b.outcomes} /></section>}
    </>}
  </Sheet>;
}

/** What the sponsor paid for and what actually got fixed. Spend, customer reports, sponsor confirmation and activation are four separate facts. */
/** Where the budget went, from the programme's own payment records: each service, who delivered it, how often it ran and what it cost. Nothing here is estimated. */
function SpendLedger({view, metrics}: {view: ProgrammeView; metrics: Metrics | undefined}) {
  const money = useAssetMoney(view.programme.settlementAssetId);
  const rows = metrics?.sponsoredSpendByService;
  if (!metrics || !rows?.length || metrics.settlementAssetId !== (view.programme.settlementAssetId ?? 'CKB')) return null;
  const total = metrics.sponsored_commerce_spent_shannons;
  return <section className="panel" aria-label="Where your budget went">
    <div className="row between wrap"><h2 style={{margin: 0}}>Where your budget went</h2><span className="num"><b>{money(String(total))}</b> <span className="muted small">in sponsored service spend</span></span></div>
    <p className="small muted" style={{margin: '4px 0 10px'}}>Settled sponsor expenditure across all service agreements in this programme.</p>
    <div className="olist" role="table" aria-label="Spend by service">
      {rows.map(r => <div className="spend-row" role="row" key={r.offerId}>
        <span role="cell"><b>{r.title}</b><small className="muted" style={{display: 'block'}}>{r.kind ? (kindInfo[r.kind as keyof typeof kindInfo]?.label ?? r.kind) + ' · ' : ''}{r.host}</small></span>
        <span role="cell" className="muted small">{r.runs} {r.runs === '1' ? 'use' : 'uses'}{r.open !== '0' ? ' · ' + r.open + ' in progress' : ''}</span>
        <span role="cell" className="num"><b>{money(r.spentUnits)}</b></span></div>)}
    </div>
  </section>;
}

/** How far requests got. Each bar counts cases from Twillby's own records; the last one only counts what the product itself confirmed. */
function Funnel({steps}: {steps: [string, number][]}) {
  const top = Math.max(1, steps[0][1]);
  return <ol className="funnel" aria-label="Progress of requests">{steps.map(([label, n], i) => <li key={label} className={i === steps.length - 1 ? 'good' : ''}>
    <span>{label}</span><i aria-hidden="true"><i style={{width: (n * 100 / top) + '%'}} /></i><b className="num">{n}</b></li>)}</ol>;
}

export function OutcomeReport({view}: {view: ProgrammeView}) {
  const pid = view.programme.id;
  const money = useAssetMoney(view.programme.settlementAssetId);
  type Benefits = {unlocked:number; redeemed:number; reserved:string; spent:string}[];
  const path = '/commerce/programmes/' + pid + '/activation';
  const report = useFetch(() => api<{metrics:Metrics; blockers:Blocker[]; milestone:string | null; benefits:Benefits}>(path + '/report')
    .catch(async error => {
      if (error.status !== 404) throw error;
      const [metrics, blockers, activation, benefits] = await Promise.all([
        activationApi.metrics(pid), activationApi.blockers(pid), api<Activation>(path), api<Benefits>(path + '/incentive-cycles'),
      ]);
      return {metrics, blockers, milestone:activation.milestone?.definition ?? null, benefits};
    }), [pid], 20000);
  const [filter, setFilter] = useState<Filter>('all');
  const [openId, setOpenId] = useState('');
  const blockers = report.value?.blockers ?? [];
  const people = useMemo(() => { const m = new Map<string, string>(); for (const b of [...blockers].reverse()) if (b.member_id && !m.has(b.member_id)) m.set(b.member_id, b.member_display_name || 'Customer ' + String.fromCharCode(65 + (m.size % 26))); return m; }, [blockers]);
  const milestone = report.value?.milestone ?? null;
  const reload = report.reload;

  if (report.loading && !report.value) return <Skeletons rows={3} h={110} />;
  if (report.error && !report.value) return <ErrorPanel message="Outcomes could not be loaded right now." retry={() => { void reload(); }} />;
  const m = report.value?.metrics;
  const rows = blockers.map(b => ({b, r: resolution(b)}));
  const confirmed = rows.filter(x => x.r.sponsor === 'resolved');
  const closed = rows.filter(x => x.b.verified_milestone || x.r.sponsor === 'resolved');
  const review = rows.filter(x => !x.b.verified_milestone && x.r.sponsor === null && x.b.assistance.length > 0);
  const shown = rows.filter(x => filter === 'all' || (filter === 'verified' ? !!x.b.verified_milestone : filter === 'review' ? review.includes(x) : filter === 'confirmed' ? closed.includes(x) : !closed.includes(x)));
  const current = blockers.find(b => b.id === openId) ?? null;
  const timeTo = medianSeconds(blockers);
  const noHelp = blockers.filter(b => b.verified_milestone && !b.assistance.length).length;

  const customerSays = rows.filter(x => x.r.customer === 'resolved').length;
  const verifiedN = m?.verified_milestones != null ? Number(m.verified_milestones) : null;
  const benefitTotals = report.value?.benefits.reduce((total, cycle) => ({
    unlocked: total.unlocked + cycle.unlocked, redeemed: total.redeemed + cycle.redeemed,
    reserved: total.reserved + BigInt(cycle.reserved), spent: total.spent + BigInt(cycle.spent),
  }), {unlocked: 0, redeemed: 0, reserved: 0n, spent: 0n});
  const helped = rows.filter(x => x.b.assistance.length > 0);
  const delivered = helped.filter(x => wasDelivered(x.b));
  const verifiedRows = rows.filter(x => x.b.verified_milestone);
  const cases = (n: number) => n + (n === 1 ? ' case' : ' cases');
  const timed = verifiedRows.filter(x => x.b.assistance.length > 0).length;
  return <div className="report">
    {m ? <section className="metrics" aria-label="Results">
      <Metric tone="good" label={verifiedN != null ? 'Verified results' : 'Goals reached'} value={verifiedN != null ? verifiedN : m.blockers_with_achieved_milestone}
        sub={rows.length ? 'of ' + rows.length + (rows.length === 1 ? ' request' : ' requests') : 'No requests yet'}
        info={verifiedN != null ? 'Customers your own product confirmed reached the goal. A customer or sponsor saying it is solved does not count. A verified result does not prove the help caused it.' : 'Customers you confirmed reached the goal. Your product has not reported any result.'} />
      {verifiedN != null && <>
        <Metric label="Time to verified result" value={timeTo != null ? duration(timeTo) : 'No data yet'} na={timeTo == null} sub={timeTo != null ? 'median' : undefined}
          info={'Median time from the help request to your product’s confirmation, over verified cases where the customer asked for help (' + cases(timed) + ' here).'} />
        <Metric label="Cost per verified result" value={m.cost_per_verified_milestone_shannons ? money(whole(m.cost_per_verified_milestone_shannons)) : 'No data yet'} na={!m.cost_per_verified_milestone_shannons} sub={m.cost_per_verified_milestone_shannons ? 'settled spend' : undefined}
          info={'Settled spend on verified cases, divided by the number of verified cases.' + (noHelp ? ' Includes ' + cases(noHelp) + ' that needed no paid help.' : '')} />
      </>}
      <Metric label="Spent on help" value={money(m.blocker_linked_spent_shannons)} sub="settled payments" info="Settled payments for help linked to customer requests. Money only held or reserved is not included." />
      {!!report.value?.benefits.length && benefitTotals && <Metric label="Customers came back" value={benefitTotals.unlocked} sub={benefitTotals.redeemed + ' used their benefit'} info="Customers who unlocked a benefit by returning." />}
    </section> : <p className="notice">Numbers are unavailable right now.</p>}
    {rows.length === 0 ? <Empty spot="activity" title="No customer requests yet"><p>Requests appear here when customers ask for help.</p><a className="btn primary" href="/app/organizer?tab=customers">Invite a customer</a></Empty> : <>
      <Funnel steps={[['Asked', rows.length], ['Got help', helped.length], ['Delivered', delivered.length], ['Verified', verifiedRows.length]]} />
      <section className="wsb">
        <div className="wsb-h"><h2>Cases</h2><div className="chips" role="group" aria-label="Filter cases">{([['all', 'All'], ['verified', 'Verified'], ['review', 'To review'], ['confirmed', 'Resolved'], ['open', 'Open']] as const).map(([k, l]) => <button key={k} className={'chip' + (filter === k ? ' on' : '')} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}</div></div>
        {shown.length === 0 ? <p className="muted">No cases in this view.</p> : <Table label="Cases" head={['Request', 'Help', 'Customer says', 'Paid', 'Result']}>
          {shown.map(({b, r}) => <tr key={b.id} className="tap" onClick={() => setOpenId(b.id)}>
            <td><button type="button" className="rowlink">{issueTitle(b.issue)}</button><small>{people.get(b.member_id ?? '') ?? 'Customer'}</small></td>
            <td data-l="Help">{caseState(b)}</td>
            <td data-l="Customer says">{r.customer ? (r.customer === 'resolved' ? 'Solved' : 'Not solved') : <span className="muted">No answer</span>}</td>
            <td data-l="Paid" className="num">{money(String(spentOn(b)))}</td>
            <td data-l="Result"><Status tone={b.verified_milestone ? 'good' : r.sponsor === 'resolved' ? 'good' : r.sponsor === 'unresolved' ? 'bad' : 'wait'}>{b.verified_milestone ? 'Verified' : r.sponsor === 'resolved' ? 'You confirmed' : r.sponsor === 'unresolved' ? 'Not resolved' : 'Not verified'}</Status></td>
          </tr>)}
        </Table>}
        <p className="small muted" style={{margin: 0}}>Customer says solved: {customerSays} · Sponsor confirmed: {confirmed.length}</p>
      </section></>}
    <details className="panel more"><summary>Where the money went</summary><div className="col" style={{gap: 16, marginTop: 14}}>
      <Budget key={pid} id={pid} />
      {benefitTotals && !!report.value?.benefits.length && <p className="muted" style={{margin: 0}}>Benefits: {benefitTotals.unlocked} unlocked, {benefitTotals.redeemed} used, {money(String(benefitTotals.reserved))} reserved, {money(String(benefitTotals.spent))} spent.</p>}
      <SpendLedger view={view} metrics={m} />
      <p className="small muted" style={{margin: 0}}>Goal: {milestone ?? 'not set'}</p>
    </div></details>
    <CaseSheet view={view} blocker={current} who={current ? people.get(current.member_id ?? '') ?? 'Customer' : ''} milestone={milestone} onClose={() => setOpenId('')} reload={reload} />
  </div>;
}
