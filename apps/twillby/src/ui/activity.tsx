import React, {Suspense, lazy, useEffect, useRef, useState} from 'react';
import {api} from '../api.js';
import type {ProgrammeView} from '../consumer-data.js';
import {ownerServiceConsent, stopOwnerService} from '../owner-wallet-browser.js';
import {Icon, Spot} from './art.js';
import {Button, Crumbs, ErrorPanel, Pending, Skeletons, base, kindInfo, useApp, useAction, type Member} from './core.js';
import {useAssetMoney} from './assets.js';
import {Ring} from './widgets.js';
import {latestSessionNotes, RejoinNotice, SessionSummary} from './session-summary.js';
import {durationText} from './terms.js';

const Room = lazy(() => import('./room.js'));
const Doc = lazy(() => import('./doc.js'));
const readForm = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<string, string>; };
const hasTime = (iso: string) => Date.parse(iso) > Date.now();
const timeLeft = (iso: string) => { const t = Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 1000)); return t >= 60 ? Math.floor(t / 60) + ' min ' + String(t % 60).padStart(2, '0') + ' s' : t + ' s'; };
const unitState = (s: string) => s === 'settled' ? 'Paid' : s === 'failed' ? 'Not charged' : s === 'held' ? 'Funds held' : 'Being checked';

import {BlockerCard} from './blocker.js';
import {ExternalProgress} from './external-checkout.js';
import {AgreementOutcome} from './problems.js';
import {issueTitle} from './activation.js';

/** One agreement: a live Session, a conditional Review, or a purchased resource. */
export function ActivityPage({view, id, member, stopOnLeave}: {view: ProgrammeView; id: string; member: Member; stopOnLeave?: boolean}) {
  const {run, refresh, data} = useApp();
  const role = view.community.role, programmeId = view.programme.id, memberId = member.id;
  const money = useAssetMoney(view.programme.settlementAssetId);
  const [dropped, setDropped] = useState(false);
  const [agreement, setAgreement] = useState<any>(null), [media, setMedia] = useState<any>(null), [notes, setNotes] = useState(''), [loadError, setLoadError] = useState(false);
  const [plannerError, setPlannerError] = useState(false), [roomError, setRoomError] = useState(false);
  const [busy, act] = useAction(run);
  const plannerChallenge = sessionStorage.getItem('twillby:planner:' + id);
  const stopped = useRef(false), consenting = useRef(false), renewing = useRef(false), current = useRef<any>(null);

  const returning = useRef(false);
  async function returnToPlanner() {
    if (!plannerChallenge || returning.current) return;
    returning.current = true;
    setPlannerError(false);
    try { const {url} = await api<{url: string}>('/commerce/agreements/' + id + '/planner-return', 'POST', {challenge: plannerChallenge}); location.assign(url); }
    catch { returning.current = false; setPlannerError(true); }
  }
  const plannerReady = Boolean(agreement?.state === 'finished' && agreement.units?.some((u: any) => u.state === 'settled'));

  const load = async () => {
    const result = await api<any>('/commerce/agreements/' + id);
    if (result.programme_id !== programmeId) throw Error('This help is not available in this campaign.');
    current.current = result; setAgreement(result); setLoadError(false);
    if (['stopping', 'finished', 'failed'].includes(result.state)) { stopped.current = true; consenting.current = false; setMedia(null); sessionStorage.removeItem('twillby:commerce-consent:' + id); }
    return result;
  };
  const stop = async () => {
    stopped.current = true; consenting.current = false; setMedia(null); sessionStorage.removeItem('twillby:commerce-consent:' + id);
    const outcomes = await Promise.allSettled([stopOwnerService(current.current), api('/commerce/agreements/' + id + '/stop', 'POST', {})]);
    for (const o of outcomes) if (o.status === 'rejected') throw o.reason;
    await load(); await refresh();
  };
  useEffect(() => {
    current.current = null;
    stopped.current = false; consenting.current = sessionStorage.getItem('twillby:commerce-consent:' + id) === 'yes'; setMedia(null); void load().catch(() => setLoadError(true));
    let loading = false;
    const timer = setInterval(() => {
      if (loading || ['finished', 'failed'].includes(current.current?.state)) return;
      loading = true;
      void load().catch(() => {}).finally(() => { loading = false; });
    }, 1000);
    const consent = setInterval(() => {
      if (consenting.current && !renewing.current && !stopped.current && current.current?.member_id === memberId) {
        renewing.current = true;
        void ownerServiceConsent(current.current).then(body => { if (!stopped.current) return api('/commerce/agreements/' + id + '/consent', 'POST', body); })
          .catch(() => { stopped.current = true; consenting.current = false; setMedia(null); }).finally(() => { renewing.current = false; });
      }
    }, 750);
    const leave = () => {
      if (consenting.current && !stopped.current) {
        stopped.current = true; consenting.current = false; sessionStorage.removeItem('twillby:commerce-consent:' + id);
        // Leaving is not Stop. Consent stops renewing, nothing is charged without both people connected,
        // and the server ends the session if nobody rejoins within 90 seconds.
        void stopOwnerService(current.current).catch(() => {});
      }
    };
    window.addEventListener('pagehide', leave);
    return () => { clearInterval(timer); clearInterval(consent); window.removeEventListener('pagehide', leave); if (stopOnLeave && current.current?.kind === 'session') leave(); };
  }, [id]);

  const hostOfThis = view.activity.some(x => x.id === id && x.host_id === memberId);
  const crumbs = <Crumbs items={hostOfThis ? [['Expert desk', '/app/provider'], [agreement?.title ?? 'Case']] : view.community.role === 'organizer' || (data && !data.communities.length) ? [['Sponsors', '/app/communities'], [view.community.name, base(view)], ['Activity']] : [['Your task', '/app'], [agreement?.blocker ? issueTitle(agreement.blocker.issue) : 'Your help']]} />;
  if (!agreement && loadError) return <div className="page">{crumbs}<ErrorPanel message="This agreement could not be opened." retry={() => void load().catch(() => setLoadError(true))} /></div>;
  if (!agreement) return <div className="page">{crumbs}<Skeletons rows={2} h={220} /></div>;

  const host = agreement.host_id === memberId, isMember = agreement.member_id === memberId;
  const unit = agreement.units?.at(-1);
  const reviewDeadline = unit?.outcome_deadline ? Date.parse(unit.outcome_deadline) : undefined;
  const reviewExpired = reviewDeadline !== undefined && reviewDeadline <= Date.now();
  const reviewCountdown = unit?.state === 'held' && !unit.decision && reviewDeadline !== undefined && !reviewExpired;
  const terminal = ['finished', 'failed'].includes(agreement.state);
  const kind = agreement.kind as 'session' | 'review' | 'resource';
  const offer = view.offers.find(o => o.id === (agreement.offer_id ?? view.activity.find(a => a.id === id)?.offer_id));
  const sponsored = agreement.funding === 'sponsored';
  const returnUrl = isMember && sponsored
    ? data?.activation[programmeId]?.allowances.find(allowance => allowance.id === agreement.allowance_id)?.return_url
    : undefined;
  const spent = BigInt(agreement.spent_shannons), cap = BigInt(agreement.cap_shannons);
  const unused = agreement.state === 'finished' && spent === 0n && kind === 'session';
  // Someone joined, but it ended before a full half-minute was charged. Not the same as never starting.
  const brief = unused && !!agreement.session_entered_at;
  const paid = (agreement.units ?? []).filter((u: any) => u.state === 'settled').length;
  const sharedNotes = kind === 'session' ? latestSessionNotes(agreement.units ?? []) : '';

  const join = async () => {
    stopped.current = false; setDropped(false);
    if (isMember) { await api('/commerce/agreements/' + id + '/start', 'POST', await ownerServiceConsent(agreement)); consenting.current = true; sessionStorage.setItem('twillby:commerce-consent:' + id, 'yes'); }
    setRoomError(false);
    try { const token = await api('/commerce/agreements/' + id + '/media-token', 'POST', {}); if (!stopped.current) setMedia(token); }
    catch { setRoomError(true); }
    await load();
  };
  const beginConsent = async (extra: object = {}, path = '/start') => {
    const consent = await ownerServiceConsent(agreement);
    consenting.current = true; sessionStorage.setItem('twillby:commerce-consent:' + id, 'yes');
    await api('/commerce/agreements/' + id + path, 'POST', {...extra, ...consent}); await load();
  };
  const status = ((): {tone: string; icon: 'clock' | 'check' | 'alert'; title: string; body: string} | null => {
    if (kind === 'session' && isMember && !host && ['authorized', 'active'].includes(agreement.state)) return agreement.state === 'authorized' ? {tone: 'warn', icon: 'clock', title: 'Ready when you are.', body: 'Join when you want to start. Nothing is charged until you and the expert are both connected.'} : null;
    if (kind === 'session' && isMember && agreement.state === 'failed') return {tone: '', icon: 'alert', title: 'The session did not complete.', body: 'You were only charged for time that was completed. You can pick another expert and keep working on the same task.'};
    if (host || kind === 'session' || !unit) return kind === 'review' && isMember && agreement.state === 'authorized' ? {tone: 'warn', icon: 'clock', title: 'Next step.', body: 'Send the material below so the expert can start.'} : null;
    if (kind !== 'review' || !isMember) return null;
    if (agreement.state === 'authorized') return {tone: 'warn', icon: 'clock', title: 'Next step.', body: 'Send the material below so the expert can start.'};
    if (unit.decision === 'cancel' && unit.state !== 'failed') return {tone: 'warn', icon: 'clock', title: 'Cancellation requested.', body: 'The money stays held while the payment network checks whether the cancellation went through.'};
    if (unit.state === 'failed') return {tone: '', icon: 'alert', title: 'Cancelled.', body: 'The hold was released. You weren’t charged for this review.'};
    if (unit.state === 'settled' && agreement.outcome_authority === 'product_verifier' && unit.decision !== 'settle') return {tone: 'warn', icon: 'alert', title: 'Paid before the sponsor’s product confirmed the fix.', body: 'Contact the sponsor about this review.'};
    if (unit.state === 'settled') return {tone: 'good', icon: 'check', title: 'Accepted and paid.', body: 'Tell us below whether it solved your problem.'};
    if (unit.delivery && agreement.outcome_authority === 'product_verifier') return {tone: 'good', icon: 'check', title: 'The review is ready.', body: 'Apply the advice in the sponsor’s product so it can check the result before the deadline.'};
    if (unit.delivery) return {tone: 'good', icon: 'check', title: 'Your review is ready.', body: 'Read it, then accept it to pay the expert, or cancel to release the funds.'};
    if (reviewExpired && !unit.decision && !terminal) return {tone: 'warn', icon: 'clock', title: 'The review deadline has passed.', body: 'Twillby is checking the held funds.'};
    return {tone: 'warn', icon: 'clock', title: 'The expert is working on it.', body: reviewCountdown ? timeLeft(unit.outcome_deadline) + ' left in the review window.' : 'Twillby is confirming the payment hold.'};
  })();
  const statusTag = terminal ? (agreement.state === 'failed' ? <span className="tag rose">Not completed</span> : unused ? <span className="tag">{brief ? 'Ended, nothing charged' : 'Ended, not started'}</span> : <span className="tag mint">Finished</span>)
    : agreement.state === 'stopping' ? <span className="tag sun">Checking payments</span> : agreement.state === 'authorized' ? <span className="tag">Ready</span> : (kind === 'session' ? <span className="tag rose live"><i />Live</span> : <span className="tag sun">In progress</span>);

  return <div className="page">{plannerChallenge ? <ExternalProgress agreement={agreement} error={plannerError} onRetry={() => void returnToPlanner()} onCheck={() => void load().catch(() => {})} /> : crumbs}
    <div className="row wrap between" style={{marginBottom: 18}}>
      <div><div className="row wrap" style={{marginBottom: 8}}>{statusTag}<span className={'pay ' + (sponsored ? 'sponsored' : 'personal')}>{sponsored ? 'Paid by ' + view.community.name : 'Your funds'}</span>{host && <span className="tag violet">Expert view</span>}</div><h1>{agreement.title}</h1></div>
      {terminal && returnUrl && <a className="btn primary" href={returnUrl} rel="noreferrer">Back to {new URL(returnUrl).hostname}</a>}
    </div>

    {status && <p className={'notice ' + status.tone} role="status"><Icon name={status.icon} size={20} /><span><b>{status.title}</b> {status.body}</span></p>}
    <div className="cockpit">
      <div className="col" style={{gap: 18}}>
        {agreement.blocker && <BlockerCard issue={agreement.blocker.issue} ticket={agreement.blocker.ticket_reference} who={host ? 'Their problem' : undefined} />}
        {sharedNotes && <div className="panel"><h2>Shared notes</h2><Suspense fallback={<Skeletons rows={1} h={60} />}><Doc body={sharedNotes} /></Suspense></div>}
        {kind !== 'session' && (agreement.units ?? []).filter((u: any) => u.delivery?.markdown).map((u: any) => <div className="panel" key={'d' + u.id}><div className="row between wrap"><h2>{kind === 'resource' ? 'Your resource' : 'Your review'}</h2><a className="btn soft small" download={'twillby-' + u.id + '.md'} href={'data:text/markdown;charset=utf-8,' + encodeURIComponent(u.delivery.markdown)}>Download</a></div><Suspense fallback={<Skeletons rows={1} h={60} />}><Doc body={u.delivery.markdown} /></Suspense></div>)}
        {terminal && !unused && agreement.state === 'finished' && agreement.blocker && isMember && <AgreementOutcome blockerId={agreement.blocker.id} programmeId={programmeId} />}
        {/* live session stage */}
        {kind === 'session' && !terminal && <div className="stage-live">
          <div className="row between"><span className="eyebrow">{agreement.state === 'active' ? 'Session is running' : agreement.state === 'stopping' ? 'Stopped' : 'Ready to join'}</span>{agreement.state === 'active' && <span className="tag live" style={{background: 'rgba(255,255,255,.14)', color: '#fff'}}><i />{!media ? 'Not connected yet' : host ? 'Paid only while you are heard' : 'Charged only while the expert is on'}</span>}</div>
          <div className="meter">
            <Ring value={paid} max={Number(agreement.max_units) || 1} size={150}><div><small className="tiny" style={{color: '#cfc6ff', display: 'block'}}>{host ? 'EARNED' : 'SPENT'}</small><b className="num">{money(String(spent))}</b></div></Ring>
            <div className="col" style={{gap: 10}}>
              {/* Time is what the customer chose. The cap also holds a network-fee allowance per half-minute, returned unused, so showing it as a limit misleads. */}
              <div className="stat"><small>Time used</small><b>{durationText(paid * Number(agreement.unit_seconds))} of {durationText(Number(agreement.max_units) * Number(agreement.unit_seconds))}</b></div>
              <div className="stat"><small>{host ? 'Most you can earn' : 'Most it can cost'}</small><b>{money(String(BigInt(agreement.rate_shannons) * BigInt(agreement.max_units)))}</b></div>
            </div>
          </div>
          {(agreement.units?.length ?? 0) > 0 && <div className="blocks" aria-label="Payment status">{agreement.units.map((u: any) => <i key={u.id} className={u.state === 'settled' ? 'paid' : 'wait'} title={unitState(u.state)} />)}</div>}
          <div className="row wrap">
            {agreement.state === 'stopping' ? <span className="checking" role="status"><i />Confirming payments. Nothing new is charged.</span> : <Button tone="primary" busy={busy} onClick={() => void act(join)}>{media ? 'Reconnect audio' : host ? 'Open host room' : agreement.state === 'active' ? 'Rejoin session' : 'Join session'}</Button>}
            {(host || isMember) && agreement.state !== 'stopping' && <Button tone="danger" onClick={() => { stopped.current = true; consenting.current = false; setMedia(null); void run(stop); }}><Icon name="stop" size={18} fill={false} />Stop</Button>}
          </div>
          {dropped && !media && agreement.state === 'active' && <RejoinNotice />}
          {roomError && <p className="notice warn" role="alert"><Icon name="alert" size={20} /><span><b>We could not open the video room.</b> Nothing is charged until you and the {host ? 'customer' : 'expert'} are both connected. Try again, or stop the session.</span></p>}
          <p className="small" style={{color: '#cfc6ff'}}>{host ? 'You are paid only for time when you and the customer are both connected.' : 'You are charged only while you and the expert are both connected.'}</p>
        </div>}
        {media?.url && <div className="lk"><Suspense fallback={<Skeletons rows={1} h={300} />}><Room host={host} url={media.url} token={media.token} onDisconnected={() => { setMedia(null); if (isMember && consenting.current && !stopped.current) setDropped(true); }} /></Suspense></div>}
        {host && kind === 'session' && !terminal && <form className="panel form" onSubmit={e => { e.preventDefault(); void act(async () => { await api('/commerce/agreements/' + id + '/notes', 'POST', {notes}); }); }}>
          <label className="field">Shared notes and next steps<textarea rows={5} value={notes} onChange={e => setNotes(e.target.value)} required /></label><Button tone="soft" busy={busy}>Share notes</Button></form>}

        {/* resource */}
        {kind === 'resource' && isMember && agreement.state === 'authorized' && <div className="panel" style={{textAlign: 'center'}}><Spot name="success" /><h2>Ready to unlock</h2><p className="muted" style={{margin: '6px 0 14px'}}>Your guide unlocks as soon as the payment goes through.</p>
          <Button tone="primary" busy={busy} onClick={() => void act(async () => { await beginConsent(); })}>Confirm and receive resource</Button></div>}
        {kind === 'resource' && !terminal && agreement.state !== 'authorized' && !agreement.units?.some((u: any) => u.delivery?.markdown) && <Pending title="Verifying payment"><p>Your guide appears here once payment is confirmed.</p></Pending>}

        {/* review */}
        {kind === 'review' && isMember && agreement.state === 'authorized' && <form className="panel form" onSubmit={e => { const v = readForm(e); void act(async () => { await beginConsent(v); }); }}>
          <h2>What should the expert look at?</h2>
          <label className="field">Paste the config, code or logs<textarea name="body" rows={9} minLength={40} maxLength={12000} required placeholder="At least a few lines. Remove keys, passwords and tokens first." /><small>The expert reviews this against the problem you described.</small></label>
          {agreement.blocker ? <>
            <input type="hidden" name="title" value={issueTitle(agreement.blocker.issue)} /><input type="hidden" name="question" value={agreement.blocker.issue} />
            <label className="field">What are you sending?<select name="kind"><option value="code">Code or config</option><option value="document">Document</option><option value="design">Design</option><option value="learning">Learning assignment</option></select></label></> : <>
          <div className="two"><label className="field">Title<input name="title" required maxLength={200} /></label>
            <label className="field">Type<select name="kind"><option value="code">Code or config</option><option value="document">Document</option><option value="design">Design</option><option value="learning">Learning assignment</option></select></label></div>
          <label className="field">What should they help you resolve?<textarea name="question" rows={3} required maxLength={2000} /></label></>}
          <p className="small muted">{agreement.outcome_authority === 'product_verifier' ? 'The expert starts after the sponsor commits funds. The sponsor’s product must verify the agreed result within the review window.' : 'The expert starts once the payment is held. The agreed reviewer decides whether to accept the work.'}</p>
          <Button tone="primary" busy={busy}>Send to the expert</Button></form>}
        {kind === 'review' && unit && <div className="panel col">
          <ol className="steps" style={{margin: 0, padding: 0}}>
            <li className={['held', 'settled'].includes(unit.state) ? 'done' : unit.state === 'failed' ? 'bad' : 'now'}>{unit.state === 'settled' ? 'Paid' : unit.state === 'failed' ? 'No charge' : unit.state === 'held' ? 'Funds held' : 'Confirming the hold'}<small>{unit.state === 'settled' ? 'Sponsor paid' : unit.state === 'failed' ? 'Released, nothing paid' : unit.state === 'held' ? 'Confirming payment' : 'Set aside from the sponsor’s budget'}</small></li>
            <li className={unit.delivery ? 'done' : unit.state === 'held' ? 'now' : ''}>Expert delivers<small>{reviewCountdown && !unit.delivery ? `${timeLeft(unit.outcome_deadline)} left to deliver and ${agreement.outcome_authority === 'product_verifier' ? 'have it confirmed' : 'have it accepted'}` : 'Review of your work'}</small></li>
            <li className={unit.state === 'settled' ? 'done' : unit.decision === 'cancel' ? 'bad' : ''}>{unit.state === 'settled' ? (agreement.outcome_authority === 'product_verifier' && unit.decision !== 'settle' ? 'Paid before the product confirmed it' : 'Accepted and paid') : 'Decision'}<small>{agreement.outcome_authority === 'requester' ? (isMember ? 'You decide whether the review is good enough to pay' : 'The customer decides whether to accept it') : agreement.outcome_authority === 'product_verifier' ? 'The sponsor’s product verifies the agreed result' : 'The sponsor decides whether to accept it'}</small></li>
          </ol>
          {host && unit.input && <div className="panel flat">{agreement.blocker ? <h3 style={{marginBottom: 8}}>What the customer sent</h3> : <><h3>{unit.input.title}</h3><p className="muted" style={{margin: '4px 0 10px'}}>{unit.input.question}</p></>}{unit.input.body ? <Suspense fallback={<Skeletons rows={1} h={80} />}><Doc body={unit.input.kind === 'code' ? '```\n' + unit.input.body + '\n```' : unit.input.body} /></Suspense> : <p className="muted small" style={{margin: 0}}>Nothing extra. The problem above has the details.</p>}</div>}
          {host && unit.state === 'held' && !unit.decision && !reviewExpired && (agreement.outcome_authority !== 'product_verifier' || !unit.delivery) && <form className="form" onSubmit={e => { const v = readForm(e); void act(async () => { await api('/commerce/units/' + unit.id + '/delivery', 'POST', {delivery: {acceptsOutcomeTerms: v.acceptsOutcomeTerms === 'on', summary: v.summary, strengths: v.strengths, actions: v.actions, criteria: agreement.requirements.map((requirement: string, i: number) => ({requirement, met: v['met' + i] === 'on', note: v['note' + i]}))}}); await load(); }); }}>
            <h3>Deliver your review</h3>
            {agreement.outcome_authority === 'product_verifier' && <p className="small muted">Explain what caused the failure. Give the customer a concrete change to apply and steps to verify it before the review deadline.</p>}
            {agreement.outcome_authority === 'product_verifier' && <label className="check"><input type="checkbox" name="acceptsOutcomeTerms" required />I accept {money(unit.amountUnits ?? unit.amount_shannons)} when the sponsor’s product verifies the agreed result by {new Date(unit.outcome_deadline).toLocaleTimeString()}. An unverified review can be cancelled without payout.{agreement.blocker?.milestone_definition && <small>Agreed result: {agreement.blocker.milestone_definition}</small>}</label>}
            <label className="field">Main findings<textarea name="summary" minLength={30} rows={4} required /></label>
            <label className="field">What works well<textarea name="strengths" minLength={15} rows={3} required /></label>
            <label className="field">{unit.input?.kind === 'code' ? 'The fix to apply, and how to verify it' : 'Next steps and verification'}<textarea name="actions" minLength={30} rows={unit.input?.kind === 'code' ? 8 : 4} required placeholder={unit.input?.kind === 'code' ? 'Say what to change. Put the exact code or settings between ``` lines so the customer can copy them.' : undefined} /></label>
            {agreement.requirements.map((r: string, i: number) => <fieldset key={i} style={{border: '1.5px solid var(--line-2)', borderRadius: 16, padding: 14}}><legend className="small"><b>{r}</b></legend><label className="check"><input type="checkbox" name={'met' + i} />Requirement addressed</label><label className="field" style={{marginTop: 8}}>Supporting explanation<input name={'note' + i} minLength={5} required /></label></fieldset>)}
            <Button tone="primary" busy={busy}>Publish delivery</Button></form>}
          <div className="row wrap">
            {unit.state === 'held' && unit.delivery && !unit.decision && (isMember && agreement.outcome_authority === 'requester' || role === 'organizer' && agreement.outcome_authority === 'organizer') && <Button tone="mint" busy={busy} onClick={() => void act(async () => { await api('/commerce/units/' + unit.id + '/decision', 'POST', {decision: 'settle'}); await load(); })}>Accept and release payment</Button>}
            {!terminal && !unit.decision && (isMember || role === 'organizer') && <Button tone="line" busy={busy} onClick={() => void act(async () => { await api('/commerce/units/' + unit.id + '/decision', 'POST', {decision: 'cancel'}); await load(); })}>Cancel and release funds</Button>}
          </div>
          <p className="tiny faint">Paying does not prove the advice was right. That is why you say whether it solved your problem.</p>
        </div>}

        {terminal && <div className="panel"><h2>{agreement.state === 'failed' ? 'This did not complete' : unused ? (brief ? 'Ended before any time was charged' : 'The session never started') : 'All done'}</h2><p className="muted" style={{margin: '6px 0 0'}}>{unused && brief ? 'The session ended before a full half-minute with both of you connected, so nothing was charged.' : unused ? (isMember ? 'Nobody connected in time, so nothing was charged. You can start another session or choose other help.' : 'The customer did not connect in time. Nothing was paid.') : agreement.state === 'failed' ? 'Anything that did not go through was not charged. Details are in the receipts.' : kind === 'session' ? <SessionSummary seconds={paid * Number(agreement.unit_seconds)} payments={paid} total={money(String(spent))} /> : <>Total spent <b>{money(String(spent))}</b>{sponsored ? ', paid by ' + view.community.name + '.' : '.'}</>}</p>{isMember && !plannerChallenge && <a className="btn primary" style={{marginTop: 14}} href="/app">{agreement.state === 'failed' || unused ? 'Choose other help' : 'Back to your task'}</a>}{plannerChallenge && plannerReady && <Button tone="primary" style={{marginTop: 14}} onClick={() => void returnToPlanner()}>Back to the planner</Button>}
          </div>}
      </div>

      <aside className="col" style={{gap: 16}}>
        {kind !== 'session' && isMember && sponsored && <div className="panel"><div className="eyebrow">You pay</div><div className="num" style={{fontSize: '1.6rem'}}>0 {money.asset?.symbol ?? ''}</div><div className="small muted">{view.community.name} covers up to {money(String(cap))}{spent > 0n ? ' and has paid ' + money(String(spent)) : ''}.</div></div>}
        {kind !== 'session' && !(isMember && sponsored) && <div className="panel"><div className="eyebrow">{host ? 'Most you can earn' : 'Spending limit'}</div><div className="num" style={{fontSize: '1.6rem'}}>{money(String(cap))}</div><div className="small muted">{host ? 'Paid' : 'Spent'} <b>{money(String(spent))}</b>{!terminal && <> · {sponsored ? 'reserved' : 'authorized'} {money(agreement.reserved_shannons)}</>}</div></div>}
        {!(isMember && sponsored && kind !== 'session') && <div className={'notice ' + (sponsored ? 'warn' : 'good')}><Icon name={sponsored ? 'shield' : 'lock'} size={20} /><span>{sponsored ? (host ? view.community.name + (kind === 'session' ? ' pays you for each half-minute you are both connected.' : kind === 'review' ? (agreement.outcome_authority === 'product_verifier' ? ' pays you when its product verifies the agreed result.' : ' pays you when the agreed reviewer accepts your review.') : ' pays you when the resource is delivered.') : view.community.name + ' pays the expert. You pay nothing.') : 'Paid from your own account. This limit is permission to spend, not a balance.'}</span></div>}
        {!!agreement.units?.length && <div><h3 style={{marginBottom: 12}}>Receipts</h3>
          {agreement.units.map((u: any) => <div className="receipt" key={u.id}>
            <div className="row between"><b>{kind === 'session' ? 'Session payment ' + u.sequence : kind === 'resource' ? 'Guide' : 'Review'}</b><span className={'tag ' + (u.state === 'settled' ? 'mint' : u.state === 'failed' ? '' : 'sun')}>{unitState(u.state)}</span></div>
            {!['settled', 'failed', 'held'].includes(u.state) && <p className="small muted" style={{marginTop: 6}}>Payment pending. We keep checking; nothing is retried for you. <button className="link" onClick={() => void load().catch(() => {})}>Check now</button></p>}
            <div className="num" style={{fontSize: '1.2rem', marginTop: 4}}>{money(u.amount_shannons)}</div>
            <div className="small muted" style={{marginTop: 10, overflowWrap: 'anywhere'}}>
              <dl><dt>Network fee</dt><dd>{u.actual_fee_shannons != null ? money(u.actual_fee_shannons) : 'Not finalized'}</dd><dt>Network</dt><dd>{agreement.network === 'isolated-devnet' ? 'Isolated devnet' : 'Pudge testnet'}</dd><dt>Expert’s receipt</dt><dd>{u.provider_receipt ? 'Available' : 'Waiting'}</dd></dl>{u.payment_hash && <code>{u.payment_hash}</code>}</div>
          </div>)}</div>}
      </aside>
    </div></div>;
}
