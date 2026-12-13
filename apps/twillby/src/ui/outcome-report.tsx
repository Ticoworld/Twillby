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

type Filter = 'all' | 'verified' | 'review' | 'confirmed' | 'open';
/** Where a case stands, from its payment records: nothing chosen, work under way, delivered or closed without delivery. */
const caseState = (b: Blocker) => !b.assistance.length ? 'No help chosen' : b.assistance.some(a => ['authorized', 'active', 'stopping'].includes(a.state)) ? 'Help in progress' : b.assistance.some(a => a.has_delivery || BigInt(a.spent_shannons) > 0n) ? 'Help delivered' : 'Closed without payment';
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

/** The six questions a business asks of a funded programme, each answered only from records Twillby already holds. */
function BusinessAnswers({rows, people, metrics, benefits, money, verifiedN}: {rows: {b: Blocker; r: ReturnType<typeof resolution>}[]; people: Map<string, string>; metrics: Metrics | undefined; benefits: {unlocked: number; redeemed: number} | undefined; money: (v: string) => string; verifiedN: number | null}) {
  const who = (b: Blocker) => people.get(b.member_id ?? '') ?? 'Customer';
  const names = (list: Blocker[]) => { const n = [...new Set(list.map(who))]; return n.length === 0 ? '' : n.slice(0, 3).join(', ') + (n.length > 3 ? ' and ' + (n.length - 3) + ' more' : ''); };
  const helped = rows.filter(x => x.b.assistance.length > 0).map(x => x.b);
  const reached = rows.filter(x => x.b.verified_milestone).map(x => x.b);
  // A customer can reach a verified result without ever asking for help.
  const alone = reached.filter(b => !b.assistance.length).length;
  const services = metrics?.sponsoredSpendByService ?? [];
  const experts = [...new Map(services.filter(x => x.spentUnits !== '0').map(x => [x.host, x])).values()];
  const item = (q: string, a: React.ReactNode, note?: string) => <div className="ba-item"><dt>{q}</dt><dd><span className="ba-a">{a}</span>{note && <small className="muted">{note}</small>}</dd></div>;
  if (rows.length === 0 && !services.length) return null;
  return <section className="panel ba" aria-label="What this programme did">
    <h2 style={{margin: 0}}>What this programme did</h2>
    <dl className="ba-grid">
      {item('Which customers needed help?', <><b className="num">{helped.length}</b> {helped.length === 1 ? 'customer' : 'customers'}</>, names(helped) || undefined)}
      {item('What help was funded?', <><b className="num">{helped.reduce((n, b) => n + b.assistance.length, 0)}</b> funded {helped.reduce((n, b) => n + b.assistance.length, 0) === 1 ? 'service' : 'services'}</>, services.length ? services.slice(0, 3).map(x => x.title).join(', ') : undefined)}
      {item('What did it cost?', metrics ? <b className="num">{money(metrics.blocker_linked_spent_shannons)}</b> : 'Not available', 'Settled spend on customer requests. Held payments are not counted until settled.')}
      {item('Who reached the goal?', verifiedN != null ? <><b className="num">{reached.length}</b> of {rows.length} confirmed by your product</> : 'Your product has not reported results yet', reached.length ? names(reached) + '. ' + (alone ? alone + ' needed no help. ' : '') + 'A verified result shows the customer reached the goal. It does not prove the help caused it.' : 'A verified result shows the customer reached the goal. It does not prove the help caused it.')}
      {item('Who was paid?', experts.length ? <><b className="num">{experts.length}</b> {experts.length === 1 ? 'expert' : 'experts'}</> : 'No one yet', experts.map(x => x.host + ' ' + money(x.spentUnits)).slice(0, 3).join(' · ') || undefined)}
      {item('Who came back?', benefits ? <><b className="num">{benefits.unlocked}</b> unlocked a benefit, <b className="num">{benefits.redeemed}</b> used it</> : 'No returning-customer benefit is set up', benefits ? 'From your confirmed visits and purchases.' : undefined)}
    </dl>
  </section>;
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
  return <div className="report">
    <BusinessAnswers rows={rows} people={people} metrics={m} benefits={benefitTotals} money={money} verifiedN={verifiedN} />
    <Budget key={pid} id={pid} />
    {benefitTotals && !!report.value?.benefits.length && <section className="panel" aria-label="Customer benefit outcomes">
      <h2>Customer benefits</h2><p>{benefitTotals.unlocked} unlocked · {benefitTotals.redeemed} redeemed · {money(String(benefitTotals.reserved))} reserved · {money(String(benefitTotals.spent))} spent</p>
    </section>}
    {m && <section className={'rp-verified' + (verifiedN ? ' has' : '')} aria-label="Verified outcomes">
      <div className="rpv-main"><span className="eyebrow">{verifiedN != null ? 'Verified outcomes' : 'Goals reached'}</span>
        <b className="rpv-n num">{verifiedN != null ? verifiedN : m.blockers_with_achieved_milestone}</b>
        <small>{verifiedN != null ? 'customers your own product confirmed reached the goal' + (rows.length ? ', out of ' + rows.length + (rows.length === 1 ? ' request' : ' requests') : '') : 'customers you confirmed reached the goal'}</small></div>
      {verifiedN != null && <div className="rpv-side">
        <div><span className="eyebrow">Time to activation</span>{timeTo != null ? <b>{duration(timeTo)}</b> : <b className="na">Not yet available</b>}<small>median for customers who asked for help, request to verification</small></div>
        <div><span className="eyebrow">Cost per activation</span>{m.cost_per_verified_milestone_shannons ? <b className="num">{money(whole(m.cost_per_verified_milestone_shannons))}</b> : <b className="na">Not yet available</b>}<small>{'settled spend on verified cases' + (noHelp ? ', averaged with ' + noHelp + ' that needed no help' : '')}</small></div></div>}
    </section>}
    {m && <section className="rp-trust" aria-label="How each outcome is known">
      <div><b className="num">{customerSays}</b><span>Customer says solved</span></div>
      <div><b className="num">{confirmed.length}</b><span>Sponsor confirmed</span></div>
      <div className="key"><b className="num">{verifiedN ?? 0}</b><span>Product-verified</span></div>
      <p>Three separate checks. Only product-verified comes from your own system, not from anyone&apos;s say-so.</p></section>}
    <SpendLedger view={view} metrics={m} />
    {m && <p className="rp-line"><span><b className="num">{money(m.blocker_linked_spent_shannons)}</b> spent on customer requests</span>
      <span>{m.cost_per_confirmed_resolution_shannons ? <><b className="num">{money(whole(m.cost_per_confirmed_resolution_shannons))}</b> per sponsor-confirmed resolution</> : null}</span>
      <span>Goal: <b>{milestone ?? 'not set'}</b></span></p>}
    {!m && <p className="notice">Metrics are unavailable right now.</p>}
    {rows.length === 0 ? <Empty spot="activity" title="No customer requests yet"><p>When a customer asks for help, the request appears here with every payment, the expert&apos;s answer and the result.</p><a className="btn primary" href="/app/organizer?tab=customers">Invite a customer</a></Empty> : <>
      <div className="chips" role="group" aria-label="Filter cases">{([['all', 'All'], ['verified', 'Verified by product'], ['review', 'To review'], ['confirmed', 'Resolved'], ['open', 'Open']] as const).map(([k, l]) => <button key={k} className={'chip' + (filter === k ? ' on' : '')} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}</div>
      <div className="panel list" style={{padding: '4px 16px'}}>{shown.length === 0 ? <p className="muted" style={{padding: 16}}>Nothing in this view.</p> : shown.map(({b, r}) => <button type="button" className="item rowbtn" key={b.id} onClick={() => setOpenId(b.id)}>
        <span className={'sd ' + (b.verified_milestone || r.sponsor === 'resolved' ? 'active' : b.assistance.length ? 'finished' : 'authorized')} aria-hidden="true" />
        <span className="grow"><b>{issueTitle(b.issue)}</b><small>{people.get(b.member_id ?? '') ?? 'Customer'} · {caseState(b)} · {r.customer ? (r.customer === 'resolved' ? 'says resolved' : 'says not resolved') : 'no answer yet'}</small></span>
        <span className="col" style={{alignItems: 'flex-end', gap: 2}}><span className="num">{money(String(spentOn(b)))}</span><small className={b.verified_milestone || r.sponsor === 'resolved' ? 'good' : 'muted'}>{b.verified_milestone ? 'Product verified' : r.sponsor === 'resolved' ? 'You confirmed' : r.sponsor === 'unresolved' ? 'You: not resolved' : 'Not verified'}</small></span></button>)}</div></>}
    <CaseSheet view={view} blocker={current} who={current ? people.get(current.member_id ?? '') ?? 'Customer' : ''} milestone={milestone} onClose={() => setOpenId('')} reload={reload} />
  </div>;
}
