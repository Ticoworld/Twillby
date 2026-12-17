import React, {useEffect, useMemo, useState} from 'react';
import {api} from '../api.js';
import {invitationCode} from '../consumer-routes.js';
import {Icon, Mark, Spot} from './art.js';
import {explain} from './explain.js';
import {invitePreview, type InvitePreview} from './activation.js';
import {BlockerForm, draftReady, emptyDraft, loadDraft, saveDraft, type Draft} from './blocker.js';
import {authorize} from './member-pages.js';
import {useAssets} from './assets.js';
import {Amount, Button, allowanceFor, base, kindInfo, listings, servicePath, useApp, useAction} from './core.js';
import {ExpertRow} from './widgets.js';

const STEPS = [['', 'Describe the problem'], ['', 'Pick an expert'], ['', 'Get unstuck']] as const;

/** Invitation onboarding: understand the offer before accepting, then see exactly what was granted. */
export function Invite({token}: {token: string}) {
  const {data, views, run, refresh, go, member} = useApp();
  const [busy, act] = useAction(run);
  const [joined, setJoined] = useState<{communityId: string; programmeId: string; allowanceId?: string; blockerId?: string; issue?: string} | null>(null);
  const [error, setError] = useState('');
  const valid = invitationCode.test(token ?? '');
  const asExpert = new URLSearchParams(location.search).get('as') === 'expert';
  const [pv, setPv] = useState<InvitePreview | null>();
  const {fmt} = useAssets();
  useEffect(() => { if (valid) void invitePreview(token).then(setPv); }, [token, valid]);

  const view = joined && views.find(v => v.community.id === joined.communityId && v.programme.id === joined.programmeId);
  const shared = joined ? data?.activation[joined.programmeId]?.allowances[0] : undefined;
  const scoped = useMemo(() => view ? listings([view], data!, member.id).filter(l => !l.fixture &&
    allowanceFor(data!, l.offer).covers) : [], [view, data, member.id, shared?.return_url]);
  const goal = joined ? data?.activation[joined.programmeId]?.milestone?.definition : undefined;
  const left = shared ? BigInt(shared.remaining) : view ? view.offers.reduce((s, o) => { const a = o.host_id === member.id ? 0n : allowanceFor(data!, o).left; return a > s ? a : s; }, 0n) : 0n;

  // Consent was given on the invitation page before sign-up; do not ask again after the account exists.
  const consented = (() => { try { return sessionStorage.getItem('twillby:invite-consent') === token; } catch { return false; } })();
  useEffect(() => { if (valid && consented && !joined && !error && !asExpert) { try { sessionStorage.removeItem('twillby:invite-consent'); } catch { /* private mode */ } void accept(); } }, [valid, consented]);
  const accept = () => act(async () => {
    setError('');
    try {
      const r = await api<{communityId: string; programmeId: string; allowanceId?: string; blockerId?: string; issue?: string}>('/invitations/' + token + '/join', 'POST', {});
      if (r.blockerId && r.issue) saveDraft({blockerId: r.blockerId, programmeId: r.programmeId, issue: r.issue, ticket: ''});
      await refresh(); setJoined(r);
    } catch (e) { setError(explain((e as Error).message, 'We couldn’t use this invitation. Try again or ask your sponsor for a new link.')); }
  });

  if (!valid || error) return <div className="page narrow"><div className="invite-card"><Spot name={error ? 'error' : 'offline'} />
    <h1>{valid ? 'We could not use this invitation' : 'This link is not valid'}</h1>
    <p className="muted">{valid ? error : 'It may be incomplete. Ask your sponsor to send it again.'}</p>
    <div className="row wrap" style={{justifyContent: 'center'}}>{valid && !/not valid|already have/.test(error) && <Button tone="primary" busy={busy} onClick={() => void accept()}>Try again</Button>}<a className="btn soft" href="/app">Go home</a></div></div></div>;

  if (joined && asExpert) return <div className="page narrow"><div className="invite-card"><Spot name="success" />
    <h1>{view?.community.name ?? 'This campaign'} invited you as an expert</h1>
    <ol className="duo-steps" style={{textAlign: 'left'}}><li><b>Add where you get paid</b><span>A Fiber testnet account you control. No account yet? Ask whoever invited you; the Twillby team sets one up with you.</span></li><li><b>Twillby checks it once</b><span>Send them the last 8 characters of it. You only do this once.</span></li><li><b>Publish a service</b><span>The sponsor approves it, then you earn.</span></li></ol>
    <div className="row wrap" style={{justifyContent: 'center'}}><a className="btn primary" href="/app/provider">Start step 1</a><a className="btn soft" href="/app">Not now</a></div></div></div>;

  if (joined) return <Arrival {...{joined, scoped, left, goal, shared, go}} view={view || undefined} />;

  if (asExpert) return <div className="page narrow"><div className="invite-card"><Spot name="community" />
    <h1>Get paid to help their customers</h1>
    <ol className="duo-steps" style={{textAlign: 'left'}}><li><b>Add where you get paid</b><span>A Fiber testnet account you control. No account yet? Ask whoever invited you; the Twillby team sets one up with you.</span></li><li><b>Twillby checks it once</b><span>Send them the last 8 characters of it. You only do this once.</span></li><li><b>Publish a service</b><span>The sponsor approves it, then you earn.</span></li></ol>
    <Button tone="primary" busy={busy} onClick={() => void accept()}>{busy ? 'Opening…' : 'Accept invitation'}</Button></div></div>;

  return <div className="page"><div className="duo">
    <header>
      <span className="tag sun">Invitation</span>
      <h1>{pv ? pv.sponsor_name + ' will pay an expert to help you.' : 'You have been invited to get expert help.'}</h1>
      {pv && <p className="duo-fig"><b>{fmt(pv.settlementAssetId)(pv.spending_limit)}</b><span>set aside for you, for {Math.max(1, Math.round((Date.parse(pv.allowance_expires_at) - Date.now()) / 86400000))} days after you accept</span></p>}
      {pv?.milestone_definition && <p className="muted">The goal: <b>{pv.milestone_definition}</b></p>}
    </header>
    <div className="panel col" style={{gap: 18}}>
      <ol className="duo-steps"><li><b>Describe what is stuck</b><span>A few sentences is enough.</span></li><li><b>Pick the help that fits</b><span>A live session, a review or a guide.</span></li><li><b>Get unstuck</b><span>You decide whether it worked for you.</span></li></ol>
      <Button tone="primary" block busy={busy} onClick={() => void accept()}>{busy ? 'Opening…' : 'Accept and describe my problem'}</Button>
      <p className="small muted" style={{margin: 0, textAlign: 'center'}}>You pay nothing.{pv ? ' ' + pv.sponsor_name + ' decides what it covers.' : ''}</p>
    </div>
  </div></div>;
}

/** One screen from "accepted" to "help requested": say what is stuck, pick the service, confirm. The sponsor's payment is a single line, not a page. */
function Arrival({view, joined, scoped, left, goal, shared, go}: {view?: ReturnType<typeof useApp>['views'][number]; joined: {programmeId: string; blockerId?: string; issue?: string}; scoped: ReturnType<typeof listings>; left: bigint; goal?: string; shared?: {return_url?: string | null; expires_at: string}; go: (p: string) => void}) {
  const {data, member, run, refresh} = useApp();
  const {fmt} = useAssets();
  const d = data!;
  const [busy, act] = useAction(run);
  const [b, setB] = useState<Draft>(() => joined.issue ? {issue: joined.issue, ticket: '', blockerId: joined.blockerId, programmeId: joined.programmeId} : loadDraft() ?? emptyDraft());
  const [pick, setPick] = useState(scoped[0]?.offer.id);
  const [error, setError] = useState('');
  const chosen = scoped.find(l => l.offer.id === pick) ?? scoped[0];
  const sponsor = view?.community.name ?? 'Your sponsor';
  const fee = BigInt(d.status.maxFeeShannons);
  if (!view || left <= 0n || scoped.length === 0) return <div className="page narrow"><div className="invite-card"><Spot name="success" />
    <h1>You're in{view ? ' with ' + sponsor : ''}</h1>
    <p className="muted">{left > 0n ? 'Your sponsor is still approving experts. Your help will be ready on Home as soon as they do.' : 'Your sponsor has not released your help yet. It appears on Home the moment it does.'}</p>
    <a className="btn primary" href="/app">Go to Home</a></div></div>;
  const offer = chosen.offer;
  const isSession = offer.kind === 'session';
  const send = () => act(async () => {
    setError('');
    try {
      if (isSession) { saveDraft(b); go(servicePath(chosen.view, offer.id)); return; }
      const cap = String(BigInt(offer.rate_shannons) + fee);
      await authorize({view: chosen.view, offer, member, funding: 'sponsored', cap, blockerId: b.blockerId && b.programmeId === chosen.view.programme.id ? b.blockerId : undefined, brief: b.blockerId ? undefined : b, rememberPlanner: () => {}, go, refresh});
    } catch (e) { setError(explain((e as Error).message, 'We couldn’t send that. Try again.')); }
  });
  return <div className="page"><div className="duo top">
    <header><span className="tag sun">{sponsor} is covering this</span><h1>What are you stuck on?</h1>
      <p className="duo-fig"><b>{fmt(view?.programme.settlementAssetId)(String(left))}</b><span>covered for you{shared ? ' until ' + new Date(shared.expires_at).toLocaleDateString(undefined, {month: 'short', day: 'numeric'}) : ''}. You pay nothing.</span></p>
      {goal && <p className="muted">The goal: <b>{goal}</b></p>}
      {shared?.return_url && <p className="small"><a className="link" href={shared.return_url} rel="noreferrer">Back to {new URL(shared.return_url).hostname}</a></p>}
      <p className="small"><a className="link" href={base(view)}>See everything {sponsor} offers</a></p></header>
    <div className="panel col" style={{gap: 20}}>
      <BlockerForm value={b} onChange={setB} />
      {scoped.length > 1 && <div className="field"><span>How would you like help?</span>
        <div className="col" style={{gap: 8}} role="radiogroup" aria-label="Service">{scoped.map(l => <label key={l.key} className={'pick' + (l.offer.id === offer.id ? ' on' : '')}><input type="radio" name="svc" checked={l.offer.id === offer.id} onChange={() => setPick(l.offer.id)} />
          <span className="grow"><b>{l.offer.title}</b><small>{kindInfo[l.offer.kind].label} · {l.offer.host}{l.offer.brief ? ' · ' + l.offer.brief.slice(0, 90) : ''}</small></span></label>)}</div></div>}
      {scoped.length === 1 && <p className="small muted"><b>{offer.title}</b> · {kindInfo[offer.kind].label} from {offer.host}</p>}
      {error && <p className="notice bad" role="alert">{error}</p>}
      <Button tone="primary" block busy={busy} disabled={!draftReady(b) && !b.blockerId} onClick={() => void send()}>{isSession ? 'Choose session length' : offer.kind === 'resource' ? 'Get the guide' : 'Request help'}</Button>
      {offer.kind === 'review' && <p className="small muted" style={{textAlign: 'center', margin: 0}}>You decide whether to accept the result.</p>}
    </div>
  </div></div>;
}
