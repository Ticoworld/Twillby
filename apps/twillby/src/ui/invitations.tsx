import React, {useEffect, useRef, useState} from 'react';
import {Status, Table} from './kit.js';
import {api} from '../api.js';
import {CKB, parseUnits, type Asset} from '../asset.js';
import {useAssetMoney} from './assets.js';
import type {Activation, ActivationAllowance, ActivationInvitation, ProgrammeView} from '../consumer-data.js';
import {Icon} from './art.js';
import {MILESTONE_MAX, activationApi, explain, inDays} from './activation.js';
import {sessionRate} from './terms.js';
import {Button, Empty, ErrorPanel, Sheet, Skeletons, kindInfo, useApp, useAction, useFetch} from './core.js';

export const INVITE_DAYS = [1, 3, 7] as const;
export const ALLOW_DAYS = [7, 14, 30, 60] as const;
const short = (iso: string) => new Date(iso).toLocaleDateString(undefined, {month: 'short', day: 'numeric'});

export type Terms = {limit: string; inviteDays: number; allowDays: number; offers: string[]; caps: Record<string, string>; recipient: string};
export const blankTerms = (): Terms => ({limit: '', inviteDays: 7, allowDays: 14, offers: [], caps: {}, recipient: ''});
/** Defaults chosen in the wizard, kept on this device only to pre-fill the first invitation. The server never sees them. */
const DEF = (programme: string) => 'twillby:invite-defaults:' + programme;
export const saveTermsDefaults = (programme: string, t: Terms) => { try { localStorage.setItem(DEF(programme), JSON.stringify({limit: t.limit, inviteDays: t.inviteDays, allowDays: t.allowDays})); } catch { /* private mode */ } };
export const loadTermsDefaults = (programme: string): Terms => { try { return {...blankTerms(), ...JSON.parse(localStorage.getItem(DEF(programme)) || '{}')}; } catch { return blankTerms(); } };

/** Why these terms cannot be sent yet, in one sentence; empty when they can. Amounts are compared as exact base units of the campaign's asset. */
export function termsProblem(t: Terms, headroom?: bigint, asset: Asset = CKB) {
  const units = (v: string) => { try { return BigInt(parseUnits(v, asset)); } catch { return null; } };
  if (!t.limit.trim()) return 'Set how much each customer can use.';
  const limit = units(t.limit);
  if (limit === null) return 'Enter the amount as a ' + asset.symbol + ' amount above zero, with up to ' + asset.decimals + ' decimal places.';
  if (t.offers.length === 0) return 'Choose at least one expert.';
  if (t.allowDays < t.inviteDays) return 'The funding must last at least as long as the invitation.';
  for (const id of t.offers) { const c = t.caps[id]; if (!c) continue; const cap = units(c); if (cap === null) return 'An expert limit must be a positive amount.'; if (cap > limit) return 'An expert limit is higher than the amount for this customer.'; }
  if (headroom !== undefined && limit > headroom) return 'That is more than the campaign budget has left.';
  return '';
}

/** Funded, restricted invitation: the allowance, its expiry and the approved services are all enforced by the server. */
export const issueInvite = (programmeId: string, t: Terms, asset: Asset = CKB) => activationApi.invite(programmeId, {
  spendingLimit: parseUnits(t.limit, asset), expiresAt: inDays(t.inviteDays), allowanceExpiresAt: inDays(t.allowDays),
  ...(t.recipient ? {recipientId: t.recipient} : {}),
  offers: t.offers.map(offerId => ({offerId, ...(t.caps[offerId] ? {spendingLimit: parseUnits(t.caps[offerId], asset)} : {})})),
});
export const joinUrl = (token: string) => new URL('/app/join/' + token, location.origin).href;

export function LinkOut({url, expiresAt}: {url: string; expiresAt?: string}) {
  const {toast} = useApp();
  return <div className="panel invite-out"><b>Send this private link to your customer</b>
    <div className="row"><input className="input" readOnly value={url} onFocus={e => e.currentTarget.select()} aria-label="Invitation link" />
      <Button tone="primary" small onClick={() => { void navigator.clipboard?.writeText(url); toast('Link copied'); }}><Icon name="copy" size={16} fill={false} />Copy</Button></div>
    <small className="muted">This is the only time the link is shown. Whoever signs in with it gets the allowance{expiresAt ? ' until ' + short(expiresAt) : ''}.</small></div>;
}

/** The fields shared by the wizard and the organizer's invitation sheet. Services lead; optional per-service caps stay folded away. */
export function TermsFields({t, set, view, people}: {t: Terms; set: (p: Partial<Terms>) => void; view: ProgrammeView; people?: {id: string; display_name: string}[]}) {
  const live = view.offers.filter(o => o.state === 'published' && !/test/i.test(o.title));
  const toggle = (id: string) => set({offers: t.offers.includes(id) ? t.offers.filter(x => x !== id) : [...t.offers, id]});
  const money = useAssetMoney(view.programme.settlementAssetId), symbol = money.asset?.symbol ?? '';
  const fee = 0n;
  const priced = live.filter(o => t.offers.includes(o.id)).map(o => BigInt(o.rateUnits ?? o.rate_shannons) + fee);
  const suggest = priced.length ? priced.reduce((x, y) => x + y, 0n) : 0n;
  const suggestText = suggest > 0n && money.asset ? money.exact(String(suggest)).replace(' ' + symbol, '').replace(/,/g, '') : '';
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || live.length === 0) return; seeded.current = true;
    if (t.offers.length === 0) set({offers: live.map(o => o.id)});
  }, [live.length]);
  const caps = t.offers.some(id => t.caps[id]);
  return <div className="col" style={{gap: 18}}>
    <div className="field"><span>What they can get help with</span>
      {live.length === 0 ? <p className="notice">Approve an expert first. Approved services appear here.</p> : <div className="picks">{live.map(o => { const on = t.offers.includes(o.id); return <label key={o.id} className={'pick' + (on ? ' on' : '')}><input type="checkbox" checked={on} onChange={() => toggle(o.id)} />
        <span className="dot"><Icon name={kindInfo[o.kind].icon} size={20} /></span><span className="grow"><b>{o.title}</b><small>{kindInfo[o.kind].label} · {money(o.rateUnits ?? o.rate_shannons)}{o.kind === 'session' ? ' ' + sessionRate(o.unit_seconds) : ''} · {o.host}</small></span></label>; })}</div>}</div>
    <label className="field">Amount for this customer<span className="unit"><input value={t.limit} onChange={e => set({limit: e.target.value})} inputMode="decimal" placeholder={suggestText || 'e.g. 20'} autoFocus /><i>{symbol}</i></span>
      <small>{suggestText ? <>The selected services cost {suggestText} {symbol} in total. <button type="button" className="link" onClick={() => set({limit: suggestText})}>Use {suggestText} {symbol}</button>. </> : ''}Shared across every service above. Whatever is not used stays in your budget.</small></label>
    <div className="two">
      <label className="field">Invitation link is valid for<select value={t.inviteDays} onChange={e => { const inviteDays = Number(e.target.value); set({inviteDays, allowDays: Math.max(t.allowDays, inviteDays)}); }}>{INVITE_DAYS.map(n => <option key={n} value={n}>{n} {n === 1 ? 'day' : 'days'} to accept</option>)}</select></label>
      <label className="field">Can be used for<select value={t.allowDays} onChange={e => set({allowDays: Number(e.target.value)})}>{ALLOW_DAYS.filter(n => n >= t.inviteDays).map(n => <option key={n} value={n}>{n} days after accepting</option>)}</select></label></div>
    <details className="more" open={caps || undefined}><summary>Limit how much one service can use (optional)</summary>
      <div className="col" style={{gap: 10, marginTop: 10}}>{live.filter(o => t.offers.includes(o.id)).map(o => <label key={o.id} className="field">{o.title}<span className="unit"><input aria-label={'Limit for ' + o.title} value={t.caps[o.id] ?? ''} onChange={e => set({caps: {...t.caps, [o.id]: e.target.value}})} inputMode="decimal" placeholder="No separate limit" /><i>{symbol}</i></span></label>)}</div></details>
    {people && <label className="field">Who can use it<select value={t.recipient} onChange={e => set({recipient: e.target.value})}><option value="">Anyone with the link (single use)</option>{people.map(p => <option key={p.id} value={p.id}>{p.display_name}</option>)}</select></label>}
  </div>;
}

/** Organizer: create a sponsored invitation. */
export function InviteSheet({view, open, onClose, milestone, onIssued}: {view: ProgrammeView; open: boolean; onClose: () => void; milestone: boolean; onIssued: () => void}) {
  const {run} = useApp();
  const [busy, act] = useAction(run);
  const [t, setT] = useState<Terms>(() => loadTermsDefaults(view.programme.id));
  const [out, setOut] = useState<{url: string; expiresAt: string} | null>(null);
  const people = useFetch(() => api<{id: string; display_name: string}[]>('/communities/' + view.community.id + '/members'), [view.community.id]);
  const money = useAssetMoney(view.programme.settlementAssetId), asset = money.asset;
  const problem = asset ? termsProblem(t, undefined, asset) : 'This campaign pays in a currency Twillby does not recognise.';
  const close = () => { setOut(null); setT(loadTermsDefaults(view.programme.id)); onClose(); };
  return <Sheet open={open} onClose={close} title={out ? 'Invitation ready' : 'Invite a customer'}>
    {out ? <><p className="muted" style={{margin: 0}}>{asset ? money(parseUnits(t.limit, asset)) : ''} for {t.offers.length} {t.offers.length === 1 ? 'service' : 'services'}. The link works once and expires in {t.inviteDays} {t.inviteDays === 1 ? 'day' : 'days'}; the allowance lasts {t.allowDays} days after it is accepted.</p><LinkOut url={out.url} expiresAt={out.expiresAt} /><Button tone="line" onClick={close}>Done</Button></> :
      !milestone ? <p className="notice warn"><Icon name="alert" size={20} /><span>Set the activation goal first. Customers describe their problems against it.</span></p> :
      <form className="form" onSubmit={e => { e.preventDefault(); if (problem) return; void act(async () => { const r = await issueInvite(view.programme.id, t, asset); setOut({url: joinUrl(r.token), expiresAt: r.allowanceExpiresAt}); onIssued(); }); }}>
        <TermsFields t={t} set={p => setT(v => ({...v, ...p}))} view={view} people={(people.value ?? []).filter(p => p.id)} />
        {problem && t.limit && <p className="small muted" role="status">{problem}</p>}
        <Button tone="primary" block busy={busy} disabled={!!problem}>{busy ? 'Creating…' : 'Create invitation'}</Button></form>}
  </Sheet>;
}

/** Whether an allowance can still be used, in words. */
const allowanceState = (a: ActivationAllowance) => a.revoked_at ? 'Withdrawn' : Date.parse(a.expires_at) <= Date.now() ? 'Expired' : 'Active';
const inviteState = (i: ActivationInvitation) => i.revoked_at ? 'Revoked' : i.used_by ? 'Used' : Date.parse(i.expires_at) <= Date.now() ? 'Expired' : 'Awaiting acceptance';

/** Organizer: canonical customer allowances and the invitations that created them. */
export function Recipients({view}: {view: ProgrammeView}) {
  const {run, refresh, toast} = useApp();
  const money = useAssetMoney(view.programme.settlementAssetId), asset = money.asset, symbol = asset?.symbol ?? '';
  const [busy, act] = useAction(run);
  const [invite, setInvite] = useState(false);
  const [confirm, setConfirm] = useState<string>('');
  const a = useFetch(() => api<Activation>('/commerce/programmes/' + view.programme.id + '/activation'), [view.programme.id], 8000);
  const people = useFetch(() => api<{id: string; display_name: string}[]>('/communities/' + view.community.id + '/members'), [view.community.id]);
  const name = (id: string | null, given?: string | null) => given || (id && people.value?.find(p => p.id === id)?.display_name) || 'A customer';
  const [adj, setAdj] = useState<{id: string; kind: 'top_up' | 'renew'; key: string} | null>(null);
  const [adjAmount, setAdjAmount] = useState('');
  const [adjDays, setAdjDays] = useState(14);
  const [adjError, setAdjError] = useState('');
  const openAdjust = (id: string, kind: 'top_up' | 'renew') => { setAdj({id, kind, key: crypto.randomUUID()}); setAdjAmount(''); setAdjError(''); setConfirm(''); };
  const submitAdjust = () => act(async () => {
    if (!adj) return; setAdjError('');
    try {
      if (!asset) throw Error('This campaign pays in a currency Twillby does not recognise.');
      const amount = parseUnits(adjAmount.trim(), asset);
      await activationApi.adjust(adj.id, {kind: adj.kind, amount, key: adj.key, ...(adj.kind === 'renew' ? {expiresAt: inDays(adjDays)} : {})});
      setAdj(null); await a.reload(); await refresh(); toast(adj.kind === 'top_up' ? 'Budget added' : 'Funding renewed');
    } catch (e) { setAdjError(explain((e as Error).message) || (e as Error).message); }
  });
  // Services approved after a customer joined. Adding one lets the customer use it from the same funding.
  const missing = (al: Activation['allowances'][number]) => view.offers.filter(o => o.state === 'published' && o.host_id !== al.member_id && !al.offers.some(x => x.offer_id === o.id && !x.revoked_at));
  if (a.loading && !a.value) return <Skeletons rows={3} h={84} />;
  if (a.error && !a.value) return <ErrorPanel message="Customers could not be loaded right now." retry={() => void a.reload()} />;
  const act1 = a.value!;
  const waiting = (act1.invitations ?? []).filter(i => !i.used_by);
  return <div className="col" style={{gap: 18}}>
    <div className="wsb-h"><h2>Customers</h2><Button tone="primary" small onClick={() => setInvite(true)} disabled={view.programme.status !== 'published'}><Icon name="plus" size={16} fill={false} />Invite a customer</Button></div>
    {view.programme.status !== 'published' && <p className="notice">Activate the campaign to invite customers.</p>}
    {act1.allowances.length === 0 ? (waiting.length ? <p className="muted" style={{margin: 0}}>No one has accepted yet. Customers appear here once they sign in with an invitation.</p> : <Empty spot="activity" title="No customers yet"><p>Each invitation gives one customer an amount of sponsored help.</p><Button tone="primary" onClick={() => setInvite(true)} disabled={view.programme.status !== 'published'}>Invite a customer</Button></Empty>) :
      <Table label="Customers" head={['Customer', 'Status', 'Left to use', 'Until', '']}>{act1.allowances.map(al => { const limit = BigInt(al.spending_limit); const used = BigInt(al.spent), held = BigInt(al.reserved); const st = allowanceState(al); const experts = al.offers.filter(o => !o.revoked_at).length;
        return <React.Fragment key={al.id}><tr>
          <td><b>{name(al.member_id, al.member_display_name)}</b><small>{experts} {experts === 1 ? 'expert' : 'experts'}</small></td>
          <td data-l="Status"><Status tone={st === 'Active' ? 'good' : st === 'Expired' ? 'wait' : 'off'}>{st}</Status></td>
          <td data-l="Left to use" className="num">{st === 'Active' ? money(al.remaining) + ' of ' + money(al.spending_limit) : money(al.spent) + ' spent'}
            <span className="bar mini" aria-hidden="true"><i style={{width: (limit > 0n ? Number(used * 100n / limit) : 0) + '%', background: 'var(--mint)'}} /><i style={{width: (limit > 0n ? Number(held * 100n / limit) : 0) + '%', background: 'var(--sun)'}} /></span></td>
          <td data-l="Until" className="num">{short(al.expires_at)}</td>
          <td><div className="actions">
              {st === 'Active' && <Button tone="soft" small onClick={() => openAdjust(al.id, 'top_up')}>Add budget</Button>}
              {st === 'Expired' && <Button tone="soft" small onClick={() => openAdjust(al.id, 'renew')}>Renew</Button>}
              {st === 'Active' && confirm !== al.id && <Button tone="line" small onClick={() => setConfirm(al.id)}>Stop this funding</Button>}
          </div></td></tr>
          {(adj?.id === al.id || (st === 'Active' && confirm === al.id)) && <tr className="extra"><td colSpan={5}>
            {adj?.id === al.id ? <form className="row wrap" style={{gap: 8, width: '100%'}} onSubmit={e => { e.preventDefault(); void submitAdjust(); }}>
              <label className="field" style={{flex: '1 1 140px', margin: 0}}>{adj.kind === 'top_up' ? 'Add (' + symbol + ')' : 'New amount (' + symbol + ')'}<input inputMode="decimal" value={adjAmount} onChange={e => setAdjAmount(e.target.value)} placeholder="0.00001" autoFocus /></label>
              {adj.kind === 'renew' && <label className="field" style={{flex: '0 1 120px', margin: 0}}>Valid for<select value={adjDays} onChange={e => setAdjDays(Number(e.target.value))}>{[7, 14, 30].map(d => <option key={d} value={d}>{d} days</option>)}</select></label>}
              <Button busy={busy} tone="primary" small disabled={!adjAmount.trim()}>{adj.kind === 'top_up' ? 'Add budget' : 'Renew'}</Button><Button type="button" tone="line" small onClick={() => setAdj(null)}>Cancel</Button>
              {adjError && <p className="notice bad" role="alert" style={{flexBasis: '100%', margin: 0}}>{adjError}</p>}</form>
              : <div className="row wrap" style={{gap: 8}}><span className="small muted">Stops new charges. Payments already under way finish first.</span><Button tone="danger" small busy={busy} onClick={() => void act(async () => { await activationApi.revokeAllowance(al.id); setConfirm(''); await a.reload(); await refresh(); toast('Allowance withdrawn'); })}>Stop this funding</Button><Button tone="line" small onClick={() => setConfirm('')}>Keep</Button></div>}
          </td></tr>}
          {st === 'Active' && missing(al).length > 0 && <tr className="extra"><td colSpan={5}><div className="row wrap" style={{gap: 8, alignItems: 'center'}}>
            <span className="small muted">Not covered yet:</span>
            {missing(al).map(o => <Button key={o.id} tone="soft" small busy={busy} onClick={() => void act(async () => { await activationApi.addOffer(al.id, o.id); await a.reload(); await refresh(); toast(o.title + ' added for ' + name(al.member_id, al.member_display_name)); })}><Icon name="plus" size={14} fill={false} />{o.title}</Button>)}
          </div></td></tr>}
        </React.Fragment>; })}</Table>}
    {waiting.length > 0 && <section className="wsb"><div className="wsb-h"><h2>Invitations</h2></div><Table label="Invitations" head={['For', 'Allowance', 'Status', 'Expires', '']}>{waiting.map(i => { const st = inviteState(i); return <tr key={i.id}>
      <td><b>{i.recipient_id ? name(i.recipient_id) : 'Anyone with the link'}</b></td>
      <td data-l="Allowance" className="num">{money(i.spending_limit)}</td>
      <td data-l="Status"><Status tone={st === 'Awaiting acceptance' ? 'wait' : 'off'}>{st}</Status></td>
      <td data-l="Expires" className="num">{st === 'Awaiting acceptance' ? short(i.expires_at) : '—'}</td>
      <td><div className="actions">{st === 'Awaiting acceptance' && <Button tone="line" small busy={busy} onClick={() => void act(async () => { await activationApi.revokeInvitation(i.id); await a.reload(); toast('Invitation revoked'); })}>Revoke</Button>}</div></td></tr>; })}</Table></section>}
    <InviteSheet view={view} open={invite} onClose={() => setInvite(false)} milestone={!!act1.milestone} onIssued={() => void a.reload()} />
  </div>;
}

/** Organizer: the one sentence that defines "activated". Applies to problems filed after it changes. */
export function GoalPanel({programmeId, milestone, reload}: {programmeId: string; milestone: string | null; reload: () => Promise<unknown>}) {
  const {run, toast} = useApp();
  const [busy, act] = useAction(run);
  const [edit, setEdit] = useState(!milestone);
  const [text, setText] = useState(milestone ?? '');
  const touched = useRef(false);
  // The goal arrives after first render. Show it as saved unless the founder has already started typing.
  useEffect(() => { if (milestone && !touched.current) { setText(milestone); setEdit(false); } }, [milestone]);
  const ok = text.trim().length >= 5 && text.trim() !== (milestone ?? '');
  return <div className="panel col"><h2>Goal</h2>
    {!edit && milestone ? <><p style={{margin: 0, whiteSpace: 'pre-line'}}>{milestone}</p><div><Button tone="line" small onClick={() => setEdit(true)}>Change</Button></div><small className="muted">Changes apply to problems filed from now on.</small></> :
      <form className="form" onSubmit={e => { e.preventDefault(); if (!ok) return; void act(async () => { await activationApi.defineMilestone(programmeId, text.trim()); await reload(); setEdit(false); toast('Goal saved'); }); }}>
        <label className="field">What should the customer achieve?<textarea rows={3} value={text} onChange={e => { touched.current = true; setText(e.target.value); }} maxLength={MILESTONE_MAX} placeholder="e.g. A successful first API request in production" /><small>Finishing a session does not count. This result does.</small></label>
        <div className="row"><Button tone="primary" busy={busy} disabled={!ok}>{busy ? 'Saving…' : 'Save goal'}</Button>{milestone && <Button type="button" tone="line" onClick={() => { setText(milestone); setEdit(false); }}>Cancel</Button>}</div></form>}
  </div>;
}
