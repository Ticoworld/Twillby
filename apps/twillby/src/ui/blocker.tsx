import React, {useMemo, useState} from 'react';
import {Icon} from './art.js';
import {activationApi, ISSUE_MAX, TICKET_MAX, benefitIssue, resolution, issueTitle, type Blocker} from './activation.js';
import {Button, Empty, Sheet, listings, sponsoredFor, servicePath, useApp} from './core.js';
import {ExpertRow, presenceRank} from './widgets.js';

/** What a customer tells an expert before asking for help. The server stores `issue` and an optional ticket reference as one blocker. */
export type Draft = {issue: string; ticket: string; blockerId?: string; programmeId?: string};
const KEY = 'twillby:blocker-draft';
export const emptyDraft = (): Draft => ({issue: '', ticket: ''});
export const loadDraft = (): Draft | null => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { return null; } };
export const saveDraft = (b: Draft | null) => { try { b ? sessionStorage.setItem(KEY, JSON.stringify(b)) : sessionStorage.removeItem(KEY); } catch { /* private mode */ } };
export const draftReady = (b: Draft) => b.issue.trim().length >= 10;

/** Create the blocker once per programme; a retry after a failed payment step reuses it instead of filing a duplicate. */
export async function ensureBlocker(programmeId: string, draft: Draft) {
  if (draft.blockerId && draft.programmeId === programmeId) return draft.blockerId;
  const created = await activationApi.createBlocker(programmeId, draft.issue.trim(), draft.ticket.trim() || undefined);
  saveDraft({...draft, blockerId: created.id, programmeId});
  return created.id;
}

export function BlockerForm({value, onChange}: {value: Draft; onChange: (b: Draft) => void}) {
  const set = (p: Partial<Draft>) => onChange({...value, ...p, blockerId: undefined, programmeId: undefined});
  return <div className="col" style={{gap: 16}}>
    <label className="field">What is blocking you?
      <textarea rows={5} value={value.issue} onChange={e => set({issue: e.target.value})} maxLength={ISSUE_MAX} autoFocus
        placeholder="What you tried to do, what you expected, and what happens instead" />
      <small>{value.issue.trim().length < 10 ? 'A sentence or two is enough.' : 'The expert sees exactly this.'}</small></label>
    <label className="field"><span>Ticket or reference <i className="faint" style={{fontStyle: 'normal'}}>(optional)</i></span>
      <input value={value.ticket} onChange={e => set({ticket: e.target.value})} maxLength={TICKET_MAX} placeholder="e.g. SUP-1042" /></label>
    <p className="secret-note"><Icon name="lock" size={16} fill={false} />Never paste keys, passwords or tokens. Describe the problem or share a minimal example.</p>
  </div>;
}

/** The problem as the expert and the customer both read it. */
export function BlockerCard({issue, ticket, who}: {issue: string; ticket?: string | null; who?: string}) {
  const benefit = benefitIssue(issue, !!who);
  return <div className="panel brief">{(benefit?.label || ticket) && <div className="row between wrap"><b>{benefit?.label}</b>{ticket && <span className="tag">{ticket}</span>}</div>}
    {benefit ? <p style={{whiteSpace: 'pre-line', margin: 0}}>{benefit.text}</p> : (() => { const [first, ...rest] = issue.split('\n'); return <><b>{first}</b>{rest.join('\n').trim() && <p className="muted" style={{whiteSpace: 'pre-line', margin: '4px 0 0'}}>{rest.join('\n').trim()}</p>}</>; })()}</div>;
}

/** Open = the customer has not reported it resolved and the sponsor has not confirmed it. */
export const isOpen = (b: Blocker) => { const r = resolution(b); return r.customer !== 'resolved' && r.sponsor !== 'resolved'; };

/** Choose between filing a new problem or continuing one that is still open. */
export function Continue({open, value, onPick}: {open: Blocker[]; value?: string; onPick: (id: string | undefined) => void}) {
  if (!open.length) return null;
  return <div className="field"><span>Same problem as before?</span>
    <div className="col" style={{gap: 8}} role="radiogroup" aria-label="Problem">
      {open.slice(0, 3).map(b => <label key={b.id} className={'pick' + (value === b.id ? ' on' : '')}><input type="radio" name="problem" checked={value === b.id} onChange={() => onPick(b.id)} />
        <span className="grow"><b>{issueTitle(b.issue)}</b><small>{b.assistance.length ? b.assistance.length + (b.assistance.length === 1 ? ' help so far' : ' helps so far') : 'No help yet'}</small></span></label>)}
      <label className={'pick' + (!value ? ' on' : '')}><input type="radio" name="problem" checked={!value} onChange={() => onPick(undefined)} /><span className="grow"><b>Something new</b></span></label></div></div>;
}

/** "Get live help": describe the problem first, then pick who can help. The problem travels with the request. */
export function HelpSheet({open, onClose, initial = 'brief'}: {open: boolean; onClose: () => void; initial?: 'brief' | 'expert'}) {
  const {data, views, go, member} = useApp();
  const d = data!;
  const [step, setStep] = useState<'brief' | 'expert'>(initial);
  const [b, setB] = useState<Draft>(() => loadDraft() ?? emptyDraft());
  const all = useMemo(() => listings(views, d, member.id).filter(l => !l.fixture), [views, d, member.id]);
  // Online experts first, then whoever the business pays for.
  const sessions = useMemo(() => all.filter(l => l.offer.kind !== 'resource').sort((x, y) =>
    presenceRank(x.offer) - presenceRank(y.offer) || Number(sponsoredFor(d, y.offer)) - Number(sponsoredFor(d, x.offer))), [all, d]);
  const guides = useMemo(() => all.filter(l => l.offer.kind === 'resource' && l.offer.available !== false).sort((x, y) => Number(sponsoredFor(d, y.offer)) - Number(sponsoredFor(d, x.offer))).slice(0, 3), [all, d]);
  const nobodyOnline = !sessions.some(l => l.offer.host_presence === 'online');
  return <Sheet open={open} onClose={onClose} title={step === 'brief' ? 'What are you stuck on?' : 'Who should help?'}>
    {step === 'brief' ? <>
      <BlockerForm value={b} onChange={v => { setB(v); saveDraft(v); }} />
      <Button tone="primary" block disabled={!draftReady(b)} onClick={() => { saveDraft(b); setStep('expert'); }}>Choose an expert</Button></> : <>
      {nobodyOnline && guides.length > 0 && <div className="panel col" style={{gap: 8}} role="status">
        <b>{sessions.length ? 'No expert is online right now' : 'No live expert for this yet'}</b>
        <span className="muted small">A guide can unblock you now. Your description is saved, so you can still ask an expert below.</span>
        <div className="experts one">{guides.map((l, i) => <button key={l.key} type="button" className="expert-btn" onClick={() => { onClose(); go(servicePath(l.view, l.offer.id)); }}><ExpertRow l={l} data={d} i={i} as="div" /></button>)}</div></div>}
      {sessions.length === 0 ? (guides.length ? null : <Empty spot="search" title="No experts available" />) : <div className="experts one">{sessions.map((l, i) => <button key={l.key} type="button" className="expert-btn" onClick={() => { onClose(); go(servicePath(l.view, l.offer.id)); }}><ExpertRow l={l} data={d} i={i} as="div" /></button>)}</div>}
      <button className="link" onClick={() => setStep('brief')}>Edit my description</button></>}
  </Sheet>;
}
