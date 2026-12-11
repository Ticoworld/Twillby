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

type Filter = 'all' | 'review' | 'confirmed' | 'open';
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
      <Confirm reload={reload} blocker={b} kind="resolution" title="Is the problem resolved?" hint="What you checked, e.g. reproduced the fix" options={[['resolved', 'Resolved'], ['unresolved', 'Not resolved']]} />
      {b.verified_milestone && <section><h3 className="sh-h">Verified by your product</h3><p style={{margin: 0}}>{b.verified_milestone.evidence}</p><p className="small muted" style={{marginTop: 6}}>{duration(b.verified_milestone.time_to_milestone_seconds)} after the request · {new Date(b.verified_milestone.observed_at).toLocaleString()}</p></section>}
      {milestone && !b.verified_milestone && <Confirm reload={reload} blocker={b} kind="milestone" title="Did they reach the goal?" hint="What you observed, e.g. first live request in production" options={[['achieved', 'Goal reached'], ['not_achieved', 'Not reached']]} />}
      {milestone && <p className="small muted">Goal when this was filed: {b.milestone_definition ?? milestone}</p>}
      {b.outcomes.length > 0 && <section><h3 className="sh-h">History</h3><History events={b.outcomes} /></section>}
    </>}
  </Sheet>;
}

/** What the sponsor paid for and what actually got fixed. Spend, customer reports, sponsor confirmation and activation are four separate facts. */
/** Where the budget went, from the programme's own payment records: each service, who delivered it, how often it ran and what it cost. Nothing here is estimated. */
function SpendLedger({view}: {view: ProgrammeView}) {
  const money = useAssetMoney(view.programme.settlementAssetId);
  const hostOf = new Map(view.offers.map(o => [o.id, o.host]));
  const groups = new Map<string, {title: string; kind: string; host: string; runs: number; paid: bigint; open: number}>();
  for (const a of view.activity) {
    if (a.funding !== 'sponsored') continue;
    const g = groups.get(a.offer_id) ?? {title: a.title, kind: (a as {kind?: string}).kind ?? '', host: hostOf.get(a.offer_id) ?? 'Expert', runs: 0, paid: 0n, open: 0};
    g.runs++; try { g.paid += BigInt(a.spent_shannons); } catch { /* an unreadable amount adds nothing */ }
    if (['authorized', 'active', 'stopping'].includes(a.state)) g.open++;
    groups.set(a.offer_id, g);
  }
  const rows = [...groups.values()].sort((x, y) => (y.paid > x.paid ? 1 : y.paid < x.paid ? -1 : y.runs - x.runs));
  if (!rows.length) return null;
  const total = rows.reduce((t, r) => t + r.paid, 0n);
  return <section className="panel" aria-label="Where your budget went">
    <div className="row between wrap"><h2 style={{margin: 0}}>Where your budget went</h2><span className="num"><b>{money(String(total))}</b> <span className="muted small">paid to experts</span></span></div>
    <p className="small muted" style={{margin: '4px 0 10px'}}>Experts are paid only for work that was delivered. Each line is a service your customers used.{view.activity.length >= 100 ? ' Showing the latest 100 uses.' : ''}</p>
    <div className="olist" role="table" aria-label="Spend by service">
      {rows.map(r => <div className="spend-row" role="row" key={r.title + r.host}>
        <span role="cell"><b>{r.title}</b><small className="muted" style={{display: 'block'}}>{r.kind ? (kindInfo[r.kind as keyof typeof kindInfo]?.label ?? r.kind) + ' · ' : ''}{r.host}</small></span>
        <span role="cell" className="muted small">{r.runs} {r.runs === 1 ? 'use' : 'uses'}{r.open ? ' · ' + r.open + ' in progress' : ''}</span>
        <span role="cell" className="num"><b>{money(String(r.paid))}</b></span></div>)}
    </div>
  </section>;
}

export function OutcomeReport({view}: {view: ProgrammeView}) {
  const pid = view.programme.id;
  const money = useAssetMoney(view.programme.settlementAssetId);
  const act = useFetch(() => api<Activation>('/commerce/programmes/' + pid + '/activation'), [pid], 30000);
  const list = useFetch(() => activationApi.blockers(pid), [pid], 20000);
  const benefits = useFetch(() => api<{unlocked:number; redeemed:number; reserved:string; spent:string}[]>(
    '/commerce/programmes/' + pid + '/activation/incentive-cycles'), [pid], 20000);
  const met = useFetch(() => activationApi.metrics(pid), [pid], 20000);
  const [filter, setFilter] = useState<Filter>('all');
  const [openId, setOpenId] = useState('');
  const blockers = list.value ?? [];
  const people = useMemo(() => { const m = new Map<string, string>(); for (const b of [...blockers].reverse()) if (b.member_id && !m.has(b.member_id)) m.set(b.member_id, b.member_display_name || 'Customer ' + String.fromCharCode(65 + (m.size % 26))); return m; }, [blockers]);
  const milestone = act.value?.milestone?.definition ?? null;
  const reload = async () => { await Promise.all([list.reload(), met.reload(), benefits.reload()]); };

  if ((list.loading && !list.value) || (met.loading && !met.value)) return <Skeletons rows={3} h={110} />;
  if (list.error && !list.value) return <ErrorPanel message="Outcomes could not be loaded right now." retry={() => { void list.reload(); void met.reload(); }} />;
  const m: Metrics | undefined = met.value;
  const rows = blockers.map(b => ({b, r: resolution(b)}));
  const confirmed = rows.filter(x => x.r.sponsor === 'resolved'), unresolved = rows.filter(x => x.r.sponsor === 'unresolved');
  const review = rows.filter(x => x.r.sponsor === null && x.b.assistance.length > 0);
  const noHelp = rows.filter(x => x.r.sponsor === null && x.b.assistance.length === 0);
  const shown = rows.filter(x => filter === 'all' || (filter === 'review' ? review.includes(x) : filter === 'confirmed' ? confirmed.includes(x) : !confirmed.includes(x)));
  const current = blockers.find(b => b.id === openId) ?? null;
  const timeTo = medianSeconds(blockers);

  const customerSays = rows.filter(x => x.r.customer === 'resolved').length;
  const verifiedN = m?.verified_milestones != null ? Number(m.verified_milestones) : null;
  const benefitTotals = benefits.value?.reduce((total, cycle) => ({
    unlocked: total.unlocked + cycle.unlocked, redeemed: total.redeemed + cycle.redeemed,
    reserved: total.reserved + BigInt(cycle.reserved), spent: total.spent + BigInt(cycle.spent),
  }), {unlocked: 0, redeemed: 0, reserved: 0n, spent: 0n});
  return <div className="report">
    {benefitTotals && !!benefits.value?.length && <section className="panel" aria-label="Customer benefit outcomes">
      <h2>Customer benefits</h2><p>{benefitTotals.unlocked} unlocked · {benefitTotals.redeemed} redeemed · {money(String(benefitTotals.reserved))} reserved · {money(String(benefitTotals.spent))} spent</p>
    </section>}
    {m && <section className={'rp-verified' + (verifiedN ? ' has' : '')} aria-label="Verified outcomes">
      <div className="rpv-main"><span className="eyebrow">{verifiedN != null ? 'Verified outcomes' : 'Goals reached'}</span>
        <b className="rpv-n num">{verifiedN != null ? verifiedN : m.blockers_with_achieved_milestone}</b>
        <small>{verifiedN != null ? 'customers your own product confirmed reached the goal' + (rows.length ? ', out of ' + rows.length + (rows.length === 1 ? ' request' : ' requests') : '') : 'customers you confirmed reached the goal'}</small></div>
      {verifiedN != null && <div className="rpv-side">
        <div><span className="eyebrow">Time to activation</span>{timeTo != null ? <b>{duration(timeTo)}</b> : <b className="na">Not yet available</b>}<small>median, from request to verified</small></div>
        <div><span className="eyebrow">Cost per activation</span>{m.cost_per_verified_milestone_shannons ? <b className="num">{money(whole(m.cost_per_verified_milestone_shannons))}</b> : <b className="na">Not yet available</b>}<small>settled spend on verified cases</small></div></div>}
    </section>}
    {m && <section className="rp-trust" aria-label="How each outcome is known">
      <div><b className="num">{customerSays}</b><span>Customer says solved</span></div>
      <div><b className="num">{confirmed.length}</b><span>Sponsor confirmed</span></div>
      <div className="key"><b className="num">{verifiedN ?? 0}</b><span>Product-verified</span></div>
      <p>Three separate checks. Only product-verified comes from your own system, not from anyone&apos;s say-so.</p></section>}
    <SpendLedger view={view} />
    {m && <p className="rp-line"><span><b className="num">{money(m.blocker_linked_spent_shannons)}</b> spent on customer requests</span>
      <span>{m.cost_per_confirmed_resolution_shannons ? <><b className="num">{money(whole(m.cost_per_confirmed_resolution_shannons))}</b> per sponsor-confirmed resolution</> : 'Cost per resolution appears once you confirm one'}</span>
      <span>Goal: <b>{milestone ?? 'not set'}</b></span></p>}
    {!m && <p className="notice">Metrics are unavailable right now.</p>}
    {rows.length === 0 ? <Empty spot="activity" title="No customer requests yet"><p>When a customer asks for help, the request appears here with every payment, the expert&apos;s answer and the result.</p><a className="btn primary" href="/app/organizer?tab=customers">Invite a customer</a></Empty> : <>
      <div className="chips" role="group" aria-label="Filter cases">{([['all', 'All'], ['review', 'To review'], ['confirmed', 'Confirmed'], ['open', 'Not confirmed']] as const).map(([k, l]) => <button key={k} className={'chip' + (filter === k ? ' on' : '')} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}</div>
      <div className="panel list" style={{padding: '4px 16px'}}>{shown.length === 0 ? <p className="muted" style={{padding: 16}}>Nothing in this view.</p> : shown.map(({b, r}) => <button type="button" className="item rowbtn" key={b.id} onClick={() => setOpenId(b.id)}>
        <span className={'sd ' + (r.sponsor === 'resolved' ? 'active' : b.assistance.length ? 'finished' : 'authorized')} aria-hidden="true" />
        <span className="grow"><b>{issueTitle(b.issue)}</b><small>{people.get(b.member_id ?? '') ?? 'Customer'} · {b.assistance.length} {b.assistance.length === 1 ? 'help' : 'helps'} · {r.customer ? (r.customer === 'resolved' ? 'says resolved' : 'says not resolved') : 'no answer yet'}</small></span>
        <span className="col" style={{alignItems: 'flex-end', gap: 2}}><span className="num">{money(String(spentOn(b)))}</span><small className={r.sponsor === 'resolved' ? 'good' : 'muted'}>{r.sponsor === 'resolved' ? 'You confirmed' : r.sponsor === 'unresolved' ? 'You: not resolved' : 'Your call'}</small></span></button>)}</div></>}
    <CaseSheet view={view} blocker={current} who={current ? people.get(current.member_id ?? '') ?? 'Customer' : ''} milestone={milestone} onClose={() => setOpenId('')} reload={reload} />
  </div>;
}
