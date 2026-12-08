import React, {useEffect, useMemo, useState} from 'react';
import {api} from '../api.js';
import {invitationCode} from '../consumer-routes.js';
import {Icon, Mark, Spot} from './art.js';
import {explain} from './explain.js';
import {invitePreview, type InvitePreview} from './activation.js';
import {HelpSheet, saveDraft} from './blocker.js';
import {Amount, Button, allowanceFor, base, listings, useApp, useAction} from './core.js';
import {ExpertRow} from './widgets.js';

const STEPS = [['edit', 'Describe the problem'], ['people', 'Pick an expert'], ['check', 'Get unstuck']] as const;

/** Invitation onboarding: understand the offer before accepting, then see exactly what was granted. */
export function Invite({token}: {token: string}) {
  const {data, views, run, refresh, go} = useApp();
  const [busy, act] = useAction(run);
  const [joined, setJoined] = useState<{communityId: string; programmeId: string; allowanceId?: string; blockerId?: string; issue?: string} | null>(null);
  const [error, setError] = useState('');
  const [help, setHelp] = useState(false);
  const valid = invitationCode.test(token ?? '');
  const asExpert = new URLSearchParams(location.search).get('as') === 'expert';
  const [pv, setPv] = useState<InvitePreview | null>();
  useEffect(() => { if (valid) void invitePreview(token).then(setPv); }, [token, valid]);

  const view = joined && views.find(v => v.community.id === joined.communityId && v.programme.id === joined.programmeId);
  const shared = joined ? data?.activation[joined.programmeId]?.allowances[0] : undefined;
  const scoped = useMemo(() => view ? listings([view], data!).filter(l => !l.fixture &&
    (shared?.return_url ? allowanceFor(data!, l.offer).covers : l.offer.kind !== 'resource')) : [], [view, data, shared?.return_url]);
  const goal = joined ? data?.activation[joined.programmeId]?.milestone?.definition : undefined;
  const left = shared ? BigInt(shared.remaining) : view ? view.offers.reduce((s, o) => { const a = allowanceFor(data!, o).left; return a > s ? a : s; }, 0n) : 0n;

  const accept = () => act(async () => {
    setError('');
    try {
      const r = await api<{communityId: string; programmeId: string; allowanceId?: string; blockerId?: string; issue?: string}>('/invitations/' + token + '/join', 'POST', {});
      if (r.blockerId && r.issue) saveDraft({blockerId: r.blockerId, programmeId: r.programmeId, issue: r.issue, ticket: ''});
      await refresh(); setJoined(r);
    } catch (e) { setError(explain((e as Error).message) || 'This invitation could not be used.'); }
  });

  if (!valid || error) return <div className="page narrow"><div className="invite-card"><Spot name={error ? 'error' : 'offline'} />
    <h1>{valid ? 'We could not use this invitation' : 'This link is not valid'}</h1>
    <p className="muted">{valid ? error : 'It may be incomplete. Ask your sponsor to send it again.'}</p>
    <div className="row wrap" style={{justifyContent: 'center'}}>{valid && !/not valid|already have/.test(error) && <Button tone="primary" busy={busy} onClick={() => void accept()}>Try again</Button>}<a className="btn soft" href="/app">Go home</a></div></div></div>;

  if (joined && asExpert) return <div className="page narrow"><div className="invite-card"><Spot name="success" />
    <span className="eyebrow">You're in</span><h1>{view?.community.name ?? 'This campaign'} invited you as an expert</h1>
    <p className="muted">Set up your expert profile, then publish a service. {view?.community.name ?? 'The sponsor'} reviews it and, once approved, customers can use it and the sponsor pays you directly.</p>
    <div className="row wrap" style={{justifyContent: 'center'}}><a className="btn primary" href="/app/provider">Set up my expert profile</a><a className="btn soft" href="/app">Not now</a></div></div></div>;

  if (joined) return <div className="page"><div className="arrive">
    <div className="arrive-main"><span className="eyebrow">You're in</span>
      <h1>{view?.community.name ?? 'Sponsored help'}</h1>
      {joined.issue && <figure className="problem-quote"><figcaption className="eyebrow">Your problem, sent from {shared?.return_url ? new URL(shared.return_url).hostname : 'the product'}</figcaption><blockquote>{joined.issue}</blockquote></figure>}
      {left > 0n ? <div className="pass big"><span className="mark"><Mark size={30} /></span><span className="eyebrow" style={{color: 'inherit', opacity: .75}}>Sponsored for you</span><Amount value={String(left)} className="" /><p>{shared ? 'Shared across every expert here, until ' + new Date(shared.expires_at).toLocaleDateString(undefined, {month: 'short', day: 'numeric'}) + '. Your sponsor pays the expert.' : 'Your sponsor pays the expert. You pay nothing.'}</p></div>
        : <div className="pass pending"><span className="mark"><Mark size={30} /></span><span className="display" style={{fontSize: '1.6rem'}}>Access is being set up</span><p>Your sponsor hasn't released your allowance yet. It appears here and on Home the moment it does.</p></div>}
      {goal && <p className="small muted" style={{maxWidth: '46ch'}}>Your sponsor wants you to get to: <b>{goal}</b></p>}
      <div className="row wrap">
        {left > 0n && scoped.some(l => l.offer.kind !== 'resource') && <Button tone="primary" onClick={() => setHelp(true)}><Icon name="live" size={18} fill={false} />Get help now</Button>}
        <Button tone="line" onClick={() => go(view ? base(view) : '/app')}>Look around</Button></div>
      {shared?.return_url && <p><a className="link" href={shared.return_url} rel="noreferrer">Back to {new URL(shared.return_url).hostname} when you are done</a></p>}
    </div>
    <div className="arrive-side"><h2>{shared?.return_url ? 'Sponsored services' : 'Experts you can use'}</h2>{scoped.length === 0 ? <p className="muted">{shared?.return_url ? 'No services are available under this allowance.' : 'Your sponsor is still approving experts.'}</p> : <div className="experts one">{scoped.map((l, i) => <ExpertRow key={l.key} l={l} data={data!} i={i} />)}</div>}</div>
    <HelpSheet open={help} onClose={() => setHelp(false)} />
  </div></div>;

  if (asExpert) return <div className="page narrow"><div className="invite-card"><Spot name="community" />
    <span className="eyebrow">Expert invitation</span><h1>You are invited to help customers get unstuck</h1>
    <p className="muted">Accept to join the campaign. You then publish a service, the sponsor approves it, and you are paid directly for delivered work.</p>
    <Button tone="primary" busy={busy} onClick={() => void accept()}>{busy ? 'Opening…' : 'Accept invitation'}</Button></div></div>;

  return <div className="page"><div className="invite-hero">
    <div><span className="eyebrow">Sponsored access</span><h1>{pv ? pv.sponsor_name + ' set aside expert help for you.' : 'Someone set aside expert help for you.'}</h1>
      <p className="lede">{pv?.milestone_definition ? <>The goal: <b>{pv.milestone_definition}</b>. </> : ''}Your sponsor pays. You pick the expert, set the limit and stop any time.</p>
      <ol className="steps3">{STEPS.map(([icon, t], i) => <li key={t} style={{['--i' as string]: i}}><span><Icon name={icon} size={20} fill={false} /></span>{t}</li>)}</ol>
      <Button tone="primary" busy={busy} onClick={() => void accept()}>{busy ? 'Opening…' : 'Accept sponsored access'}</Button></div>
    <div className="pass big" aria-hidden="true"><span className="mark"><Mark size={30} /></span><span className="eyebrow" style={{color: 'inherit', opacity: .75}}>Your sponsored access</span>{pv ? <><Amount value={pv.spending_limit} className="" /><p>for {pv.programme_name}. Until {new Date(pv.allowance_expires_at).toLocaleDateString(undefined, {month: 'short', day: 'numeric'})} once you accept.</p></> : <><span className="display" style={{fontSize: '2.4rem'}}>Ready for you</span><p>Revealed once you accept</p></>}</div>
  </div></div>;
}
