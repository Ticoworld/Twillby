import React, {useEffect, useMemo, useState} from 'react';
import {api} from '../api.js';
import {invitationCode, programmePath} from '../consumer-routes.js';
import type {Offer, ProgrammeView} from '../consumer-data.js';
import type {CommunityTask} from '../consumer-data.js';
import {Art, Icon, Mark, Spot, useTilt} from './art.js';
import {durationText, maxSessionIntervals, sessionRate} from './terms.js';
import {Amount, Button, Crumbs, Empty, Segmented, Sheet, Skeletons, allowanceFor, base, firstName, fixtureLike, greeting, kindInfo, listings, money, receiptPath, servicePath, sponsoredFor, sponsoredTotals, useApp, useAction, type Member} from './core.js';
import {useEarnings} from './earnings.js';
import {AssetNote, useAssetMoney, useAssets} from './assets.js';
import {ActivityRow, ExpertRow, Ticket, presenceRank} from './widgets.js';
import {BlockerForm, Continue, HelpSheet, draftReady, emptyDraft, ensureBlocker, isOpen, loadDraft, saveDraft, type Draft} from './blocker.js';
import {issueTitle, useMyBlockers} from './activation.js';
import {MyProblems, TaskHero} from './problems.js';
import {ExternalCheckout} from './external-checkout.js';
import {MyPasses, usePasses} from './passes.js';
import {StopOffering} from './stop-offering.js';

/* ───────── shared: join / create ───────── */
export function JoinSheet({open, onClose}: {open: boolean; onClose: () => void}) {
  const {run, go, refresh} = useApp();
  const [code, setCode] = useState('');
  const [busy, act] = useAction(run);
  return <Sheet open={open} onClose={onClose} title="Join with an invitation">
    <form className="form" onSubmit={e => { e.preventDefault(); void act(async () => {
      const token = code.trim().split('/').filter(Boolean).at(-1) ?? '';
      if (!invitationCode.test(token)) throw Error('That does not look like an invitation link or code.');
      const joined = await api<{communityId: string; programmeId: string}>('/invitations/' + token + '/join', 'POST', {});
      await refresh(); onClose(); go(programmePath(joined.communityId, joined.programmeId));
    }); }}>
      <label className="field">Invitation link or code<input value={code} onChange={e => setCode(e.target.value)} autoFocus required placeholder="Paste it here" /></label>
      <Button tone="primary" busy={busy} block>{busy ? 'Joining…' : 'Accept invitation'}</Button>
    </form>
  </Sheet>;
}
function Welcome() {
  const [join, setJoin] = useState(false);
  return <div className="panel" style={{textAlign: 'center', padding: '34px 20px'}}>
    <div style={{width: 200, margin: '0 auto'}}><Spot name="community" /></div>
    <h2 style={{fontSize: '1.5rem'}}>Get sponsored help</h2>
    <p className="muted" style={{maxWidth: '40ch', margin: '8px auto 20px'}}>A sponsor can fund expert help for you. Use their invitation, or start a campaign of your own.</p>
    <div className="row wrap" style={{justifyContent: 'center'}}><Button tone="primary" onClick={() => setJoin(true)}><Icon name="gift" size={18} fill={false} />Use an invitation</Button><a className="btn soft" href="/app/organizer"><Icon name="plus" size={18} fill={false} />Start a campaign</a></div>
    <JoinSheet open={join} onClose={() => setJoin(false)} />
  </div>;
}

function CommunityCover({id, name, role, offers, earn}: {id: string; name: string; role: string; offers: number; earn: number}) {
  return <a href={'/app/communities/' + id} className="expert" aria-label={name} style={{gridTemplateColumns: '56px minmax(0,1fr) auto'}}>
    <span className="face"><Art seed={id} kind="community" /></span>
    <span className="who"><b>{name}</b><span>{offers} {offers === 1 ? 'service' : 'services'}{earn ? ' · ' + earn + ' to earn' : ''}</span></span>
    <span className="rate"><small>{role === 'organizer' ? 'You run this' : 'Sponsor'}</small></span>
  </a>;
}

/* ───────── Home ───────── */
export function Home({member}: {member: Member}) {
  const {data, views, mine, live, go, run, refresh} = useApp();
  const earn = useEarnings();
  const hasPass = !!usePasses().items?.length;
  const [join, setJoin] = useState(false), [help, setHelp] = useState(false);
  const d = data!;
  const name = firstName(member.display_name);
  const found = useMemo(() => listings(views, d, member.id), [views, d, member.id]);
  const shown = found.filter(l => !l.fixture);
  const sponsoredFirst = [...shown].sort((a, b) => Number(sponsoredFor(d, b.offer)) - Number(sponsoredFor(d, a.offer)));
  const allowances = sponsoredTotals(d), {fmt} = useAssets();
  const tasks = views.flatMap(v => v.tasks.filter(t => t.state === 'published' || t.my_submission_state).map(task => ({v, task})))
    .sort((a, b) => Number(!!a.task.my_submission_state) - Number(!!b.task.my_submission_state));
  const myTasks = useMyBlockers(0).items.length > 0;
  const inflight = myTasks ? undefined : mine.find(({item}) => ['authorized', 'active', 'stopping'].includes(item.state));
  const unpaid = earn.summary ? BigInt(earn.summary.rewards.approved_unpaid_shannons) + BigInt(earn.summary.rewards.payout_pending_shannons) : 0n;
  const sessions = sponsoredFirst.filter(l => l.offer.kind === 'session').sort((x, y) => presenceRank(x.offer) - presenceRank(y.offer));
  const reviews = sponsoredFirst.filter(l => l.offer.kind === 'review');
  const tools = sponsoredFirst.filter(l => l.offer.kind === 'resource');
  // The help sheet offers a guide when no expert is online, so it is worth opening whenever either exists.
  const helpNow = sessions.length > 0 || tools.length > 0;
  const sponsors = [...new Set(d.programmes.filter(v => v.offers.some(o => o.host_id !== member.id && allowanceFor(d, o).left > 0n)).map(v => v.community.name))];
  return <div className="page">
    <div className="page-head"><div><h1>{greeting()}{name && ', ' + name}</h1></div></div>
    {d.communities.length === 0 ? (hasPass ? <MyPasses compact /> : <><MyPasses compact /><Welcome /></>) : <>
      {inflight && <a className="resume" href={receiptPath(inflight.view, inflight.item.id)}>
        <span className="pulse" aria-hidden="true" />
        <span className="grow"><b>{inflight.item.state === 'authorized' ? 'Ready when you are' : 'Session in progress'}: {inflight.item.title}</b><small>{inflight.item.state === 'authorized' ? 'Approved. Nothing has been charged yet.' : <>Spent so far <b className="num">{fmt(inflight.view.programme.settlementAssetId)(inflight.item.spent_shannons)}</b></>}</small></span><Icon name="chevron" fill={false} />
      </a>}
      <TaskHero />
      <MyPasses compact />
      {d.communities.some(c => c.role === 'organizer') && <a className="resume run" href="/app/organizer"><span className="grow"><b>Your campaign workspace</b><small>Funding, customers, experts and verified results for {d.communities.filter(c => c.role === 'organizer').map(c => c.name).join(', ')}</small></span><Icon name="chevron" size={20} fill={false} /></a>}
      <div className="split">
        <div className="col" style={{gap: 6, minWidth: 0}}>
          <MyProblems />
          {sessions.length + reviews.length + tools.length > 0 ? <section className="section" style={{marginTop: 0}}><header><h2>{mine.length > 0 ? 'Other help available' : 'Ways to get help'}</h2><a href="/app/explore">See all</a></header>
            <div className="experts">{[...sessions, ...reviews, ...tools].slice(0, 6).map((l, i) => <ExpertRow key={l.key} l={l} data={d} i={i} />)}</div></section>
            : <Empty spot="search" title="No help yet"><p>Open a sponsor invitation to see what is available to you.</p></Empty>}
          {tasks.length > 0 && <p className="small muted" style={{marginTop: 18}}>{tasks.length} {tasks.length === 1 ? 'way' : 'ways'} to earn rewards from your sponsors. <a className="link" href="/app/explore">See them</a></p>}
        </div>
        <aside className="side">
          <div className="panel col allow">
            {allowances.length > 0 ? <><span className="eyebrow">{sponsors.length === 1 ? 'Covered by ' + sponsors[0] : 'Covered by your sponsors'}</span>{allowances.map(t => <b className="num allow-n" key={t.assetId}>{fmt(t.assetId)(String(t.amount))}</b>)}<p className="small muted" style={{margin: 0}}>available for help. You pay nothing.</p>
              {helpNow && <Button tone="primary" onClick={() => setHelp(true)}>Get help</Button>}</>
              : (() => {
                const ended = Object.entries(d.activation).flatMap(([pid, a]) => a.allowances.map(al => ({al, name: d.programmes.find(v => v.programme.id === pid)?.community.name ?? 'Your sponsor'}))).find(x => x.al.revoked_at || Date.parse(x.al.expires_at) <= Date.now());
                return ended ? <><b>{ended.al.revoked_at ? 'Your sponsor withdrew this help' : 'Sponsored help ended'}</b><p className="small muted" style={{margin: 0}}>{ended.al.revoked_at ? ended.name + ' withdrew it.' : 'It expired.'} Ask {ended.name} for a new one.</p></>
                  : <><b>No sponsored help yet</b><p className="small muted" style={{margin: 0}}>Open a sponsor invitation to get started.</p></>; })()}
          </div>
          {(earn.summary && earn.summary.rewards.settled_lifetime_shannons !== '0') || unpaid > 0n ? <div className="panel col"><span className="eyebrow">Rewards earned</span><b className="num allow-n">{money(earn.summary?.rewards.settled_lifetime_shannons ?? '0')}</b>{unpaid > 0n && <p className="small muted" style={{margin: 0}}>{money(String(unpaid))} on its way</p>}</div> : null}
          {mine.length > 0 && <section><header className="side-h"><h2>Recent help</h2></header><div className="panel list" style={{padding: '4px 16px'}}>{mine.slice(0, 5).map(({view, item}) => <ActivityRow key={item.id} view={view} item={item} />)}</div></section>}
          <section><header className="side-h"><h2>Your sponsors</h2><a href="/app/communities">All</a></header>
            <div className="sponsor-list">{d.communities.map(c => <a key={c.id} href={'/app/communities/' + c.id}><span className="sw"><Art seed={c.id} kind="community" /></span><b>{c.name}</b><small>{c.role === 'organizer' ? 'You run this' : 'Sponsor'}</small></a>)}
              <button className="link small" onClick={() => setJoin(true)}>Use an invitation</button></div></section>
        </aside>
      </div>
      {views.some(v => v.degraded) && <p className="notice warn" style={{marginTop: 22}}>Some campaigns did not load. Refresh in a moment.</p>}
      <JoinSheet open={join} onClose={() => setJoin(false)} />
      <HelpSheet open={help} onClose={() => setHelp(false)} />
    </>}
  </div>;
}

/* ───────── Explore ───────── */
const FILTERS = [['all', 'Everything'], ['session', 'Live help'], ['review', 'Reviews'], ['resource', 'Tools & guides'], ['task', 'Earn']] as const;
export function Explore() {
  const {views, data, member} = useApp();
  const d = data!;
  const [q, setQ] = useState(''), [kind, setKind] = useState<(typeof FILTERS)[number][0]>('all'), [fixtures, setFixtures] = useState(false);
  const needle = q.trim().toLowerCase();
  const hit = (...v: (string | undefined)[]) => !needle || v.some(x => x?.toLowerCase().includes(needle));
  const all = useMemo(() => listings(views, d, member.id).filter(l => (kind === 'all' || kind === l.offer.kind) && hit(l.offer.title, l.offer.brief, l.offer.host, l.view.community.name)), [views, d, member.id, kind, needle]);
  const real = all.filter(l => !l.fixture), tests = all.filter(l => l.fixture);
  const rows = fixtures ? [...real, ...tests] : real;
  const tasks = views.flatMap(v => v.tasks.filter(t => (kind === 'all' || kind === 'task') && (t.state === 'published' || t.my_submission_state) && !fixtureLike(t) && hit(t.title, t.description, v.community.name)).map(task => ({v, task})));
  const none = !rows.length && !tasks.length;
  return <div className="page">
    <div className="page-head"><h1>Find help</h1></div>
    <div className="row wrap" style={{marginBottom: 22}}>
      <label className="search"><Icon name="search" size={20} fill={false} /><span className="sr">Search</span><input className="input" value={q} onChange={e => setQ(e.target.value)} placeholder="Search experts, reviews, tools" /></label>
      <Segmented label="Filter by type" value={kind} onChange={setKind} options={FILTERS} />
    </div>
    {views.length === 0 ? <Welcome /> : none ? <Empty spot="search" title={needle || kind !== 'all' ? 'No match' : 'Nothing here yet'}>{(needle || kind !== 'all') && <Button tone="soft" onClick={() => { setQ(''); setKind('all'); }}>Clear filters</Button>}</Empty> : <>
      {(() => { const live = rows.filter(l => l.offer.kind === 'session'), other = rows.filter(l => l.offer.kind !== 'session'); return <div key={kind + needle + fixtures}>
        {live.length > 0 && <section className="section" style={{marginTop: 0}}>{kind === 'all' && <header><h2>Live help</h2></header>}<div className="experts">{live.map((l, i) => <ExpertRow key={l.key} l={l} data={d} i={i} />)}</div></section>}
        {other.length > 0 && <section className="section">{kind === 'all' && live.length > 0 && <header><h2>Reviews, tools & guides</h2></header>}<div className="experts">{other.map((l, i) => <ExpertRow key={l.key} l={l} data={d} i={i} />)}</div></section>}
      </div>; })()}
      {tasks.length > 0 && <section className="section"><header><h2>Earn</h2></header><div className="grid" style={{gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%,320px),1fr))'}}>{tasks.map(({v, task}) => <Ticket key={task.id} task={task} view={v} />)}</div></section>}
    </>}
    {tests.length > 0 && <p style={{textAlign: 'center', marginTop: 28}}><button className="link small" onClick={() => setFixtures(!fixtures)}>{fixtures ? 'Hide' : 'Show'} {tests.length} test {tests.length === 1 ? 'listing' : 'listings'}</button></p>}
  </div>;
}

/* ───────── Communities ───────── */
export function Communities({communityId, programmeId}: {communityId?: string; programmeId?: string}) {
  const {data, views, member} = useApp();
  const d = data!;
  const {fmt: fmtAsset} = useAssets();
  const [join, setJoin] = useState(false);
  const community = d.communities.find(c => c.id === communityId);
  if (!communityId) return <div className="page">
    <div className="page-head"><h1>Sponsors</h1><div className="row wrap"><Button tone="soft" small onClick={() => setJoin(true)}><Icon name="gift" size={16} fill={false} />Join</Button><a className="btn primary small" href="/app/organizer"><Icon name="plus" size={16} fill={false} />Start a campaign</a></div></div>
    {d.communities.length === 0 ? <Welcome /> : <div className="experts">{d.communities.map(c => { const vs = d.programmes.filter(v => v.community.id === c.id && v.programme.status === 'published'); return <CommunityCover key={c.id} id={c.id} name={c.name} role={c.role} offers={vs.reduce((n, v) => n + v.offers.filter(o => o.state === 'published' && o.host_id !== member.id).length, 0)} earn={vs.reduce((n, v) => n + v.tasks.filter(t => t.state === 'published').length, 0)} />; })}</div>}
    <JoinSheet open={join} onClose={() => setJoin(false)} />
  </div>;
  const all = d.programmes.filter(v => v.community.id === communityId);
  const programme = all.find(v => v.programme.id === programmeId);
  if (!community || (programmeId && !programme)) return <div className="page"><Empty spot="offline" title="This sponsor page is not available"><p>The link may need an invitation, or you may not be a member.</p><a className="btn soft" href="/app/communities">Your communities</a></Empty></div>;
  const scoped = views.filter(v => v.community.id === communityId && (!programmeId || v.programme.id === programmeId));
  const found = listings(scoped, d, member.id).filter(l => !l.fixture);
  const tasks = scoped.flatMap(v => v.tasks.filter(t => t.state === 'published' || t.my_submission_state).map(task => ({v, task})));
  const mineHere = scoped.flatMap(v => v.activity.filter(a => a.member_id === member.id).map(item => ({view: v, item})));
  const organizer = community.role === 'organizer';
  const leftBy = new Map<string, bigint>();
  for (const v of scoped) { const a = d.activation[v.programme.id]?.allowances[0], id = v.programme.settlementAssetId ?? 'CKB'; leftBy.set(id, (leftBy.get(id) ?? 0n) + (a ? BigInt(a.remaining) : v.offers.reduce((t, o) => t + (o.host_id === member.id ? 0n : allowanceFor(d, o).left), 0n))); }
  return <div className="page">
    <Crumbs items={[['Sponsors', '/app/communities'], [community.name]]} />
    <div className="page-head sponsor-head"><span className="face" aria-hidden="true"><Art seed={community.id} kind="community" /></span>
      <div className="grow"><h1>{programme?.programme.name ?? community.name}</h1><p className="muted">{programme ? community.name : `${found.length} services · ${tasks.length} ways to earn`}</p></div>
      {organizer && <a className="btn primary small" href="/app/organizer"><Icon name="store" size={16} fill={false} />Manage</a>}
    </div>
    {!programmeId && all.filter(v => v.programme.status === 'published').length > 1 && <div className="chips" style={{marginBottom: 18}}>{all.filter(v => v.programme.status === 'published').map(v => <a key={v.programme.id} className="chip" href={base(v)}>{v.programme.name}</a>)}</div>}
    {[...leftBy].filter(([, n]) => n > 0n).map(([id, n]) => <p className="notice warn" key={id} style={{marginBottom: 20}}><Icon name="shield" size={20} /><span><b>{fmtAsset(id)(String(n))} sponsored</b> for you. {community.name} pays the expert directly.</span></p>)}
    {found.length === 0 && tasks.length === 0 ? (organizer ? <Empty spot="community" title="Nothing published yet"><p>Publish a campaign, a service or a paid task so members have something to do.</p><a className="btn primary" href="/app/organizer">Open organizer workspace</a></Empty> : <Empty spot="community" title="Nothing here yet"><p>Your organizer has not published services or rewards. They will show up here.</p></Empty>) : <>
      {found.length > 0 && <div className="experts">{found.map((l, i) => <ExpertRow key={l.key} l={l} data={d} i={i} />)}</div>}
      {tasks.length > 0 && <section className="section"><header><h2>Ways to earn</h2></header><div className="grid" style={{gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%,320px),1fr))'}}>{tasks.map(({v, task}) => <Ticket key={task.id} task={task} view={v} />)}</div></section>}
      {mineHere.length > 0 && <section className="section"><header><h2>Your activity here</h2></header><div className="panel list" style={{padding: '4px 16px'}}>{mineHere.slice(0, 6).map(({view, item}) => <ActivityRow key={item.id} view={view} item={item} />)}</div></section>}
    </>}
  </div>;
}

/* ───────── Service detail + checkout ───────── */
const HOW: Record<string, [string, string][]> = {
  session: [['check', 'Set a spending limit'], ['live', 'Join live, charged by the half-minute'], ['stop', 'Stop any time']],
  review: [['check', 'Funds are held, not spent'], ['review', 'The expert delivers a review'], ['receipt', 'Pay only if it is accepted']],
  resource: [['check', 'Payment is verified'], ['resource', 'Delivered instantly'], ['receipt', 'Keep the receipt']],
};
export function ServicePage({view, offer, member}: {view: ProgrammeView; offer: Offer; member: Member}) {
  const {data, go} = useApp();
  const d = data!;
  const [sheet, setSheet] = useState(false);
  const info = kindInfo[offer.kind];
  const allow = allowanceFor(d, offer);
  const money = useAssetMoney(view.programme.settlementAssetId), token = (view.programme.settlementAssetId ?? 'CKB') !== 'CKB';
  const existing = view.activity.find(a => a.offer_id === offer.id && a.member_id === member.id && ['authorized', 'active', 'stopping'].includes(a.state));
  const own = offer.host_id === member.id;
  const external = /^[A-Za-z0-9_-]{43}$/.test(new URLSearchParams(location.search).get('planner') ?? '');
  const rememberPlanner = (id: string) => { const c = new URLSearchParams(location.search).get('planner'); if (c && /^[A-Za-z0-9_-]{43}$/.test(c)) sessionStorage.setItem('twillby:planner:' + id, c); };
  if (own) return <div className="page narrow">
    <h1>{offer.title}</h1><p>This is your service.</p>
    <div className="row wrap" style={{marginTop: 12}}>
      <a className="btn primary" href="/app/provider">Go to Expert desk</a>
      {offer.state === 'published' && <StopOffering offer={offer} onStopped={() => go('/app/provider')} />}
    </div>
  </div>;
  if (external && !existing) return <ExternalCheckout {...{view, offer, member, rememberPlanner}} />;
  return <div className="page">
    <Crumbs items={[['Find help', '/app/explore'], [offer.title]]} />
    <div className="cockpit">
      <div className="col" style={{gap: 20}}>
        <div>
          <div className="row wrap" style={{marginBottom: 10}}><span className="tag violet"><Icon name={info.icon} size={14} fill={false} />{info.label}</span>{allow.covers && <span className="tag sun">{view.community.name} pays</span>}</div>
          <h1>{offer.title}</h1>
          <p style={{marginTop: 10, fontSize: '1.05rem', color: 'var(--ink-2)', whiteSpace: 'pre-line'}}>{offer.brief}</p>
          <div className="row" style={{marginTop: 14}}><span className="avatar">{offer.host.slice(0, 1).toUpperCase()}</span><span><b>{offer.host}</b><br /><small className="faint">in {view.community.name}</small></span></div>
        </div>
        <ol className="hows">{HOW[offer.kind].map(([, text], i) => <li key={text}><span className="n">{i + 1}</span>{text}</li>)}</ol>
        {offer.kind === 'review' && <p className="notice"><Icon name="clock" size={20} /><span>The expert has <b>{offer.review_seconds >= 120 ? Math.round(offer.review_seconds / 60) + ' minutes' : offer.review_seconds + ' seconds'}</b> to deliver once you request it. {offer.outcome_authority === 'requester' ? 'You decide whether to accept the result.' : offer.outcome_authority === 'organizer' ? 'The organizer decides whether to accept it.' : offer.outcome_authority === 'product_verifier' ? 'The sponsor’s product checks the agreed result before releasing payment. Delivery and verification must fit within this window.' : 'The published checklist decides.'}</span></p>}
        {offer.requirements?.length > 0 && <div><h2 style={{fontSize: '1.1rem'}}>What you get</h2><ul style={{margin: '8px 0 0', paddingLeft: 20}}>{offer.requirements.map((l, i) => <li key={i}>{l}</li>)}</ul></div>}
      </div>
      <aside className="panel" style={{position: 'sticky', top: 84}}>
        <div className="num" style={{fontSize: '2rem', margin: '0 0 2px'}}>{money(offer.rateUnits ?? offer.rate_shannons)}</div>{token && <AssetNote asset={money.asset} who="customer" />}
        <p className="muted small" style={{marginBottom: 14}}>{offer.kind === 'session' ? `${sessionRate(offer.unit_seconds)}, only while it runs` : offer.kind === 'review' ? 'per review, released on acceptance' : 'one-time purchase'}</p>
        {existing ? <a className="btn primary block" href={receiptPath(view, existing.id)} onClick={() => rememberPlanner(existing.id)}>Continue {info.label.toLowerCase()}</a>
          : offer.kind === 'session' && offer.provider_availability && offer.provider_availability.availability !== 'reachable' ? <p className="notice warn" role="status"><Icon name="alert" size={20} />This expert is not reachable right now. Try again in a moment, or pick someone else.</p>
          : offer.available === false ? <p className="notice warn" role="status"><Icon name="alert" size={20} />{offer.availabilityReason ?? 'This service is not available right now.'}</p>
          : allow.covers || d.personalReady ? <>
              {allow.covers ? <p className="notice warn" style={{marginBottom: 12}}><Icon name="shield" size={20} /><span><b>{view.community.name} pays.</b> {money(String(allow.pool))} left from your sponsor.</span></p>
                : <p className="notice good" style={{marginBottom: 12}}><Icon name="lock" size={20} /><span>You will pay from <b>your own account</b>.</span></p>}
              <Button tone="primary" block onClick={() => setSheet(true)}>{info.verb}</Button></>
          : <div className="col"><p className="notice"><Icon name="gift" size={20} /><span>{allow.shared ? (allow.reason === 'Not covered by your sponsor' ? <><b>{view.community.name} has not added this service to your help yet.</b> Ask them to add it{token ? '.' : ', or set up your own account to pay.'}</> : <><b>{allow.reason || 'Your sponsor does not cover this.'}.</b> You have {money(String(allow.left))} left. Ask {view.community.name} to top it up{token ? '.' : ', or set up your own account to pay.'}</>) : token ? 'This service is paid in ' + (money.asset?.symbol ?? 'another asset') + ', which only a sponsor can cover. Ask ' + view.community.name + ' to sponsor it for you.' : 'Ask an organizer to sponsor this service for you, or set up your own account to pay.'}</span></p>{!token && <a className="btn soft block" href="/app/wallet">Set up my account</a>}</div>}
        <p className="tiny faint" style={{marginTop: 12}}>{offer.kind === 'session' ? 'You can stop future charges at any time. Payments already committed are checked to completion.' : 'You always see the exact limit before you approve anything.'}</p>
      </aside>
    </div>
    {!existing && !own && offer.available !== false && !(offer.kind === 'session' && offer.provider_availability && offer.provider_availability.availability !== 'reachable') && (allow.covers || (d.personalReady && !token)) && <div className="buybar"><span className="num">{money(offer.rateUnits ?? offer.rate_shannons)}<small>{offer.kind === 'session' ? ` / ${offer.unit_seconds}s` : ''}</small></span><Button tone="primary" onClick={() => setSheet(true)}>{info.verb}</Button></div>}
    <Checkout open={sheet} onClose={() => setSheet(false)} {...{view, offer, member, rememberPlanner}} />
  </div>;
}

/** Create (or resume) the spending authorization. The idempotency key is persisted so a retry can never double-authorize.
 *  A sponsored request can carry a problem (blockerId): it is filed first, once, then linked in the same authorization. */
export async function authorize({view, offer, member, funding, cap, brief, blockerId, rememberPlanner, go, refresh, close}: {view: ProgrammeView; offer: Offer; member: Member; funding: 'sponsored' | 'personal'; cap: string; brief?: Draft; blockerId?: string; rememberPlanner: (id: string) => void; go: (p: string) => void; refresh: () => Promise<void>; close?: () => void}) {
  const key = 'twillby:commerce-authorization:' + offer.id + ':' + member.id;
  let saved = JSON.parse(localStorage.getItem(key) || 'null');
  if (saved && view.activity.some(a => a.idempotency_key === saved.key && ['finished', 'failed'].includes(a.state))) saved = null;
  if (saved && (saved.cap !== cap || saved.funding !== funding)) throw Error('Check your earlier request before changing the funding or limit.');
  if (!saved) { saved = {key: crypto.randomUUID(), cap, funding}; localStorage.setItem(key, JSON.stringify(saved)); }
  let linked = funding === 'sponsored' ? blockerId : undefined;
  if (!linked && funding === 'sponsored' && brief) linked = await ensureBlocker(view.programme.id, brief);
  const agreement = await api<{id: string}>('/commerce/agreements', 'POST', {offerId: offer.id, ...saved, ...(view.programme.settlementAssetId ? {settlementAssetId: view.programme.settlementAssetId} : {}), confirm: true, ...(linked ? {blockerId: linked} : {})});
  rememberPlanner(agreement.id); saveDraft(null);
  close?.(); go(receiptPath(view, agreement.id));
  if (offer.kind === 'resource' && funding === 'sponsored') await api('/commerce/agreements/' + agreement.id + '/start', 'POST', {});
  void refresh();
}

function Checkout({open, onClose, view, offer, member, rememberPlanner}: {open: boolean; onClose: () => void; view: ProgrammeView; offer: Offer; member: Member; rememberPlanner: (id: string) => void}) {
  const {data, run, go, refresh} = useApp();
  const d = data!;
  const money = useAssetMoney(view.programme.settlementAssetId), token = (view.programme.settlementAssetId ?? 'CKB') !== 'CKB';
  // The network fee is a CKB charge; token routes carry none, and a token service can only be sponsored.
  const fee = token ? 0n : BigInt(d.status.maxFeeShannons);
  const [busy, act] = useAction(run);
  const allow = allowanceFor(d, offer);
  const sponsoredOk = allow.covers;
  const [funding, setFunding] = useState<'sponsored' | 'personal'>(sponsoredOk || token ? 'sponsored' : 'personal');
  const [selectedUnits, setUnits] = useState<number | null>(null);
  const mine = useMyBlockers(0);
  const openHere = mine.items.filter(x => x.programmeId === view.programme.id && isOpen(x.blocker)).map(x => x.blocker);
  const [problemChoice, setProblemChoice] = useState<string | null>(null);
  const picked = problemChoice === null ? openHere[0]?.id : openHere.find(problem => problem.id === problemChoice)?.id;
  const needsBrief = !!allow.shared && funding === 'sponsored' && (offer.kind !== 'resource' || !!allow.shared.return_url);
  const [brief, setBrief] = useState<Draft>(() => loadDraft() ?? emptyDraft());
  const briefed = !!picked || draftReady(brief);
  const [phase, setPhase] = useState<'brief' | 'pay'>(() => needsBrief && !briefed ? 'brief' : 'pay');
  useEffect(() => {
    if (!open) return;
    setProblemChoice(null);
    setUnits(null);
    setPhase(needsBrief ? 'brief' : 'pay');
  }, [open]);
  const charge = BigInt(offer.rateUnits ?? offer.rate_shannons) + fee;
  const maxFit = funding === 'sponsored' ? maxSessionIntervals(offer.max_units, allow.left, charge) : offer.max_units;
  const units = offer.kind === 'session' ? Math.max(1, Math.min(selectedUnits ?? maxFit, maxFit)) : 1;
  const cap = String(charge * BigInt(units));
  const covering = funding === 'sponsored' && allow.left >= BigInt(cap);
  const blocked = funding === 'sponsored' ? !covering : !d.personalReady;
  const chosen = picked ? openHere.find(b => b.id === picked) : undefined;
  const submit = (e: React.FormEvent) => {
    e.preventDefault(); if (blocked) return;
    void act(async () => {
      await authorize({view, offer, member, funding, cap, blockerId: needsBrief ? picked : undefined, brief: needsBrief && !picked && draftReady(brief) ? brief : undefined, rememberPlanner, go, refresh, close: onClose});
    });
  };
  if (phase === 'brief') return <Sheet open={open} onClose={onClose} title="What are you stuck on?">
    {mine.loading && !mine.value && <p role="status">Checking for your earlier problems…</p>}
    {mine.error && <p className="notice warn" role="status">We couldn’t check your earlier problems. <button className="link" type="button" onClick={() => void mine.reload()}>Try again</button></p>}
    <Continue open={openHere} value={picked} onPick={id => setProblemChoice(id ?? '')} />
    {!picked && <BlockerForm value={brief} onChange={v => { setBrief(v); saveDraft(v); }} />}
    <Button tone="primary" block disabled={!briefed} onClick={() => setPhase('pay')}>Continue</Button></Sheet>;
  return <Sheet open={open} onClose={onClose} title={offer.title}>
    <form className="form" onSubmit={submit}>
      {needsBrief && briefed && <div className="brief-chip"><span className="grow"><small>Your problem</small><b>{chosen ? issueTitle(chosen.issue) : issueTitle(brief.issue)}</b></span><button type="button" className="link small" onClick={() => setPhase('brief')}>Edit</button></div>}
      <div className="choice" role="radiogroup" aria-label="Who pays">
        <label><input type="radio" name="f" checked={funding === 'sponsored'} disabled={!sponsoredOk} onChange={() => { setFunding('sponsored'); setUnits(null); }} /><span className="sw sponsored" /><span className="grow"><b>Sponsored by {view.community.name}</b><br /><small className="muted">{sponsoredOk ? `${money(String(allow.pool))} left from your sponsor${allow.shared ? ' · until ' + new Date(allow.shared.expires_at).toLocaleDateString(undefined, {month: 'short', day: 'numeric'}) : ''}` : allow.reason || 'Not sponsored for you'}</small></span></label>
        <label><input type="radio" name="f" checked={funding === 'personal'} disabled={!d.personalReady || token} onChange={() => { setFunding('personal'); setUnits(null); }} /><span className="sw personal" /><span className="grow"><b>My account</b><br /><small className="muted">{token ? 'Not available for ' + (money.asset?.symbol ?? 'this asset') : d.personalReady ? 'Your own funds' : 'Not set up yet'}</small></span></label>
      </div>
      {offer.kind === 'session' && <div><div className="stepper">
        <button type="button" aria-label="Shorten session" disabled={units <= 1} onClick={() => setUnits(units - 1)}>−</button>
        <div className="v"><b>{durationText(units * offer.unit_seconds)}</b><small className="muted">Longest time</small></div>
        <button type="button" aria-label="Lengthen session" disabled={units >= maxFit} onClick={() => setUnits(units + 1)}>+</button>
      </div><p className="small faint" style={{marginTop: 8}}>You only pay for time you actually use.</p></div>}
      {funding === 'sponsored' ? <div className="panel flat col" style={{gap: 6}}><div className="row between"><span>You pay</span><b className="num">0 {money.asset?.symbol ?? ''}</b></div><div className="row between muted small"><span>{view.community.name} covers up to{token ? '' : ' (fees included)'}</span><span className="num">{money(cap)}</span></div></div>
        : <div className="panel flat row between"><span className="muted">Most you can be charged, fees included</span><span className="num" style={{fontSize: '1.25rem'}}>{money(cap)}</span></div>}
      {funding === 'sponsored' && !covering && <p className="notice warn" role="status">Choose a shorter session to fit your sponsorship.</p>}
      <Button tone="primary" block busy={busy} disabled={blocked || (needsBrief && !briefed)}>{busy ? 'Sending…' : funding === 'sponsored' ? (offer.kind === 'resource' ? 'Get resource' : offer.kind === 'session' ? 'Start session' : 'Request help') : 'Approve payment'}</Button>
      <p className="tiny faint" style={{textAlign: 'center'}}>{offer.kind === 'review' ? 'Funds are held and paid only if you accept the review.' : offer.kind === 'resource' ? 'You are charged once, when it is delivered.' : 'Nothing is charged until the session runs.'}{funding === 'sponsored' ? ' Anything unused stays with your sponsor.' : ''}</p>
    </form>
  </Sheet>;
}

/* ───────── Contribution ───────── */
export function ContributionPage({task, view, member}: {task: CommunityTask; view: ProgrammeView; member: Member}) {
  const {run, refresh, toast} = useApp();
  const [busy, act] = useAction(run);
  const active = task.state === 'published' && (!task.closes_at || Date.parse(task.closes_at) > Date.now()) && task.approved_awards < task.max_awards;
  const step = task.my_reward_state === 'paid' ? 4 : task.my_reward_state === 'approved_unpaid' ? 3 : task.my_submission_state === 'submitted' ? 2 : task.my_submission_state ? 2 : 1;
  const rejected = task.my_submission_state === 'rejected';
  const steps: [string, string][] = [['Submit your work', 'No wallet needed'], ['Organizer reviews', 'You will see the decision here'], ['Reward approved', 'Promised, not yet in your account'], ['Reward received', 'Paid, and yours to keep']];
  return <div className="page"><Crumbs items={[['Sponsors', '/app/communities'], [view.community.name, base(view)], [task.title]]} />
    <div className="cockpit">
      <div className="col" style={{gap: 18}}>
        <div className="ticket" style={{minHeight: 150}}><div className="stub" style={{width: 150}}><span className="num" style={{fontSize: '2rem'}}>{money(task.reward_each).replace(' CKB', '')}</span><small>CKB per approved contribution</small></div>
          <div className="info"><span className="tag mint" style={{alignSelf: 'flex-start'}}><Icon name="task" size={14} fill={false} />Funded contribution</span><h1 style={{fontSize: '1.5rem'}}>{task.title}</h1><span className="small faint">{view.community.name} · {task.max_awards - task.approved_awards} of {task.max_awards} rewards left</span></div></div>
        <div><h2>The brief</h2><p style={{marginTop: 8, whiteSpace: 'pre-line', color: 'var(--ink-2)'}}>{task.description}</p></div>
        {task.my_submission_state ? <p className={'notice ' + (rejected ? 'bad' : 'good')} role="status"><Icon name={rejected ? 'alert' : 'check'} size={20} /><span>{task.my_reward_state === 'paid' ? 'Reward received. It is yours.' : task.my_reward_state === 'approved_unpaid' ? 'Approved. It appears in Money once the payment completes.' : rejected ? 'This contribution was not accepted.' : 'Submitted. The organizer will review it.'}</span></p>
          : active && view.community.role === 'member' ? <form className="form panel" onSubmit={e => { e.preventDefault(); if (busy) return; const work = String(new FormData(e.currentTarget).get('work')); void act(async () => {
              const key = 'twillby:submission:' + task.id + ':' + member.id; const idempotencyKey = localStorage.getItem(key) ?? crypto.randomUUID(); localStorage.setItem(key, idempotencyKey);
              await api('/tasks/' + task.id + '/submissions', 'POST', {idempotencyKey, contribution: work}); await refresh(); toast('Submitted. The organizer will review it.');
            }); }}><label className="field">Your contribution<textarea name="work" required minLength={20} maxLength={10000} rows={7} placeholder="What did you do, and what is the useful result?" /><small>At least 20 characters.</small></label><Button tone="primary" busy={busy}>{busy ? 'Submitting…' : 'Submit contribution'}</Button></form>
          : <p className="notice">{view.community.role === 'organizer' ? 'You organize this community. Review submissions in the organizer workspace.' : 'This opportunity is not accepting new submissions.'}</p>}
      </div>
      <aside className="panel"><h3 style={{marginBottom: 16}}>How you get paid</h3>
        <ol className="steps" style={{margin: 0, padding: 0}}>{steps.map(([t, s], i) => <li key={t} className={rejected && i === 1 ? 'bad' : i + 1 < step ? 'done' : i + 1 === step ? 'now' : ''}>{t}<small>{s}</small></li>)}</ol></aside>
    </div></div>;
}
