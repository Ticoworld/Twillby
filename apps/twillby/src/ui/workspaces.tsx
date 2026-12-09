import React, {useEffect, useState} from 'react';
import {api} from '../api.js';
import {ckbToShannons} from '../money.js';
import type {Activation, ProgrammeView} from '../consumer-data.js';
import {Icon} from './art.js';
import {Amount, Button, Empty, Segmented, Sheet, Skeletons, kindInfo, money, receiptPath, useApp, useAction, useFetch, type Member} from './core.js';
import {CampaignWizard} from './campaign-wizard.js';
import {GoalPanel, InviteSheet, Recipients} from './invitations.js';
import {activationApi} from './activation.js';
import {Integration} from './integration.js';
import {ExpertDesk} from './expert-desk.js';
import {OutcomeReport} from './outcome-report.js';
import {Budget, ProviderEnroll, TreasuryPanel} from './panels.js';
import {FundingPanel} from './funding.js';
import {ActivityRow} from './widgets.js';

const form = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<string, string>; };
function ProgrammePicker({views, value, onChange}: {views: ProgrammeView[]; value: string; onChange: (id: string) => void}) {
  if (views.length < 2) return null;
  return <label className="field" style={{maxWidth: 360, marginBottom: 18}}>Campaign<select value={value} onChange={e => onChange(e.target.value)}>{views.map(v => <option key={v.programme.id} value={v.programme.id}>{v.community.name} · {v.programme.name}</option>)}</select></label>;
}

/* ───────── Organizer ───────── */
const OTABS = [['overview', 'Campaign'], ['outcomes', 'Outcomes'], ['access', 'Recipients'], ['offers', 'Experts & services'], ['connect', 'Your product'], ['rewards', 'Rewards']] as const;
export function Organizer() {
  const {data} = useApp();
  const d = data!;
  const orgs = d.communities.filter(c => c.role === 'organizer');
  const views = d.programmes.filter(v => v.community.role === 'organizer');
  const [sel, setSel] = useState(''), [tab, setTab] = useState<(typeof OTABS)[number][0]>('overview'), [create, setCreate] = useState(false);
  const view = views.find(v => v.programme.id === sel) ?? views[0];
  const {run, refresh} = useApp();
  if (!orgs.length) return <div className="page"><div className="page-head"><h1>Activation campaigns</h1></div><Empty spot="community" title="No campaign yet"><p>Start one to fund expert help for users who are stuck, within a budget you control.</p><Button tone="primary" onClick={() => setCreate(true)}><Icon name="plus" size={18} fill={false} />Create a campaign</Button></Empty><CampaignWizard open={create} onClose={() => setCreate(false)} /></div>;
  return <div className="page">
    <div className="page-head"><div><h1>Activation campaigns</h1><p>{orgs.map(o => o.name).join(', ')}</p></div><Button tone="soft" small onClick={() => setCreate(true)}><Icon name="plus" size={16} fill={false} />New campaign</Button></div>
    {!view ? <div className="col"><Empty spot="community" title="Fund your first campaign"><p>You organize {orgs.length === 1 ? orgs[0].name : 'these communities'}, but no programme exists yet. Connect a treasury and create one.</p></Empty>{orgs.map(c => <div className="panel" key={c.id}><h2>{c.name}</h2><TreasuryPanel communityId={c.id} run={run} refresh={refresh} /></div>)}</div> : <>
      <ProgrammePicker views={views} value={view.programme.id} onChange={setSel} />
      <div className="workspace-tabs"><Segmented label="Campaign sections" value={tab} onChange={setTab} options={OTABS} /><span className={'tag ' + (view.programme.status === 'published' ? 'mint' : 'sun')}>{view.programme.status}</span></div>
      {tab === 'overview' && <Overview view={view} orgs={orgs} onConnect={() => setTab('connect')} />}
      {tab === 'outcomes' && <OutcomeReport key={view.programme.id} view={view} />}
      {tab === 'access' && <div className="col" style={{gap: 24}}><Recipients key={view.programme.id} view={view} /><details className="more"><summary>Single-service access</summary><Access key={view.programme.id} view={view} /></details></div>}
      {tab === 'offers' && <OrgOffers view={view} />}
      {tab === 'connect' && <Integration key={view.programme.id} view={view} />}
      {tab === 'rewards' && <Rewards key={view.programme.id} view={view} />}
    </>}
    <CampaignWizard open={create} onClose={() => setCreate(false)} />
  </div>;
}

function Overview({view, orgs, onConnect}: {view: ProgrammeView; orgs: {id: string; name: string}[]; onConnect: () => void}) {
  const {run, refresh, toast} = useApp();
  const [busy, act] = useAction(run);
  const [invite, setInvite] = useState(false);
  const pid = view.programme.id, published = view.programme.status === 'published';
  const act1 = useFetch(() => api<Activation>('/commerce/programmes/' + pid + '/activation'), [pid], 30000);
  const met = useFetch(() => published ? activationApi.metrics(pid) : Promise.resolve(null), [pid, published], 30000);
  const m = met.value;
  const milestone = act1.value?.milestone?.definition ?? null;
  return <div className="bench">
    <div className="col" style={{gap: 18}}>
    <Budget key={pid} id={pid} />
    <FundingPanel communityId={view.community.id} />
    <div className="panel"><h2>Outcomes</h2>
      {met.loading && !m && published ? <div className="skel" style={{height: 120}} /> : <dl className="outcomes">
        <div><dt>Spent on problems</dt><dd className="num">{m ? money(m.blocker_linked_spent_shannons) : '—'}</dd></div>
        <div><dt>Confirmed resolved</dt>{m ? <dd className="num">{m.confirmed_resolved_blockers}</dd> : <dd className="na">Not yet recorded</dd>}</div>
        <div><dt>Sponsor marked goal achieved</dt>{m ? <dd className="num">{m.blockers_with_achieved_milestone}</dd> : <dd className="na">Not yet recorded</dd>}</div>
        {m?.verified_milestones != null && <div><dt>Verified by product</dt><dd className="num">{m.verified_milestones}</dd></div>}
        {m?.cost_per_verified_milestone_shannons != null && <div><dt>Cost per verified milestone</dt><dd className="num">{money(m.cost_per_verified_milestone_shannons)}</dd></div>}
        <div><dt>Cost per confirmed resolution</dt>{m?.cost_per_confirmed_resolution_shannons ? <dd className="num">{money(m.cost_per_confirmed_resolution_shannons.split('.')[0])}</dd> : <dd className="na">Not yet available</dd>}</div>
      </dl>}</div>
    </div>
    <div className="col" style={{gap: 18}}>
    <GoalPanel programmeId={pid} milestone={milestone} reload={act1.reload} />
    {published && <div className="panel col"><h2>Inside your product</h2><p className="muted" style={{margin: 0}}>Offer funded help at the moment a customer gets stuck, from your own app.</p><div><Button tone="soft" small onClick={onConnect}>Set up the integration</Button></div></div>}
    <div className="panel col"><h2>{view.programme.name}</h2>
      {view.programme.status === 'draft' && <><p className="muted">This campaign is a draft. Activate it so invited customers can see the experts you approved.</p><div><Button tone="primary" busy={busy} onClick={() => void act(async () => { await api('/programmes/' + pid + '/publish', 'POST', {}); await refresh(); toast('Campaign active.'); })}>Activate campaign</Button></div></>}
      {published && <><p className="muted">Create a funded invitation. The customer signs in and lands on their allowance.</p>
        <div className="row wrap"><Button tone="soft" onClick={() => setInvite(true)} disabled={!milestone}><Icon name="link" size={18} fill={false} />Invite a customer</Button>{!milestone && <small className="muted">Set the goal first.</small>}</div></>}
    </div>
    <div className="panel"><h2 style={{marginBottom: 10}}>Connect funding or start another</h2>{orgs.filter(o => o.id === view.community.id).map(o => <TreasuryPanel key={o.id} communityId={o.id} run={run} refresh={refresh} />)}</div>
    </div>
    <InviteSheet view={view} open={invite} onClose={() => setInvite(false)} milestone={!!milestone} onIssued={() => void act1.reload()} />
  </div>;
}

function Access({view}: {view: ProgrammeView}) {
  const {run, refresh, toast} = useApp();
  const [busy, act] = useAction(run);
  const grants = useFetch(() => api<any[]>('/commerce/programmes/' + view.programme.id + '/sponsorships'), [view.programme.id], 5000);
  const people = useFetch(() => api<{id: string; display_name: string}[]>('/communities/' + view.community.id + '/members'), [view.community.id]);
  const published = view.offers.filter(o => o.state === 'published');
  return <div className="cockpit">
    <div className="panel"><h2>Who has access</h2><p className="small muted" style={{marginBottom: 6}}>A limit is permission to use a service, not cash. Revoking stops new charges; reserved payments stay until reconciled.</p>
      {grants.loading ? <Skeletons rows={2} h={60} /> : !(grants.value ?? []).length ? <Empty spot="activity" title="Nobody has access yet"><p>Give a recipient a limit for an approved service and it appears here.</p></Empty> :
        <div className="list">{grants.value!.map(g => { const gone = g.revoked_at || new Date(g.expires_at).getTime() <= Date.now(); return <div className="item" key={g.id} style={{flexWrap: 'wrap'}}><span className="dot sun"><Icon name="shield" size={20} /></span><span className="grow"><b>{g.title} · {g.display_name}</b><small>{money(g.spending_limit)} limit · {money(g.reserved)} reserved · {money(g.spent)} spent · {g.revoked_at ? 'Revoked' : gone ? 'Expired' : 'Expires ' + new Date(g.expires_at).toLocaleString()}</small></span>
          {!g.revoked_at && <Button tone="line" small busy={busy} onClick={() => void act(async () => { await api('/commerce/sponsorships/' + g.id + '/revoke', 'POST', {}); await grants.reload(); await refresh(); })}>Revoke</Button>}</div>; })}</div>}</div>
    <form className="panel form" onSubmit={e => { const v = form(e); void act(async () => { await api('/commerce/offers/' + v.offer + '/sponsorships', 'POST', {memberId: v.member, limit: ckbToShannons(v.limit), expiresAt: new Date(Date.now() + 86400000).toISOString()}); await grants.reload(); toast('Access granted for 24 hours.'); }); }}>
      <h2>Give access</h2>
      {!published.length ? <p className="notice">Approve an expert or service first, then give recipients access to it.</p> : people.error ? <p className="notice bad">Members could not be loaded.</p> : !(people.value ?? []).length ? <p className="notice">No recipients yet. Share an invitation from the Campaign tab.</p> : <>
        <label className="field">Expert or service<select name="offer">{published.map(o => <option key={o.id} value={o.id}>{o.title}</option>)}</select></label>
        <label className="field">Recipient<select name="member">{people.value!.map(p => <option key={p.id} value={p.id}>{p.display_name}</option>)}</select></label>
        <label className="field">24-hour limit (CKB)<input name="limit" inputMode="decimal" required /></label>
        <Button tone="sun" busy={busy}>Give access</Button></>}
    </form>
  </div>;
}

/** Organizer: a private link for an expert. They join, publish a service, and it waits here for approval. */
function InviteExpert({view}: {view: ProgrammeView}) {
  const {run, toast} = useApp();
  const [busy, act] = useAction(run);
  const [url, setUrl] = useState('');
  const make = () => act(async () => { const r = await api<{token: string}>('/programmes/' + view.programme.id + '/invitations', 'POST', {}); setUrl(new URL('/app/join/' + r.token + '?as=expert', location.origin).href); });
  return <div className="panel col"><h2>Invite an expert</h2>
    <ol className="small muted" style={{margin: 0, paddingLeft: 18, display: 'grid', gap: 4}}><li>Send them a private link (valid for 7 days).</li><li>They sign up and set up an expert profile.</li><li>They publish a service. It appears here for your approval.</li></ol>
    {url ? <div className="row"><input className="input" readOnly value={url} onFocus={e => e.currentTarget.select()} aria-label="Expert invitation link" /><Button tone="primary" small onClick={() => { void navigator.clipboard?.writeText(url); toast('Link copied'); }}><Icon name="copy" size={16} fill={false} />Copy</Button></div>
      : <div><Button tone="soft" small busy={busy} disabled={view.programme.status !== 'published'} onClick={() => void make()}>Create expert link</Button></div>}
    {view.programme.status !== 'published' && <small className="muted">Activate the campaign first.</small>}
  </div>;
}

function OrgOffers({view}: {view: ProgrammeView}) {
  const {run, refresh} = useApp();
  const [busy, act] = useAction(run);
  const drafts = view.offers.filter(o => o.state === 'draft'), live = view.offers.filter(o => o.state === 'published');
  if (!view.offers.length) return <div className="col" style={{gap: 18}}><Empty spot="community" title="Choose who helps your customers"><p>Experts publish services to your campaign and you approve them. Invite the people you trust, or offer a service yourself from the expert desk.</p><a className="btn soft" href="/app/provider">Offer a service myself</a></Empty><InviteExpert view={view} /></div>;
  return <div className="col" style={{gap: 18}}>
    <InviteExpert view={view} />
    {drafts.length > 0 && <div className="panel"><h2>Waiting for your approval</h2><div className="list">{drafts.map(o => <div className="item" key={o.id}><span className="dot"><Icon name={kindInfo[o.kind].icon} size={20} /></span><span className="grow"><b>{o.title}</b><small>{kindInfo[o.kind].label} · {o.host} · {money(o.rate_shannons)}</small></span><Button tone="primary" small busy={busy} onClick={() => void act(async () => { await api('/commerce/offers/' + o.id + '/publish', 'POST', {}); await refresh(); })}>Approve and publish</Button></div>)}</div></div>}
    <div className="panel"><h2>Approved</h2>{live.length ? <div className="list">{live.map(o => <a className="item" key={o.id} href={'/app/communities/' + view.community.id + '/programmes/' + view.programme.id + '/services/' + o.id}><span className="dot"><Icon name={kindInfo[o.kind].icon} size={20} /></span><span className="grow"><b>{o.title}</b><small>{kindInfo[o.kind].label} · {o.host}</small></span><span className="num">{money(o.rate_shannons)}</span></a>)}</div> : <p className="muted">None published yet.</p>}</div>
  </div>;
}

function Rewards({view}: {view: ProgrammeView}) {
  const {run, refresh, toast} = useApp();
  const [busy, act] = useAction(run);
  const [reviewing, setReviewing] = useState<string>('');
  const [open, setOpen] = useState(false);
  const subs = useFetch(() => reviewing ? api<any[]>('/tasks/' + reviewing + '/submissions') : Promise.resolve([]), [reviewing]);
  const ready = view.programme.status === 'published';
  return <div className="cockpit">
    <div className="col" style={{gap: 14}}>
      <div className="row between"><h2>Rewards for contributions</h2><Button tone="primary" small onClick={() => setOpen(true)}><Icon name="plus" size={16} fill={false} />New task</Button></div>
      {!view.tasks.length ? <Empty spot="earnings" title="No tasks yet"><p>Create a task with a reward. Publishing reserves its maximum budget from the programme.</p></Empty> : view.tasks.map(t => <div className="panel" key={t.id}>
        <div className="row wrap between"><div><span className={'tag ' + (t.state === 'published' ? 'mint' : '')}>{t.state}</span> <span className="small faint">{t.approved_awards}/{t.max_awards} awards · {t.submission_count} submissions</span><h3 style={{marginTop: 6}}>{t.title}</h3></div><span className="num" style={{fontSize: '1.2rem'}}>{money(t.reward_each)}</span></div>
        <p className="muted small" style={{margin: '6px 0 12px'}}>{t.description}</p>
        <div className="row wrap">
          {t.state === 'draft' && <Button tone="primary" small disabled={!ready} busy={busy} onClick={() => void act(async () => { await api('/tasks/' + t.id + '/publish', 'POST', {}); await refresh(); })}>{ready ? 'Publish and reserve budget' : 'Publish the programme first'}</Button>}
          {t.state === 'published' && <><Button tone="soft" small onClick={() => setReviewing(t.id)}>Review submissions</Button><Button tone="line" small busy={busy} onClick={() => void act(async () => { await api('/tasks/' + t.id + '/close', 'POST', {}); await refresh(); })}>Close task</Button></>}
        </div></div>)}
    </div>
    <div className="panel"><h2>Submissions</h2>{!reviewing ? <p className="muted small">Choose "Review submissions" on a published task.</p> : subs.loading ? <Skeletons rows={2} h={80} /> : !(subs.value ?? []).length ? <p className="muted small">No submissions to review.</p> : <div className="col">{subs.value!.map(s => <div className="panel flat" key={s.id}><b>{s.display_name}</b> <span className="tag">{s.state}</span><p className="small" style={{margin: '8px 0', whiteSpace: 'pre-wrap'}}>{s.contribution}</p>
      {s.state === 'submitted' && <div className="row wrap"><Button tone="mint" small busy={busy} onClick={() => void act(async () => { await api('/task-submissions/' + s.id + '/review', 'POST', {decision: 'approve'}); await subs.reload(); await refresh(); })}>Approve reward</Button><Button tone="line" small busy={busy} onClick={() => void act(async () => { await api('/task-submissions/' + s.id + '/review', 'POST', {decision: 'reject'}); await subs.reload(); await refresh(); })}>Reject</Button></div>}
      {s.reward_state === 'approved_unpaid' && <p className="tiny faint">Approved, unpaid. Not spendable until it settles.</p>}</div>)}</div>}</div>
    <Sheet open={open} onClose={() => setOpen(false)} title="Create a funded task">
      <form className="form" onSubmit={e => { const v = form(e); void act(async () => { await api('/programmes/' + view.programme.id + '/tasks', 'POST', {title: v.title, description: v.description, rewardEach: ckbToShannons(v.rewardEach), maxAwards: Number(v.maxAwards), closesAt: v.closesAt || undefined}); await refresh(); setOpen(false); toast('Task draft created.'); }); }}>
        <label className="field">Title<input name="title" maxLength={120} required /></label>
        <label className="field">Brief<textarea name="description" maxLength={10000} rows={4} required /></label>
        <div className="two"><label className="field">Reward each (CKB)<input name="rewardEach" inputMode="decimal" placeholder="0.5" required /></label><label className="field">Max awards<input name="maxAwards" type="number" min="1" max="1000" required /></label></div>
        <label className="field">Deadline (optional)<input name="closesAt" type="datetime-local" /></label>
        <p className="small muted">Drafting reserves nothing. Publishing checks treasury capacity and commits the maximum reward budget.</p>
        <Button tone="primary" busy={busy}>Create draft</Button></form>
    </Sheet>
  </div>;
}

/* ───────── Provider ───────── */
export function Provider({member}: {member: Member}) {
  const {data, run, refresh} = useApp();
  const d = data!;
  const views = d.programmes;
  const mineOffers = views.flatMap(v => v.offers.filter(o => o.host_id === member.id).map(o => ({v, o})));
  const incoming = views.flatMap(v => v.activity.filter(a => a.host_id === member.id).map(item => ({view: v, item}))).sort((a, b) => Date.parse(b.item.created_at) - Date.parse(a.item.created_at));
  const profiles = useFetch(() => api<any[]>('/commerce/profiles'), []);
  const [sheet, setSheet] = useState(false);
  const enrolled = (profiles.value ?? []).length > 0;
  const reload = async () => { await refresh(); await profiles.reload(); };
  const firstRun = !profiles.loading && !enrolled && incoming.length === 0 && mineOffers.length === 0;
  return <div className="page">
    <div className="page-head"><h1>Expert workspace</h1><Button tone="primary" small onClick={() => setSheet(true)} disabled={!enrolled} title={enrolled ? undefined : 'Add a payout account first'}><Icon name="plus" size={16} fill={false} />New service</Button></div>
    {firstRun ? <ExpertStart /> : <ExpertDesk cases={incoming} />}
    <div className="bench" style={{marginTop: 28}}>
      {!firstRun && <section><h2 style={{marginBottom: 10}}>Your services</h2>
        {profiles.loading ? <Skeletons rows={2} h={64} /> : !mineOffers.length ? <div className="stub-empty"><Icon name="plus" size={22} fill={false} /><b>{enrolled ? 'Publish your first service' : 'No services yet'}</b>{enrolled ? <Button tone="primary" small onClick={() => setSheet(true)}>New service</Button> : <small>Add a payout account to start</small>}</div> :
          <div className="panel list" style={{padding: '4px 16px'}}>{mineOffers.map(({v, o}) => <a className="item" key={o.id} href={'/app/communities/' + v.community.id + '/programmes/' + v.programme.id + '/services/' + o.id}><span className="dot"><Icon name={kindInfo[o.kind].icon} size={20} /></span><span className="grow"><b>{o.title}</b><small>{kindInfo[o.kind].label} · {v.community.name}</small></span><span className="num">{money(o.rate_shannons)}</span><span className={'status ' + (o.state === 'published' ? 'on' : 'wait')}>{o.state === 'published' ? 'Live' : 'Awaiting approval'}</span></a>)}</div>}</section>}
      <section><div className="panel"><div className="row between"><b>Payout account</b><span className={'status ' + (enrolled ? 'on' : 'wait')}>{enrolled ? 'Verified' : 'Not added'}</span></div>
        {enrolled && <p className="small muted" style={{margin: '6px 0 0'}}>{(profiles.value ?? []).map(p => p.name).join(', ')}</p>}
        <ProviderEnroll run={run} refresh={reload} open={enrolled ? false : undefined} label={enrolled ? 'Add another' : 'Add payout account'} /></div></section>
    </div>
    <PublishSheet open={sheet} onClose={() => setSheet(false)} profiles={profiles.value ?? []} views={views} />
  </div>;
}

/** First run for an independent expert: what happens, in order, and what to do now. */
function ExpertStart() {
  return <section className="panel" aria-label="Get set up">
    <h2 style={{margin: '0 0 4px'}}>Get paid to unblock customers</h2>
    <p className="muted" style={{margin: '0 0 18px'}}>Sponsors fund your help for their stuck customers. You are paid directly for delivered work, and Twillby never holds your money.</p>
    <ol className="setup">
      <li><div className="setup-n">1</div><div className="setup-b"><h3>Connect a payout account</h3><p className="small muted">The Fiber account you are paid to. You prove it is yours by signing a test invoice in Funds. Never pay that invoice.</p><a className="btn primary small" href="/app/wallet?for=payout">Set up in Funds</a></div></li>
      <li><div className="setup-n">2</div><div className="setup-b"><h3>Publish a service</h3><p className="small muted">A live session, a written review or a resource, with your price. You can do this once your payout account is verified.</p></div></li>
      <li><div className="setup-n">3</div><div className="setup-b"><h3>A sponsor approves it</h3><p className="small muted">Customers pick you from the sponsor&apos;s approved list, and their problem arrives here. If a sponsor invited you, open their link instead.</p></div></li>
    </ol>
  </section>;
}

function PublishSheet({open, onClose, profiles, views}: {open: boolean; onClose: () => void; profiles: any[]; views: ProgrammeView[]}) {
  const {run, refresh, toast} = useApp();
  const [busy, act] = useAction(run);
  const [kind, setKind] = useState<'session' | 'review' | 'resource'>('session');
  const [resource, setResource] = useState<any>(null);
  return <Sheet open={open} onClose={onClose} title="Publish an offer">
    <Segmented label="Kind" value={kind} onChange={setKind} options={[['session', 'Live session'], ['review', 'Review'], ['resource', 'Resource']] as const} />
    {kind === 'resource' && !resource && <form className="form" onSubmit={e => { const v = form(e); void act(async () => setResource(await api('/commerce/resources', 'POST', v))); }}>
      <label className="field">Provider<select name="profileId">{profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className="field">Resource title<input name="title" required minLength={3} maxLength={120} /></label>
      <label className="field">Content (Markdown)<textarea name="markdown" minLength={40} maxLength={48000} required rows={8} /><small>Published content is immutable; publish a new resource for revisions. Members receive it only after you verify payment.</small></label>
      <Button tone="primary" busy={busy}>Save resource content</Button></form>}
    {(kind !== 'resource' || resource) && <form className="form" onSubmit={e => { const v = form(e); const profile = profiles.find(p => p.id === v.profileId); void act(async () => {
      await api('/commerce/offers', 'POST', {programmeId: v.programmeId, profileId: profile.id, hostAccountId: profile.host_account_id, kind, resourceId: resource?.id, title: v.title, brief: v.brief, rate: ckbToShannons(v.rate), unitSeconds: Number(v.unitSeconds ?? 30), maxUnits: Number(v.maxUnits ?? 12), reviewSeconds: Number(v.reviewSeconds ?? 90), authority: v.authority ?? 'requester', requirements: (v.requirements ?? '').split('\n').map(l => l.trim()).filter(Boolean)});
      await refresh(); onClose(); toast('Sent to the organizer for approval.');
    }); }}>
      <div className="two"><label className="field">Provider<select name="profileId">{profiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="field">Programme<select name="programmeId">{views.map(v => <option key={v.programme.id} value={v.programme.id}>{v.community.name} · {v.programme.name}</option>)}</select></label></div>
      <label className="field">Title<input name="title" maxLength={120} required defaultValue={kind === 'resource' ? resource?.title : undefined} /></label>
      <label className="field">What members get<textarea name="brief" minLength={20} maxLength={12000} required rows={3} /></label>
      <label className="field">{kind === 'session' ? 'Price per block (CKB)' : 'Price (CKB)'}<input name="rate" inputMode="decimal" required placeholder="0.001" /></label>
      {kind === 'session' && <div className="two"><label className="field">Block length (s)<input name="unitSeconds" type="number" min="5" max="300" defaultValue="30" required /></label><label className="field">Max blocks<input name="maxUnits" type="number" min="1" max="240" defaultValue="12" required /></label></div>}
      {kind === 'review' && <><div className="two"><label className="field">Review window (s)<input name="reviewSeconds" type="number" min="15" max="300" defaultValue="90" required /></label><label className="field">Accepted by<select name="authority"><option value="requester">The requesting member</option><option value="organizer">The organizer</option></select></label></div>
        <label className="field">Deliverables (one per line)<textarea name="requirements" required rows={3} defaultValue={'Explain the main finding with a concrete example\nProvide actionable next steps and a verification plan'} /></label></>}
      <Button tone="primary" busy={busy}>Send for approval</Button></form>}
  </Sheet>;
}
