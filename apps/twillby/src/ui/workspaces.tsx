import React, {useEffect, useState} from 'react';
import {api} from '../api.js';
import {ckbToShannons} from '../money.js';
import {useAssetMoney} from './assets.js';
import type {Activation, ProgrammeView} from '../consumer-data.js';
import {Icon} from './art.js';
import {Amount, Button, Empty, Segmented, Sheet, Skeletons, kindInfo, money, receiptPath, useApp, useAction, useFetch, type Member} from './core.js';
import {CampaignWizard} from './campaign-wizard.js';
import {GoalPanel, InviteSheet, Recipients} from './invitations.js';
import {activationApi} from './activation.js';
import {Integration} from './integration.js';
import {Benefits} from './incentives.js';
import {ExpertDesk} from './expert-desk.js';
import {OutcomeReport} from './outcome-report.js';
import {ProgrammeTerms} from './programme-terms.js';
import {priceTerms, releaseRule} from './terms.js';
import {AssetNote, AssetScope, useAssets} from './assets.js';
import {parseUnits} from '../asset.js';
import {Budget, ProviderEnroll, TreasuryPanel} from './panels.js';
import {FundingPanel} from './funding.js';
import {ActivityRow} from './widgets.js';

const form = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<string, string>; };
function ProgrammePicker({views, value, onChange}: {views: ProgrammeView[]; value: string; onChange: (id: string) => void}) {
  if (views.length < 2) return null;
  return <label className="field" style={{maxWidth: 360, marginBottom: 18}}>Campaign<select value={value} onChange={e => onChange(e.target.value)}>{views.map(v => <option key={v.programme.id} value={v.programme.id}>{v.community.name} · {v.programme.name}</option>)}</select></label>;
}

/* ───────── Organizer ───────── */
export const ORG_NAV = [['overview', 'Overview', 'store'], ['outcomes', 'Outcomes', 'shield'], ['customers', 'Customers', 'people'], ['experts', 'Experts', 'live'], ['product', 'Product', 'bolt'], ['benefits', 'Benefits', 'refresh'], ['rewards', 'Tasks', 'gift']] as const;
export type OrgTab = (typeof ORG_NAV)[number][0];
export const orgTab = (search: string): OrgTab => { const t = new URLSearchParams(search).get('tab'); return ORG_NAV.some(([k]) => k === t) ? t as OrgTab : 'overview'; };

export function Organizer() {
  const {data, search} = useApp();
  const d = data!;
  const orgs = d.communities.filter(c => c.role === 'organizer');
  const views = d.programmes.filter(v => v.community.role === 'organizer');
  const [sel, setSel] = useState(''), [create, setCreate] = useState(false);
  const tab = orgTab(search);
  // A link to one benefit (`?cycle=`) opens the campaign that owns it, which may not be the first one.
  const linkedCycle = new URLSearchParams(search).get('cycle');
  useEffect(() => {
    if (!linkedCycle || sel) return;
    let live = true;
    void Promise.all(views.map(async v => { try { return (await api<{id: string}[]>('/commerce/programmes/' + v.programme.id + '/activation/incentive-cycles')).some(c => c.id === linkedCycle) ? v.programme.id : ''; } catch { return ''; } }))
      .then(ids => { const hit = ids.find(Boolean); if (live && hit) setSel(hit); });
    return () => { live = false; };
  }, [linkedCycle, views.map(v => v.programme.id).join(',')]);
  const view = views.find(v => v.programme.id === sel) ?? views[0];
  const {run, refresh, go} = useApp();
  // Same root element type as the full page below, so the campaign wizard keeps its state when the first campaign is created.
  if (!orgs.length) return <AssetScope assetId={undefined}><div className="page narrow"><div className="page-head"><div><h1>Fund what your customers need to succeed</h1><p>Pay for the help, guides and benefits that welcome customers, get them unstuck and bring them back, and see whether it got them to the result you care about.</p></div></div>
    <section className="panel" aria-label="How a campaign works"><ol className="setup">
      <li><div className="setup-n">1</div><div className="setup-b"><h3>Set a budget</h3><p className="small muted">Use Twillby test funds to start, or connect your own funded account. Your budget caps everything that is spent.</p></div></li>
      <li><div className="setup-n">2</div><div className="setup-b"><h3>Approve experts</h3><p className="small muted">Invite an expert, or offer a service yourself. Customers only see services you approve.</p></div></li>
      <li><div className="setup-n">3</div><div className="setup-b"><h3>Invite customers or connect your product</h3><p className="small muted">Send a private link with an allowance, or offer help inside your app when a customer is stuck. Later, reward the activity you want to see more of. You define what counts as success.</p></div></li>
    </ol>
    <Button tone="primary" onClick={() => setCreate(true)}><Icon name="plus" size={18} fill={false} />Create a campaign</Button>
    <h2 style={{fontSize: 18, margin: '22px 0 10px'}}>What you can sponsor</h2>
    <section aria-label="What you can sponsor" style={{display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,230px),1fr))', marginBottom: 16}}>
      {([['store', 'A funded start for new customers', 'A private link carries an allowance for the services you approve. The customer pays nothing and needs no wallet.'], ['live', 'Help the moment they get stuck', 'Offer an expert session, a written review or a guide inside your product. Your own system confirms whether the customer reached the goal.'], ['refresh', 'A benefit that brings them back', 'Customers keep a pass. You confirm each visit or purchase, and when they reach your goal they unlock help you pay for.']] as const).map(([icon, title, body]) => <div className="panel" key={title} style={{margin: 0}}><Icon name={icon} size={22} fill={false} /><h3 style={{margin: '8px 0 4px', fontSize: 16}}>{title}</h3><p className="small muted" style={{margin: 0}}>{body}</p></div>)}
    </section>
    <p className="small muted" style={{margin: '0 0 14px'}}>Experts are paid only for work that was delivered, from the budget you set. Afterwards you see every payment, who received it and which customers your product verified reached the goal. Twillby runs on a test network today: test funds have no monetary value.</p>
    </section>
    <CampaignWizard open={create} onClose={() => setCreate(false)} /></div></AssetScope>;
  const label = ORG_NAV.find(([k]) => k === tab)![1];
  return <AssetScope assetId={view?.programme.settlementAssetId}><div className="page">
    <div className="page-head"><div><span className="eyebrow">{tab === 'overview' ? 'Campaign' : label}</span><h1>{view ? view.community.name : orgs.map(o => o.name).join(', ')}</h1>{view && <p><span className={'tag ' + (view.programme.status === 'published' ? 'mint' : 'sun')}>{view.programme.status === 'published' ? 'Live' : 'Draft'}</span> {view.programme.name}</p>}</div><Button tone="soft" small onClick={() => setCreate(true)}><Icon name="plus" size={16} fill={false} />New campaign</Button></div>
    {!view ? <div className="col"><Empty spot="community" title="Fund your first campaign"><p>You organize {orgs.length === 1 ? orgs[0].name : 'these sponsors'}, but no campaign exists yet. Connect funding and create one.</p></Empty>{orgs.map(c => <div className="panel" key={c.id}><h2>{c.name}</h2><TreasuryPanel communityId={c.id} run={run} refresh={refresh} /></div>)}</div> : <>
      {views.length > 1 && <ProgrammePicker views={views} value={view.programme.id} onChange={setSel} />}
      {tab === 'overview' && <Overview view={view} onGo={t => go('/app/organizer' + (t === 'overview' ? '' : '?tab=' + t))} />}
      {tab === 'outcomes' && <OutcomeReport key={view.programme.id} view={view} />}
      {tab === 'customers' && <div className="col" style={{gap: 24}}><Recipients key={view.programme.id} view={view} /><details className="more"><summary>Give one customer access to one service</summary><Access key={view.programme.id} view={view} /></details></div>}
      {tab === 'experts' && <OrgOffers view={view} />}
      {tab === 'product' && <Integration key={view.programme.id} view={view} />}
      {tab === 'benefits' && <Benefits key={view.programme.id} view={view} />}
      {tab === 'rewards' && <Rewards key={view.programme.id} view={view} />}
    </>}
    <CampaignWizard open={create} onClose={() => setCreate(false)} />
  </div></AssetScope>;
}

function Kpi({label, value, sub, tone, na}: {label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: 'key'; na?: boolean}) {
  return <div className={'kpi' + (tone ? ' ' + tone : '')}><span className="kpi-l">{label}</span>{na ? <b className="kpi-v na">{value}</b> : <b className="kpi-v num">{value}</b>}{sub && <small>{sub}</small>}</div>;
}

/** The four numbers a founder checks first. Every figure is read from the server. */
function Headline({pid, published, onGo}: {pid: string; published: boolean; onGo: (t: OrgTab) => void}) {
  const b = useFetch(() => api<any>('/commerce/programmes/' + pid + '/budget'), [pid], 6000);
  const money = useAssetMoney(b.value?.settlementAssetId);
  const a = useFetch(() => api<Activation>('/commerce/programmes/' + pid + '/activation'), [pid], 8000);
  const met = useFetch(() => published ? activationApi.metrics(pid) : Promise.resolve(null), [pid, published], 15000);
  const v = b.value, m = met.value, act = a.value;
  const free = v && v.uncommitted_allocation != null ? (() => { const un = BigInt(v.uncommitted_allocation), pr = BigInt(v.unreserved_permissions ?? '0'); return un > pr ? un - pr : 0n; })() : null;
  const customers = act?.allowances.length ?? 0, waiting = (act?.invitations ?? []).filter(i => !i.used_by && !i.revoked_at && Date.parse(i.expires_at) > Date.now()).length;
  const verified = m?.verified_milestones != null;
  return <><p className="goal-line"><b>Goal</b> {act?.milestone?.definition ?? 'Not set yet. Define what a successful customer looks like.'}{act?.milestone && m ? <span className="muted"> · {verified ? m.verified_milestones : m.blockers_with_achieved_milestone} of {customers} {customers === 1 ? 'customer has' : 'customers have'} reached it</span> : null}</p><section className="kpis" aria-label="Campaign at a glance">
    <Kpi tone="key" label={verified ? 'Customers activated' : 'Goals reached'} value={m ? (verified ? m.verified_milestones : m.blockers_with_achieved_milestone) : '—'} na={!m} sub={<>{verified ? 'Verified by your product' : 'Confirmed by you'} · <button className="link" onClick={() => onGo('outcomes')}>See outcomes</button></>} />
    <Kpi label="Open for new customers" value={free != null ? money(String(free)) : v ? money(v.allocation) : '—'} na={!v} sub={v ? 'not yet promised to a customer · budget ' + money(v.allocation) : undefined} />
    <Kpi label="Customers" value={act ? customers : '—'} na={!act} sub={act ? (waiting ? waiting + (waiting === 1 ? ' invitation' : ' invitations') + ' waiting' : customers ? 'with an active allowance' : 'None invited yet') : undefined} />
    <Kpi label="Spent on help" value={m ? money(m.programme_spent_shannons) : v ? money(v.spent) : '—'} na={!m && !v} sub={v && BigInt(v.reserved) > 0n ? money(v.reserved) + ' reserved for ongoing work' : 'Paid to experts so far'} />
  </section></>;
}

function Overview({view, onGo}: {view: ProgrammeView; onGo: (t: OrgTab) => void}) {
  const {run, refresh, toast} = useApp();
  const money = useAssetMoney(view.programme.settlementAssetId);
  const [busy, act] = useAction(run);
  const [invite, setInvite] = useState(false);
  const pid = view.programme.id, published = view.programme.status === 'published';
  const act1 = useFetch(() => api<Activation>('/commerce/programmes/' + pid + '/activation'), [pid], 30000);
  const milestone = act1.value?.milestone?.definition ?? null;
  const customers = act1.value?.allowances.length ?? 0, invitations = act1.value?.invitations?.length ?? 0;
  const next = !published ? {t: 'Activate your campaign', p: 'It is a draft. Activate it so invited customers can see the experts you approved.', go: null}
    : !view.offers.some(o => o.state === 'published') ? {t: 'Approve an expert', p: 'Customers need someone to ask. Invite an expert, or offer a service yourself.', go: 'experts' as OrgTab}
    : !view.offers.some(o => o.state === 'published' && o.available !== false) ? {t: 'No service can be used right now', p: (view.offers.find(o => o.state === 'published' && o.availabilityReason)?.availabilityReason ?? 'The expert’s payment route is not ready to receive in this currency yet.') + ' Customers will see these services as unavailable until it is.', go: 'experts' as OrgTab}
    : !milestone ? {t: 'Say what counts as activated', p: 'Describe the result you want customers to reach. It is how Twillby measures whether help worked.', go: null}
    : act1.value && customers === 0 && invitations === 0 ? {t: 'Invite your first customer', p: 'Create an invitation with an allowance. They sign in and can ask an expert straight away.', go: null}
    : view.activity.length > 0 ? {t: 'See what your budget bought', p: view.activity.length + (view.activity.length === 1 ? ' payment has' : ' payments have') + ' been made so far. Outcomes shows who was paid for what, and which customers your product verified reached the goal.', go: 'outcomes' as OrgTab, cta: 'See outcomes'} : null;
  return <div className="col" style={{gap: 22}}>
    {next && <div className="next-step" role="note"><div><b>{next.t}</b><p>{next.p}</p></div>
      {!published ? <Button tone="primary" busy={busy} onClick={() => void act(async () => { await api('/programmes/' + pid + '/publish', 'POST', {}); await refresh(); toast('Campaign live.'); })}>Activate campaign</Button>
        : next.go ? <Button tone="primary" onClick={() => onGo(next.go!)}>{'cta' in next ? next.cta : 'Go to experts'}</Button>
        : milestone ? <Button tone="primary" onClick={() => setInvite(true)}><Icon name="link" size={18} fill={false} />Invite a customer</Button> : null}</div>}
    <Headline pid={pid} published={published} onGo={onGo} />
    {act1.value && <ProgrammeTerms view={view} activation={act1.value} onGo={onGo} />}
    <div className="trio">
      {published && <div className="panel col"><h2>Invite customers</h2><p className="muted" style={{margin: 0}}>Give a customer an allowance for the services you approved, to welcome them or help them through a blocker. They get a private, single-use link.</p>
        <div className="row wrap"><Button tone="primary" onClick={() => setInvite(true)} disabled={!milestone}><Icon name="link" size={18} fill={false} />Invite a customer</Button>{!milestone && <small className="muted">Set what counts as success first.</small>}</div></div>}
      {act1.value ? <GoalPanel programmeId={pid} milestone={milestone} reload={act1.reload} /> : <div className="skel" style={{height: 130}} aria-hidden="true" />}
      {published && <div className="panel col"><h2>Customer benefits</h2><p className="muted" style={{margin: 0}}>Fund a benefit customers unlock by doing something you care about, such as repeat purchases or renewals.</p><div><Button tone="soft" onClick={() => onGo('benefits')}>Set up a benefit</Button></div></div>}
      {published && <div className="panel col"><h2>Product integration</h2><p className="muted" style={{margin: 0}}>Offer sponsored help inside your own app, the moment a customer gets stuck.</p><div><Button tone="soft" small onClick={() => onGo('product')}>Set up the integration</Button></div></div>}
    </div>
    <div className="bench two">
      <Budget key={pid} id={pid} />
      <div className="col" style={{gap: 18}}>
        <FundingPanel communityId={view.community.id} programmeId={pid} assetId={view.programme.settlementAssetId} />
        <details className="panel more manage"><summary>Manage funding</summary><TreasuryPanel communityId={view.community.id} run={run} refresh={refresh} /></details>
      </div>
    </div>
    <InviteSheet view={view} open={invite} onClose={() => setInvite(false)} milestone={!!milestone} onIssued={() => void act1.reload()} />
  </div>;
}

function Access({view}: {view: ProgrammeView}) {
  const {run, refresh, toast} = useApp();
  const money = useAssetMoney(view.programme.settlementAssetId);
  const [busy, act] = useAction(run);
  const grants = useFetch(() => api<any[]>('/commerce/programmes/' + view.programme.id + '/sponsorships'), [view.programme.id], 5000);
  const people = useFetch(() => api<{id: string; display_name: string}[]>('/communities/' + view.community.id + '/members'), [view.community.id]);
  const published = view.offers.filter(o => o.state === 'published');
  return <div className="cockpit">
    <div className="panel"><h2>Who can use what</h2><p className="small muted" style={{marginBottom: 6}}>A limit is permission to use a service, not cash. Revoking stops new charges; reserved payments stay until reconciled.</p>
      {grants.loading ? <Skeletons rows={2} h={60} /> : !(grants.value ?? []).length ? <Empty spot="activity" title="No one yet"><p>Give a customer a limit for an approved service and it appears here.</p></Empty> :
        <div className="list">{grants.value!.map(g => { const gone = g.revoked_at || new Date(g.expires_at).getTime() <= Date.now(); return <div className="item" key={g.id} style={{flexWrap: 'wrap'}}><span className="dot sun"><Icon name="shield" size={20} /></span><span className="grow"><b>{g.title} · {g.display_name}</b><small>{money(g.spending_limit)} limit · {money(g.reserved)} reserved · {money(g.spent)} spent · {g.revoked_at ? 'Revoked' : gone ? 'Expired' : 'Expires ' + new Date(g.expires_at).toLocaleString()}</small></span>
          {!g.revoked_at && <Button tone="line" small busy={busy} onClick={() => void act(async () => { await api('/commerce/sponsorships/' + g.id + '/revoke', 'POST', {}); await grants.reload(); await refresh(); })}>Revoke</Button>}</div>; })}</div>}</div>
    <form className="panel form" onSubmit={e => { const v = form(e); void act(async () => { await api('/commerce/offers/' + v.offer + '/sponsorships', 'POST', {memberId: v.member, limit: parseUnits(v.limit, money.asset!), expiresAt: new Date(Date.now() + 86400000).toISOString()}); await grants.reload(); toast('Access granted for 24 hours.'); }); }}>
      <h2>Give access</h2>
      {!published.length ? <p className="notice">Approve an expert or service first, then give customers access to it.</p> : people.error ? <p className="notice bad">Members could not be loaded.</p> : !(people.value ?? []).length ? <p className="notice">No customers yet. Invite one from Overview.</p> : <>
        <label className="field">Expert or service<select name="offer">{published.map(o => <option key={o.id} value={o.id}>{o.title}</option>)}</select></label>
        <label className="field">Customer<select name="member">{people.value!.map(p => <option key={p.id} value={p.id}>{p.display_name}</option>)}</select></label>
        <label className="field">24-hour limit ({money.asset?.symbol ?? '?'})<input name="limit" inputMode="decimal" required /></label>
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
  const money = useAssetMoney(view.programme.settlementAssetId);
  const [busy, act] = useAction(run);
  const drafts = view.offers.filter(o => o.state === 'draft'), live = view.offers.filter(o => o.state === 'published');
  if (!view.offers.length) return <div className="col" style={{gap: 18}}><Empty spot="community" title="Choose who helps your customers"><p>Experts publish services to your campaign and you approve them. Invite the people you trust, or offer a service yourself from the expert desk.</p><a className="btn soft" href="/app/provider">Offer a service myself</a></Empty><InviteExpert view={view} /></div>;
  return <div className="col" style={{gap: 18}}>
    <InviteExpert view={view} />
    {drafts.length > 0 && <div className="panel"><h2>Waiting for your approval</h2><div className="list">{drafts.map(o => <div className="item" key={o.id}><span className="dot"><Icon name={kindInfo[o.kind].icon} size={20} /></span><span className="grow"><b>{o.title}</b><small>{kindInfo[o.kind].label} · {o.host}</small><small>{priceTerms(o, money)} {releaseRule(o)}</small></span><Button tone="primary" small busy={busy} onClick={() => void act(async () => { await api('/commerce/offers/' + o.id + '/publish', 'POST', {}); await refresh(); })}>Approve and publish</Button></div>)}</div></div>}
    <div className="panel"><h2>Approved</h2>{live.length ? <div className="list">{live.map(o => <a className="item" key={o.id} href={'/app/communities/' + view.community.id + '/programmes/' + view.programme.id + '/services/' + o.id}><span className="dot"><Icon name={kindInfo[o.kind].icon} size={20} /></span><span className="grow"><b>{o.title}</b><small>{kindInfo[o.kind].label} · {o.host}</small><small>{priceTerms(o, money)} {releaseRule(o)}</small></span></a>)}</div> : <p className="muted">None published yet.</p>}</div>
  </div>;
}

function Rewards({view}: {view: ProgrammeView}) {
  const {run, refresh, toast} = useApp();
  const token = (view.programme.settlementAssetId ?? 'CKB') !== 'CKB';
  const [busy, act] = useAction(run);
  const [reviewing, setReviewing] = useState<string>('');
  const [open, setOpen] = useState(false);
  const subs = useFetch(() => reviewing ? api<any[]>('/tasks/' + reviewing + '/submissions') : Promise.resolve([]), [reviewing]);
  const ready = view.programme.status === 'published';
  if (token) return <div className="cockpit"><div className="col" style={{gap: 14}}><h2>Paid contributions</h2><p className="notice" role="note"><Icon name="shield" size={20} /><span>Paid contributions are rewards paid out in CKB, so they are not available in a campaign funded in another asset. Customer benefits and sponsored services are.</span></p></div></div>;
  return <div className="cockpit">
    <div className="col" style={{gap: 14}}>
      <div className="row between"><h2>Paid contributions</h2><Button tone="primary" small onClick={() => setOpen(true)}><Icon name="plus" size={16} fill={false} />New task</Button></div>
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
  const assets = useAssets();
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
    <div className="page-head"><h1>Expert desk</h1><Button tone="primary" small onClick={() => setSheet(true)} disabled={!enrolled} title={enrolled ? undefined : 'Add a payout account first'}><Icon name="plus" size={16} fill={false} />New service</Button></div>
    {firstRun ? <ExpertStart /> : <ExpertDesk cases={incoming} />}
    <div className="bench" style={{marginTop: 28}}>
      {!firstRun && <section><h2 style={{marginBottom: 10}}>Your services</h2>
        {profiles.loading ? <Skeletons rows={2} h={64} /> : !mineOffers.length ? <div className="stub-empty"><Icon name="plus" size={22} fill={false} /><b>{enrolled ? 'Publish your first service' : 'No services yet'}</b>{enrolled ? <Button tone="primary" small onClick={() => setSheet(true)}>New service</Button> : <small>Add a payout account to start</small>}</div> :
          <div className="panel list" style={{padding: '4px 16px'}}>{mineOffers.map(({v, o}) => <a className="item" key={o.id} href={'/app/communities/' + v.community.id + '/programmes/' + v.programme.id + '/services/' + o.id}><span className="dot"><Icon name={kindInfo[o.kind].icon} size={20} /></span><span className="grow"><b>{o.title}</b><small>{kindInfo[o.kind].label} · {v.community.name}</small></span><span className="num">{assets.fmt(v.programme.settlementAssetId)(o.rateUnits ?? o.rate_shannons)}</span><span className={'status ' + (o.state === 'published' ? 'on' : 'wait')}>{o.state === 'published' ? 'Live' : 'Awaiting approval'}</span></a>)}</div>}</section>}
      <section><div className="panel"><div className="row between"><b>Payout account</b><span className={'status ' + (enrolled ? 'on' : 'wait')}>{enrolled ? 'Verified' : 'Not added'}</span></div>
        {enrolled && <p className="small muted" style={{margin: '6px 0 0'}}>{(profiles.value ?? []).map(p => p.name).join(', ')}</p>}
        {enrolled && <Readiness profiles={profiles.value ?? []} />}
        <ProviderEnroll run={run} refresh={reload} open={enrolled ? false : undefined} label={enrolled ? 'Add another' : 'Add payout account'} /></div></section>
    </div>
    <PublishSheet open={sheet} onClose={() => setSheet(false)} profiles={profiles.value ?? []} views={views} />
  </div>;
}

type ProfileAssets = {settlementAssetId: string; state: 'reachable' | 'unavailable'}[];
/** Approved assets per payout account, as the server reports them. An account that reports none predates asset support and is CKB only. */
const approved = (p: {assets?: ProfileAssets}) => p.assets ?? [{settlementAssetId: 'CKB', state: 'reachable' as const}];
/** Whether each payout account can be paid in each asset. A campaign pays in one asset, so a service in it needs a payout account approved for that asset.
 *  Shown only when the registry lists more than CKB; with CKB alone there is nothing to add. */
function Readiness({profiles}: {profiles: {id: string; name: string; assets?: ProfileAssets}[]}) {
  const {list} = useAssets();
  if (list.length < 2 || !profiles.length) return null;
  return <ul className="olist" aria-label="Receiving by asset" style={{marginTop: 8}}>{profiles.flatMap(p => list.map(a => {
    const entry = approved(p).find(x => x.settlementAssetId === a.id);
    const [label, tone] = !entry ? ['Not enabled', 'wait'] : entry.state === 'reachable' ? ['Ready to receive', 'on'] : ['Approved, not reachable now', 'wait'];
    return <li key={p.id + a.id}><span className="grow"><b>{a.symbol}</b><small className="muted" style={{display: 'block'}}>{profiles.length > 1 ? p.name + ' · ' : ''}{a.testnet && a.kind !== 'native' ? 'Test asset, no real-world value' : a.name}{!entry ? '. Ask the Twillby team to enable receiving it for this payout account.' : entry.state === 'unavailable' ? '. Twillby cannot reach the payment route for it right now; services in it show as unavailable until it can.' : ''}</small></span><span className={'status ' + tone}>{label}</span></li>;
  }))}</ul>;
}

/** First run for an independent expert: what happens, in order, and what to do now. */
function ExpertStart() {
  return <section className="panel" aria-label="Get set up">
    <h2 style={{margin: '0 0 4px'}}>Get paid to help customers succeed</h2>
    <p className="muted" style={{margin: '0 0 18px'}}>Organizations fund your help for their customers, from a first success to getting unstuck. You are paid to your own payout account for delivered work.</p>
    <ol className="setup">
      <li><div className="setup-n">1</div><div className="setup-b"><h3>Add where you get paid</h3><p className="small muted">Link the Fiber account that receives your earnings. To prove it is yours you sign a small test invoice in Payouts. You never pay it.</p><a className="btn primary small" href="/app/wallet?for=payout">Add payout account</a></div></li>
      <li><div className="setup-n">2</div><div className="setup-b"><h3>Describe what you offer</h3><p className="small muted">A live session, a written review or a guide. Say what the customer receives and set your price. Available once your payout account is verified and its service connection is approved.</p></div></li>
      <li><div className="setup-n">3</div><div className="setup-b"><h3>A sponsor approves it</h3><p className="small muted">Approved services are offered to the sponsor&apos;s customers, and their problems arrive here. If a sponsor invited you, open their invitation link first.</p></div></li>
    </ol>
  </section>;
}

function PublishSheet({open, onClose, profiles, views}: {open: boolean; onClose: () => void; profiles: any[]; views: ProgrammeView[]}) {
  const {run, refresh, toast} = useApp();
  const [busy, act] = useAction(run);
  const [kind, setKind] = useState<'session' | 'review' | 'resource'>('session');
  const [resource, setResource] = useState<any>(null);
  const [pid, setPid] = useState('');
  const chosen = views.find(v => v.programme.id === pid) ?? views[0], assetId = chosen?.programme.settlementAssetId ?? 'CKB', asset = useAssets().get(assetId);
  // Only payout accounts that can receive this campaign's asset can publish into it.
  const eligible = profiles.filter(p => approved(p).some(x => x.settlementAssetId === assetId));
  return <Sheet open={open} onClose={onClose} title="Publish a service">
    <Segmented label="Kind" value={kind} onChange={setKind} options={[['session', 'Live session'], ['review', 'Review'], ['resource', 'Resource']] as const} />
    {kind === 'resource' && !resource && <form className="form" onSubmit={e => { const v = form(e); void act(async () => setResource(await api('/commerce/resources', 'POST', v))); }}>
      <label className="field">Paid to<select name="profileId">{eligible.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className="field">Resource title<input name="title" required minLength={3} maxLength={120} /></label>
      <label className="field">Content (Markdown)<textarea name="markdown" minLength={40} maxLength={48000} required rows={8} /><small>Published content is immutable; publish a new resource for revisions. Customers receive it only once payment is confirmed.</small></label>
      <Button tone="primary" busy={busy}>Save resource content</Button></form>}
    {asset && !eligible.length && <p className="notice" role="alert"><Icon name="alert" size={20} /><span>None of your payout accounts can receive {asset.symbol} yet, which is what this campaign pays in. Choose a campaign paid in an asset you can receive, or ask the Twillby team to enable {asset.symbol} for your payout account.</span></p>}
    {!asset && <p className="notice" role="alert"><Icon name="alert" size={20} /><span>This campaign is paid in an asset this version of Twillby does not recognise, so a price cannot be set safely.</span></p>}
    {asset && eligible.length > 0 && (kind !== 'resource' || resource) && <form className="form" onSubmit={e => { const v = form(e); const profile = eligible.find(p => p.id === v.profileId); void act(async () => {
      await api('/commerce/offers', 'POST', {programmeId: v.programmeId, profileId: profile.id, hostAccountId: profile.host_account_id, kind, resourceId: resource?.id, title: v.title, brief: v.brief, rate: parseUnits(v.rate, asset!), unitSeconds: Number(v.unitSeconds ?? 30), maxUnits: Number(v.maxUnits ?? 12), reviewSeconds: Number(v.reviewSeconds ?? 300), authority: v.authority ?? 'requester', requirements: (v.requirements ?? '').split('\n').map(l => l.trim()).filter(Boolean)});
      await refresh(); onClose(); toast('Sent to the sponsor for approval.');
    }); }}>
      <div className="two"><label className="field">Paid to<select name="profileId">{eligible.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="field">Campaign<select name="programmeId" value={chosen?.programme.id} onChange={e => setPid(e.target.value)}>{views.map(v => <option key={v.programme.id} value={v.programme.id}>{v.community.name} · {v.programme.name}</option>)}</select></label></div>
      <label className="field">Title<input name="title" maxLength={120} required defaultValue={kind === 'resource' ? resource?.title : undefined} /></label>
      <label className="field">What the customer will receive<textarea name="brief" minLength={20} maxLength={12000} required rows={3} /></label>
      <label className="field">{kind === 'session' ? `Price per block (${asset!.symbol})` : `Price (${asset!.symbol})`}<input name="rate" inputMode="decimal" required placeholder="e.g. 15" /><small>This campaign pays in {asset!.symbol}. Prices are exact to {asset!.decimals} decimal places.</small></label>
      <AssetNote asset={asset} who="provider" />
      {kind === 'session' && <div className="two"><label className="field">Block length (s)<input name="unitSeconds" type="number" min="5" max="300" defaultValue="30" required /></label><label className="field">Max blocks<input name="maxUnits" type="number" min="1" max="240" defaultValue="12" required /></label></div>}
      {kind === 'review' && <><div className="two"><label className="field">Delivery and decision window (seconds)<input name="reviewSeconds" type="number" min="15" max="300" defaultValue="300" required /></label><label className="field">Accepted by<select name="authority"><option value="requester">The customer</option><option value="organizer">The sponsor</option><option value="product_verifier">The sponsor’s product verifies the result</option></select></label></div>
        <label className="field">Deliverables (one per line)<textarea name="requirements" required rows={3} defaultValue={'Explain the main finding with a concrete example\nProvide actionable next steps and a verification plan'} /></label></>}
      <Button tone="primary" busy={busy}>Send for approval</Button></form>}
  </Sheet>;
}
