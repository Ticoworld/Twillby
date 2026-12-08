import React, {useMemo, useState} from 'react';
import {Icon} from './art.js';
import {Button, Empty, Sheet, listings, sponsoredFor, servicePath, useApp} from './core.js';
import {ExpertRow} from './widgets.js';

/** What a recipient tells an expert before asking for help. Stored as a draft until it is sent with the request. */
export type Blocker = {area: string; title: string; detail: string; tried: string; urgency: string};
export const AREAS = ['Sign-in', 'API keys', 'Deploy', 'Webhooks', 'Integration', 'Something else'] as const;
export const URGENCY = ['Blocking launch', 'Blocking work', 'Can wait'] as const;
const KEY = 'twillby:blocker-draft';
export const emptyBlocker = (): Blocker => ({area: '', title: '', detail: '', tried: '', urgency: 'Blocking work'});
export const loadDraft = (): Blocker | null => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { return null; } };
export const saveDraft = (b: Blocker | null) => { try { b ? sessionStorage.setItem(KEY, JSON.stringify(b)) : sessionStorage.removeItem(KEY); } catch { /* private mode */ } };
export const blockerReady = (b: Blocker) => b.area !== '' && b.title.trim().length >= 4 && b.detail.trim().length >= 10;

export function BlockerForm({value, onChange}: {value: Blocker; onChange: (b: Blocker) => void}) {
  const set = (p: Partial<Blocker>) => onChange({...value, ...p});
  return <div className="col" style={{gap: 16}}>
    <div className="field"><span>Where are you stuck?</span><div className="chips" role="group" aria-label="Area">{AREAS.map(a => <button key={a} type="button" className={'chip' + (value.area === a ? ' on' : '')} aria-pressed={value.area === a} onClick={() => set({area: a})}>{a}</button>)}</div></div>
    <label className="field">In one line<input value={value.title} onChange={e => set({title: e.target.value})} maxLength={120} placeholder="e.g. Sign-in loops back to the login page" /></label>
    <label className="field">What happens<textarea rows={3} value={value.detail} onChange={e => set({detail: e.target.value})} maxLength={2000} placeholder="What you expected, and what you see instead" /></label>
    <label className="field">What you already tried<textarea rows={2} value={value.tried} onChange={e => set({tried: e.target.value})} maxLength={1000} /></label>
    <div className="field"><span>How urgent</span><div className="chips" role="group" aria-label="Urgency">{URGENCY.map(u => <button key={u} type="button" className={'chip' + (value.urgency === u ? ' on' : '')} aria-pressed={value.urgency === u} onClick={() => set({urgency: u})}>{u}</button>)}</div></div>
    <p className="secret-note"><Icon name="lock" size={16} fill={false} />Never paste keys, passwords or tokens. Describe the problem or share a minimal example.</p>
  </div>;
}

/** The brief as the expert (and the recipient) read it later. */
export function BlockerCard({b, who}: {b: Blocker; who?: string}) {
  return <div className="panel brief"><div className="row between wrap"><span className="eyebrow">{who ?? 'Your brief'}</span><span className={'status ' + (b.urgency === 'Can wait' ? 'wait' : 'on')}>{b.urgency}</span></div>
    <h3>{b.title}</h3><p className="muted" style={{whiteSpace: 'pre-line'}}>{b.detail}</p>
    {b.tried && <p className="small"><b>Tried:</b> {b.tried}</p>}<span className="tag">{b.area}</span></div>;
}

/** "Get live help": describe the problem first, then pick who can help. The brief travels with the request. */
export function HelpSheet({open, onClose}: {open: boolean; onClose: () => void}) {
  const {data, views, go} = useApp();
  const d = data!;
  const [step, setStep] = useState<'brief' | 'expert'>('brief');
  const [b, setB] = useState<Blocker>(() => loadDraft() ?? emptyBlocker());
  const sessions = useMemo(() => listings(views, d).filter(l => !l.fixture && l.offer.kind !== 'resource').sort((x, y) => Number(sponsoredFor(d, y.offer)) - Number(sponsoredFor(d, x.offer))), [views, d]);
  return <Sheet open={open} onClose={onClose} title={step === 'brief' ? 'What are you stuck on?' : 'Who should help?'}>
    {step === 'brief' ? <>
      <BlockerForm value={b} onChange={v => { setB(v); saveDraft(v); }} />
      <Button tone="primary" block disabled={!blockerReady(b)} onClick={() => { saveDraft(b); setStep('expert'); }}>Choose an expert</Button></> : <>
      {sessions.length === 0 ? <Empty spot="search" title="No experts available" /> : <div className="experts one">{sessions.map((l, i) => <button key={l.key} type="button" className="expert-btn" onClick={() => { onClose(); go(servicePath(l.view, l.offer.id)); }}><ExpertRow l={l} data={d} i={i} as="div" /></button>)}</div>}
      <button className="link" onClick={() => setStep('brief')}>Edit my description</button></>}
  </Sheet>;
}
