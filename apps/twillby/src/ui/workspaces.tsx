import React, {useEffect, useState} from 'react';
import {api} from '../api.js';
import {ckbToShannons} from '../money.js';
import {useAssetMoney} from './assets.js';
import type {Activation, ProgrammeView} from '../consumer-data.js';
import {Icon} from './art.js';
import {Amount, Button, Empty, ErrorPanel, Segmented, Sheet, Skeletons, kindInfo, money, receiptPath, useApp, useAction, useFetch, type Member} from './core.js';
import {CampaignWizard} from './campaign-wizard.js';
import {GoalPanel, InviteSheet, Recipients} from './invitations.js';
import {activationApi, issueTitle, resolution, spentOn} from './activation.js';
import {Metric, Status, Table} from './kit.js';
import {Integration} from './integration.js';
import {Benefits} from './incentives.js';
import {ExpertDesk} from './expert-desk.js';
import {OutcomeReport} from './outcome-report.js';
import {ProgrammeTerms} from './programme-terms.js';
import {releaseRule, sessionRate} from './terms.js';
import {AssetNote, AssetScope, useAssets} from './assets.js';
import {parseUnits} from '../asset.js';
import {Budget, ProviderEnroll, TreasuryPanel} from './panels.js';
import {FundingPanel} from './funding.js';
import {ActivityRow} from './widgets.js';
import {StopOffering} from './stop-offering.js';

const form = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<string, string>; };
function ProgrammePicker({views, value, onChange}: {views: ProgrammeView[]; value: string; onChange: (id: string) => void}) {
  if (views.length < 2) return null;
  return <label className="field" style={{maxWidth: 360, marginTop: 8}}><select aria-label="Campaign" value={value} onChange={e => onChange(e.target.value)}>{views.map(v => <option key={v.programme.id} value={v.programme.id}>{v.community.name} · {v.programme.name}</option>)}</select></label>;
}

/* ───────── Organizer ───────── */
export const ORG_NAV = [['overview', 'Overview', 'store'], ['outcomes', 'Results', 'shield'], ['customers', 'Customers', 'people'], ['experts', 'Experts', 'live'], ['product', 'Product', 'bolt'], ['benefits', 'Benefits', 'refresh'], ['rewards', 'Tasks', 'gift']] as const;
export type OrgTab = (typeof ORG_NAV)[number][0];
export const orgTab = (search: string): OrgTab => { const t = new URLSearchParams(search).get('tab'); return ORG_NAV.some(([k]) => k === t) ? t as OrgTab : 'overview'; };

export function Organizer() {
  const {data, search} = useApp();
  const d = data!;
  const orgs = d.communities.filter(c => c.role === 'organizer');
  const views = d.programmes.filter(v => v.community.role === 'organizer');
  // Each tab renders the workspace afresh, so the chosen campaign is kept outside the component.
  const [sel, setChosen] = useState(() => { try { return sessionStorage.getItem('twillby:campaign') ?? ''; } catch { return ''; } }), [create, setCreate] = useState(false);
  const setSel = (id: string) => { setChosen(id); try { sessionStorage.setItem('twillby:campaign', id); } catch { /* private mode */ } };
  const tab = orgTab(search);
  // A link to one benefit (`?cycle=`) opens the campaign that owns it, which may not be the first one.
  const linkedCycle = new URLSearchParams(search).get('cycle');
  useEffect(() => {
    if (!linkedCycle) return;
    let live = true;
    void Promise.all(views.map(async v => { try { return (await api<{id: string}[]>('/commerce/programmes/' + v.programme.id + '/activation/incentive-cycles')).some(c => c.id === linkedCycle) ? v.programme.id : ''; } catch { return ''; } }))
      .then(ids => { const hit = ids.find(Boolean); if (live && hit) setSel(hit); });
    return () => { live = false; };
  }, [linkedCycle, views.map(v => v.programme.id).join(',')]);
  const view = views.find(v => v.programme.id === sel) ?? views[0];
  const {run, refresh, go} = useApp();
  // Same root element type as the full page below, so the campaign wizard keeps its state when the first campaign is created.
  if (!orgs.length) return <AssetScope assetId={undefined}><div className="page"><div className="duo">
    <header><span className="tag sun">For businesses</span><h1>Get your stuck customers moving.</h1>
      <p className="muted">You set a budget. Experts you approve help your customers. You see who reached their goal and what it cost.</p>
      <p className="small muted">Twillby runs on a test network today: test funds have no monetary value.</p></header>
    <section className="panel col" style={{gap: 18}} aria-label="How a campaign works"><ol className="duo-steps">
      <li><b>Set a budget</b><span>Start with test funds, or connect your own. Nothing is spent above it.</span></li>
      <li><b>Approve who helps</b><span>Invite an expert, or offer a service yourself.</span></li>
      <li><b>Send help to customers</b><span>A private link, or a button inside your product.</span></li>
    </ol>
    <Button tone="primary" block onClick={() => setCreate(true)}><Icon name="plus" size={18} fill={false} />Create a campaign</Button></section>
  </div>
    {/* Holds the place of the full page's middle block: React keeps the wizard's state by position when the first campaign appears. */}
    {null}
    <CampaignWizard open={create} onClose={() => setCreate(false)} /></div></AssetScope>;
  return <AssetScope assetId={view?.programme.settlementAssetId}><div className="page">
    <div className="ws-head"><h1>{view ? view.community.name : orgs.map(o => o.name).join(', ')}</h1>{view && <Status tone={view.programme.status === 'published' ? 'good' : 'wait'}>{view.programme.status === 'published' ? 'Live' : 'Draft'}</Status>}{view && views.length < 2 && <span className="muted">{view.programme.name}</span>}{view && <ProgrammePicker views={views} value={view.programme.id} onChange={setSel} />}<Button tone="soft" small onClick={() => setCreate(true)}><Icon name="plus" size={16} fill={false} />New campaign</Button></div>
    {!view ? <div className="col"><Empty spot="community" title="Fund your first campaign"><p>You organize {orgs.length === 1 ? orgs[0].name : 'these sponsors'}, but no campaign exists yet. Connect funding and create one.</p></Empty>{orgs.map(c => <div className="panel" key={c.id}><h2>{c.name}</h2><TreasuryPanel communityId={c.id} run={run} refresh={refresh} /></div>)}</div> : <>
      {tab === 'overview' && <Overview view={view} onGo={t => go('/app/organizer' + (t === 'overview' ? '' : '?tab=' + t))} />}
      {tab === 'outcomes' && <OutcomeReport key={view.programme.id} view={view} />}
      {tab === 'customers' && <div className="col" style={{gap: 24}}><Recipients key={view.programme.id} view={view} /><Access key={'access:' + view.programme.id} view={view} /></div>}
      {tab === 'experts' && <OrgOffers view={view} />}
      {tab === 'product' && <Integration key={view.programme.id} view={view} />}
      {tab === 'benefits' && <Benefits key={view.programme.id} view={view} />}
      {tab === 'rewards' && <Rewards key={view.programme.id} view={view} />}
    </>}
    <CampaignWizard open={create} onClose={() => setCreate(false)} />
  </div></AssetScope>;
}

/** The four numbers a founder checks first. Every figure is read from the server. */
function Headline({pid, published}: {pid: string; published: boolean}) {
  const b = useFetch(() => api<any>('/commerce/programmes/' + pid + '/budget'), [pid], 6000);
  const money = useAssetMoney(b.value?.settlementAssetId);
  const a = useFetch(() => api<Activation>('/commerce/programmes/' + pid + '/activation'), [pid], 8000);
  const met = useFetch(() => published ? activationApi.metrics(pid) : Promise.resolve(null), [pid, published], 15000);
  const v = b.value, m = met.value, act = a.value;
  const free = v && v.uncommitted_allocation != null ? (() => { const un = BigInt(v.uncommitted_allocation), pr = BigInt(v.unreserved_permissions ?? '0'); return un > pr ? un - pr : 0n; })() : null;
  const customers = act?.allowances.length ?? 0, waiting = (act?.invitations ?? []).filter(i => !i.used_by && !i.revoked_at && Date.parse(i.expires_at) > Date.now()).length;
  const verified = m?.verified_milestones != null;
  const reached = m ? (verified ? m.verified_milestones : m.blockers_with_achieved_milestone) : '—';
  return <section className="metrics" aria-label="Campaign at a glance">
    <Metric tone="good" label={verified || !m ? 'Verified results' : 'Goals reached'} value={reached} na={!m} sub={m ? (verified ? 'confirmed by your product' : 'confirmed by you') : undefined} info="Customers who reached your goal. Only your product’s confirmation counts as verified." />
    <Metric label="Available budget" value={free != null ? money(String(free)) : v ? money(v.allocation) : '—'} na={!v} sub={v ? 'of ' + money(v.allocation) : undefined} info="Budget not yet promised to any customer. Safe to put into new invitations." />
    <Metric label="Spent on help" value={m ? money(m.programme_spent_shannons) : v ? money(v.spent) : '—'} na={!m && !v} sub={v && BigInt(v.reserved) > 0n ? money(v.reserved) + ' held' : 'paid to experts'} />
    <Metric label="Customers" value={act ? customers : '—'} na={!act} sub={act ? (waiting ? waiting + (waiting === 1 ? ' invitation waiting' : ' invitations waiting') : customers ? 'with sponsored help' : 'none invited yet') : undefined} />
  </section>;
}

/** What the sponsor has to act on now, and the latest cases. Each line is a real record with its own destination. */
function Attention({view, onGo}: {view: ProgrammeView; onGo: (t: OrgTab) => void}) {
  const pid = view.programme.id;
  const money = useAssetMoney(view.programme.settlementAssetId);
  const cases = useFetch(() => activationApi.blockers(pid), [pid], 20000);
  const budget = useFetch(() => api<any>('/commerce/programmes/' + pid + '/budget'), [pid], 20000);
  if (!cases.value) return cases.loading ? <div className="skel" style={{height: 110}} /> : <ErrorPanel message="Cases could not be loaded right now." retry={() => { void cases.reload(); }} />;
  const review = cases.value.filter(b => !b.verified_milestone && resolution(b).sponsor === null && b.assistance.length > 0);
  const drafts = view.offers.filter(o => o.state === 'draft').length;
  const down = view.offers.filter(o => o.state === 'published' && o.available === false).length;
  const v = budget.value;
  const short = v?.funded_liquidity != null && v.uncommitted_allocation != null && BigInt(v.funded_liquidity) < BigInt(v.uncommitted_allocation);
  const items: [string, string, OrgTab | null][] = [
    ...(review.length ? [[review.length + (review.length === 1 ? ' case to review' : ' cases to review'), 'Review', 'outcomes'] as [string, string, OrgTab]] : []),
    ...(drafts ? [[drafts + (drafts === 1 ? ' service waiting for approval' : ' services waiting for approval'), 'Approve', 'experts'] as [string, string, OrgTab]] : []),
    ...(down ? [[down + (down === 1 ? ' service is unavailable' : ' services are unavailable'), 'See experts', 'experts'] as [string, string, OrgTab]] : []),
    ...(short ? [['Funding covers only ' + money(v.funded_liquidity) + ' of the budget left', 'Add funds', null] as [string, string, null]] : []),
  ];
  const recent = cases.value.slice(0, 5);
  return <>
    <section className="wsb" aria-label="Needs attention">
      <div className="wsb-h"><h2>Needs attention</h2></div>
      {items.length === 0 ? <p className="calm"><Icon name="check" size={16} fill={false} /> Nothing to do right now.</p> :
        <ul className="todo">{items.map(([t, cta, to]) => <li key={t}><Icon name="alert" size={18} fill={false} /><span>{t}</span>
          {to ? <Button tone="soft" small onClick={() => onGo(to)}>{cta}</Button> : <a className="btn soft small" href="#funding">{cta}</a>}</li>)}</ul>}
    </section>
    {recent.length > 0 && <section className="wsb">
      <div className="wsb-h"><h2>Latest cases</h2><Button tone="line" small onClick={() => onGo('outcomes')}>All results</Button></div>
      <Table label="Latest cases" head={['Request', 'Paid', 'Result']}>{recent.map(b => { const r = resolution(b); return <tr key={b.id}>
        <td><b>{issueTitle(b.issue)}</b><small>{b.member_display_name || 'Customer'}</small></td>
        <td data-l="Paid" className="num">{money(String(spentOn(b)))}</td>
        <td data-l="Result"><Status tone={b.verified_milestone || r.sponsor === 'resolved' ? 'good' : r.sponsor === 'unresolved' ? 'bad' : 'wait'}>{b.verified_milestone ? 'Verified' : r.sponsor === 'resolved' ? 'You confirmed' : r.sponsor === 'unresolved' ? 'Not resolved' : b.assistance.length ? 'Not verified' : 'No help yet'}</Status></td></tr>; })}</Table>
    </section>}
  </>;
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
  const next = !published ? {t: 'Activate your campaign', p: 'It is still a draft, so customers cannot see it.', go: null}
    : !view.offers.some(o => o.state === 'published') ? {t: 'Approve an expert', p: 'Customers need someone to ask.', go: 'experts' as OrgTab}
    : !view.offers.some(o => o.state === 'published' && o.available !== false) ? {t: 'No service can be used right now', p: (view.offers.find(o => o.state === 'published' && o.availabilityReason)?.availabilityReason ?? 'The expert’s payment route is not ready to receive in this currency yet.') + ' Customers will see these services as unavailable until it is.', go: 'experts' as OrgTab}
    : !milestone ? {t: 'Set your goal', p: 'What should customers be able to do after help?', go: null}
    : act1.value && customers === 0 && invitations === 0 ? {t: 'Invite your first customer', p: 'They can ask an expert as soon as they accept.', go: null}
    : null;
  return <div className="col" style={{gap: 22}}>
    {next && <div className="next-step" role="note"><div><b>{next.t}</b><p>{next.p}</p></div>
      {!published ? <Button tone="primary" busy={busy} onClick={() => void act(async () => { await api('/programmes/' + pid + '/publish', 'POST', {}); await refresh(); toast('Campaign live.'); })}>Activate campaign</Button>
        : next.go ? <Button tone="primary" onClick={() => onGo(next.go!)}>Go to experts</Button>
        : milestone ? <Button tone="primary" onClick={() => setInvite(true)}><Icon name="link" size={18} fill={false} />Invite a customer</Button> : null}</div>}
    {published && milestone && !(next && !next.go) && <div className="wsb-h" style={{justifyContent: 'flex-end'}}><Button tone="primary" small onClick={() => setInvite(true)}><Icon name="link" size={16} fill={false} />Invite a customer</Button></div>}
    <Headline pid={pid} published={published} />
    <Attention view={view} onGo={onGo} />
    {act1.value ? <GoalPanel programmeId={pid} milestone={milestone} reload={act1.reload} /> : <div className="skel" style={{height: 90}} aria-hidden="true" />}
    <div id="funding" />
    <div className="bench two">
      <Budget key={pid} id={pid} quiet />
      <div className="col" style={{gap: 18}}>
        <FundingPanel communityId={view.community.id} programmeId={pid} assetId={view.programme.settlementAssetId} />
        <div className="panel manage"><TreasuryPanel communityId={view.community.id} run={run} refresh={refresh} /></div>
      </div>
    </div>
    {act1.value && <details className="more"><summary>How this campaign works</summary><ProgrammeTerms view={view} activation={act1.value} onGo={onGo} /></details>}
    <InviteSheet view={view} open={invite} onClose={() => setInvite(false)} milestone={!!milestone} onIssued={() => void act1.reload()} />
  </div>;
}

function Access({view}: {view: ProgrammeView}) {
  const {run, refresh, toast} = useApp();
  const money = useAssetMoney(view.programme.settlementAssetId);
  const [busy, act] = useAction(run);
  const grants = useFetch(() => api<any[]>('/commerce/programmes/' + view.programme.id + '/sponsorships'), [view.programme.id], 5000);
  const people = useFetch(() => api<{id: string; display_name: string}[]>('/communities/' + view.community.id + '/members'), [view.community.id]);
  // Customers who joined through an invitation use that funding; adding services for them happens under Customers.
  const invited = useFetch(() => api<{allowances: {member_id: string; revoked_at: string | null}[]}>('/commerce/programmes/' + view.programme.id + '/activation'), [view.programme.id]);
  const funded = new Set((invited.value?.allowances ?? []).filter(x => !x.revoked_at).map(x => x.member_id));
  const choices = (people.value ?? []).filter(p => !funded.has(p.id));
  const published = view.offers.filter(o => o.state === 'published');
  return <div className="cockpit">
    <div className="panel"><h2>Who can use what</h2><p className="small muted" style={{marginBottom: 6}}>A limit is permission to use a service, not cash. Removing it stops new charges; payments already under way finish first.</p>
      {grants.error ? <ErrorPanel message="We couldn’t load service access." retry={() => void grants.reload()} /> : grants.loading ? <Skeletons rows={2} h={60} /> : !(grants.value ?? []).length ? <Empty spot="activity" title="No one yet"><p>Give a customer a limit for an approved service and it appears here.</p></Empty> :
        <div className="list">{grants.value!.map(g => { const gone = g.revoked_at || new Date(g.expires_at).getTime() <= Date.now(); return <div className="item" key={g.id} style={{flexWrap: 'wrap'}}><span className="dot sun"><Icon name="shield" size={20} /></span><span className="grow"><b>{g.title} · {g.display_name}</b><small>{money(g.spending_limit)} limit · {money(g.reserved)} held · {money(g.spent)} spent · {g.revoked_at ? 'Revoked' : gone ? 'Expired' : 'Expires ' + new Date(g.expires_at).toLocaleString()}</small></span>
          {!g.revoked_at && <Button tone="line" small busy={busy} onClick={() => void act(async () => { await api('/commerce/sponsorships/' + g.id + '/revoke', 'POST', {}); await grants.reload(); await refresh(); })}>Revoke</Button>}</div>; })}</div>}</div>
    <form className="panel form" onSubmit={e => { const v = form(e); void act(async () => { await api('/commerce/offers/' + v.offer + '/sponsorships', 'POST', {memberId: v.member, limit: parseUnits(v.limit, money.asset!), expiresAt: new Date(Date.now() + 86400000).toISOString()}); await grants.reload(); toast('Access granted for 24 hours.'); }); }}>
      <h2>Give access</h2>
      {!published.length ? <p className="notice">Approve an expert or service first, then give customers access to it.</p> : people.error || invited.error ? <ErrorPanel message="We couldn’t check which customers can use this service." retry={() => { void people.reload(); void invited.reload(); }} /> : people.loading || invited.loading ? <Skeletons rows={2} h={40} /> : !choices.length ? <p className="notice">{funded.size ? 'Your invited customers already have funding. To let them use another service, add it under their name above.' : 'No customers yet. Invite one from Overview.'}</p> : <>
        <label className="field">Expert or service<select name="offer">{published.map(o => <option key={o.id} value={o.id}>{o.title}</option>)}</select></label>
        <label className="field">Customer<select name="member">{choices.map(p => <option key={p.id} value={p.id}>{p.display_name}</option>)}</select></label>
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
  return <div className="panel expert-invite"><div className="grow"><h2>Invite an expert</h2><p className="small muted">They publish a service and you approve it. The link lasts 7 days.</p>{view.programme.status !== 'published' && <small className="muted">Activate the campaign first.</small>}</div>
    {url ? <div className="row" style={{flex: '1 1 260px'}}><input className="input" readOnly value={url} onFocus={e => e.currentTarget.select()} aria-label="Expert invitation link" /><Button tone="primary" small onClick={() => { void navigator.clipboard?.writeText(url); toast('Link copied'); }}><Icon name="copy" size={16} fill={false} />Copy</Button></div>
      : <Button tone="soft" small busy={busy} disabled={view.programme.status !== 'published'} onClick={() => void make()}>Create expert link</Button>}
  </div>;
}

type ReadyService = {id: string; title: string; brief: string; host: string; rate: string};
/** Guides whose experts agreed that any campaign may add them: one click, same price and terms. */
function ReadyServices({view}: {view: ProgrammeView}) {
  const {run, refresh, toast} = useApp();
  const money = useAssetMoney(view.programme.settlementAssetId);
  const [busy, act] = useAction(run);
  const path = '/commerce/programmes/' + view.programme.id + '/ready-services';
  const ready = useFetch(() => api<ReadyService[]>(path), [view.programme.id, view.offers.length]);
  if (view.programme.status !== 'published') return null;
  if (ready.error) return <ErrorPanel message="We couldn’t check for guides you can add." retry={() => void ready.reload()} />;
  if (!ready.value?.length) return null;
  return <section className="wsb"><div className="wsb-h"><h2>Ready to add</h2></div>
    <p className="small muted">These experts agreed that any campaign can use their guide. Adding one spends nothing until a customer gets it.</p>
    <div className="panel list" style={{padding: '4px 16px'}}>{ready.value.map(o => <div className="item" key={o.id}>
      <span className="dot"><Icon name={kindInfo.resource.icon} size={20} /></span><span className="grow"><b>{o.title}</b><small>{o.host} · {money(o.rate)} each</small>
        <details className="sp-terms"><summary>What it covers</summary><p>{o.brief}</p></details></span>
      <Button tone="primary" small busy={busy} onClick={() => void act(async () => { await api(path + '/' + o.id, 'POST', {}); toast('Added. Customers can use it now.'); await refresh(); })}>Add</Button></div>)}</div>
  </section>;
}

function OrgOffers({view}: {view: ProgrammeView}) {
  const {run, refresh} = useApp();
  const money = useAssetMoney(view.programme.settlementAssetId);
  const [busy, act] = useAction(run);
  const drafts = view.offers.filter(o => o.state === 'draft'), live = view.offers.filter(o => o.state === 'published');
  const services = (list: typeof view.offers, pending: boolean) => <Table label={pending ? 'Services waiting for approval' : 'Approved services'} head={['Service', 'Expert', 'Price', 'Status']}>
    {list.map(o => <tr key={o.id}>
      <td>{pending ? <b>{o.title}</b> : <a className="rowlink" href={'/app/communities/' + view.community.id + '/programmes/' + view.programme.id + '/services/' + o.id}>{o.title}</a>}<small>{kindInfo[o.kind].label}</small>
        <p className="small muted">{releaseRule(o)}</p></td>
      <td data-l="Expert">{o.host}</td>
      <td data-l="Price" className="num">{money(o.rateUnits ?? o.rate_shannons)}{o.kind === 'session' ? ' ' + sessionRate(o.unit_seconds) : ''}</td>
      <td data-l="Status">{pending ? <Button tone="primary" small busy={busy} onClick={() => void act(async () => { await api('/commerce/offers/' + o.id + '/publish', 'POST', {}); await refresh(); })}>Approve and publish</Button>
        : <div className="row wrap"><Status tone={o.available === false ? 'bad' : 'good'}>{o.available === false ? 'Unavailable' : 'Live'}</Status><StopOffering offer={o} /></div>}</td></tr>)}
  </Table>;
  if (!view.offers.length) return <div className="col" style={{gap: 18}}><Empty spot="community" title="Choose who helps your customers"><p>Experts publish services to your campaign and you approve them. Invite the people you trust, or offer a service yourself from the expert desk.</p><a className="btn soft" href="/app/provider">Offer a service myself</a></Empty><ReadyServices view={view} /><InviteExpert view={view} /></div>;
  return <div className="col" style={{gap: 18}}>
    <ReadyServices view={view} />
    <InviteExpert view={view} />
    {drafts.length > 0 && <section className="wsb"><div className="wsb-h"><h2>Waiting for your approval</h2></div>{services(drafts, true)}</section>}
    <section className="wsb"><div className="wsb-h"><h2>Approved</h2></div>{live.length ? services(live, false) : <p className="muted">None yet.</p>}</section>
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
  if (token) return <div className="cockpit"><div className="col" style={{gap: 14}}><h2>Paid contributions</h2><p className="notice" role="note"><Icon name="shield" size={20} /><span>Paid tasks pay out in CKB, so they are not available in a campaign funded in another currency. Customer benefits and sponsored services are.</span></p></div></div>;
  return <div className="cockpit">
    <div className="col" style={{gap: 14}}>
      <div className="row between"><h2>Paid contributions</h2><Button tone="primary" small onClick={() => setOpen(true)}><Icon name="plus" size={16} fill={false} />New task</Button></div>
      {!view.tasks.length ? <Empty spot="earnings" title="No tasks yet"><p>Publishing a task sets its full reward aside.</p></Empty> : view.tasks.map(t => <div className="panel" key={t.id}>
        <div className="row wrap between"><div><Status tone={t.state === 'published' ? 'good' : t.state === 'draft' ? 'wait' : 'off'}>{t.state === 'published' ? 'Open' : t.state === 'draft' ? 'Draft' : 'Closed'}</Status> <span className="small faint">{t.approved_awards}/{t.max_awards} awards · {t.submission_count} submissions</span><h3 style={{marginTop: 6}}>{t.title}</h3></div><span className="num" style={{fontSize: '1.2rem'}}>{money(t.reward_each)}</span></div>
        <p className="muted small" style={{margin: '6px 0 12px'}}>{t.description}</p>
        <div className="row wrap">
          {t.state === 'draft' && <Button tone="primary" small disabled={!ready} busy={busy} onClick={() => void act(async () => { await api('/tasks/' + t.id + '/publish', 'POST', {}); await refresh(); })}>{ready ? 'Publish and set aside funds' : 'Publish the campaign first'}</Button>}
          {t.state === 'published' && <><Button tone="soft" small onClick={() => setReviewing(t.id)}>Review submissions</Button><Button tone="line" small busy={busy} onClick={() => void act(async () => { await api('/tasks/' + t.id + '/close', 'POST', {}); await refresh(); })}>Close task</Button></>}
        </div></div>)}
    </div>
    {reviewing && <div className="panel"><h2>Submissions</h2>{subs.loading ? <Skeletons rows={2} h={80} /> : !(subs.value ?? []).length ? <p className="muted small">No submissions to review.</p> : <div className="col">{subs.value!.map(s => <div className="panel flat" key={s.id}><b>{s.display_name}</b> <span className="tag">{s.state}</span><p className="small" style={{margin: '8px 0', whiteSpace: 'pre-wrap'}}>{s.contribution}</p>
      {s.state === 'submitted' && <div className="row wrap"><Button tone="mint" small busy={busy} onClick={() => void act(async () => { await api('/task-submissions/' + s.id + '/review', 'POST', {decision: 'approve'}); await subs.reload(); await refresh(); })}>Approve reward</Button><Button tone="line" small busy={busy} onClick={() => void act(async () => { await api('/task-submissions/' + s.id + '/review', 'POST', {decision: 'reject'}); await subs.reload(); await refresh(); })}>Reject</Button></div>}
      {s.reward_state === 'approved_unpaid' && <p className="tiny faint">Approved. It can be spent once the payment completes.</p>}</div>)}</div>}</div>}
    <Sheet open={open} onClose={() => setOpen(false)} title="Create a funded task">
      <form className="form" onSubmit={e => { const v = form(e); void act(async () => { await api('/programmes/' + view.programme.id + '/tasks', 'POST', {title: v.title, description: v.description, rewardEach: ckbToShannons(v.rewardEach), maxAwards: Number(v.maxAwards), closesAt: v.closesAt || undefined}); await refresh(); setOpen(false); toast('Task draft created.'); }); }}>
        <label className="field">Title<input name="title" maxLength={120} required /></label>
        <label className="field">Brief<textarea name="description" maxLength={10000} rows={4} required /></label>
        <div className="two"><label className="field">Reward each (CKB)<input name="rewardEach" inputMode="decimal" placeholder="0.5" required /></label><label className="field">Max awards<input name="maxAwards" type="number" min="1" max="1000" required /></label></div>
        <label className="field">Deadline (optional)<input name="closesAt" type="datetime-local" /></label>
        <p className="small muted">A draft costs nothing. Publishing sets the full reward aside.</p>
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
  const listed = useFetch(() => api<string[]>('/commerce/ready-services/mine'), []);
  const [listing, list] = useAction(run);
  const [alerts, setAlerts] = useState(() => 'Notification' in window ? Notification.permission : 'denied');
  const reload = async () => { await refresh(); await profiles.reload(); };
  const firstRun = !profiles.loading && !enrolled && incoming.length === 0 && mineOffers.length === 0;
  return <div className="page">
    <div className="page-head"><h1>Expert desk</h1>{alerts === 'default' && <Button tone="soft" small onClick={() => void Notification.requestPermission().then(setAlerts)}>Alert me when a customer asks</Button>}<Button tone="primary" small onClick={() => setSheet(true)} disabled={!enrolled} title={enrolled ? undefined : 'Add where you get paid first'}><Icon name="plus" size={16} fill={false} />New service</Button></div>
    {(() => { const pending = mineOffers.filter(x => x.o.state === 'draft'); return pending.length > 0 && <p className="upnext" role="status"><Icon name="clock" size={18} /><span className="grow"><b>{pending.length === 1 ? pending[0].o.title : pending.length + ' services'}</b><small>Waiting for {pending.length === 1 ? pending[0].v.community.name : 'the sponsors'} to approve. Customers see {pending.length === 1 ? 'it' : 'them'} once approved.</small></span></p>; })()}
    {firstRun ? <ExpertStart /> : <ExpertDesk cases={incoming} />}
    <div className="bench" style={{marginTop: 28}}>
      {!firstRun && <section><h2 style={{marginBottom: 10}}>Your services</h2>
        {profiles.loading ? <Skeletons rows={2} h={64} /> : !mineOffers.length ? <div className="stub-empty"><Icon name="plus" size={22} fill={false} /><b>{enrolled ? 'Publish your first service' : 'No services yet'}</b>{enrolled ? <Button tone="primary" small onClick={() => setSheet(true)}>New service</Button> : <small>Add where you get paid to start</small>}</div> :
          <div className="panel list" style={{padding: '4px 16px'}}>{mineOffers.map(({v, o}) => {
            const live = o.state === 'published';
            const Row = live ? 'a' : 'div';
            return <React.Fragment key={o.id}>
              <Row className="item" href={live ? '/app/communities/' + v.community.id + '/programmes/' + v.programme.id + '/services/' + o.id : undefined}>
                <span className="dot"><Icon name={kindInfo[o.kind].icon} size={20} /></span>
                <span className="grow"><b>{o.title}</b><small>{kindInfo[o.kind].label} · {v.community.name}</small></span>
                <span className="num">{assets.fmt(v.programme.settlementAssetId)(o.rateUnits ?? o.rate_shannons)}</span>
                <Status tone={live ? 'good' : o.state === 'closed' ? 'off' : 'wait'}>{live ? 'Live' : o.state === 'closed' ? 'Closed' : 'Awaiting approval'}</Status>
              </Row>
              {o.kind === 'resource' && live && listed.value && <label className="small muted row" style={{padding: '0 0 10px', gap: 8}}><input type="checkbox" disabled={listing} checked={listed.value.includes(o.id)} onChange={e => { const ready = e.target.checked; void list(async () => { await api('/commerce/offers/' + o.id + '/ready', 'POST', {ready}); await listed.reload(); }); }} />Let new businesses add this guide at the same price</label>}
            </React.Fragment>;
          })}</div>}</section>}
      <section><div className="panel"><div className="row between"><b>Where you get paid</b><span className={'status ' + (enrolled ? 'on' : 'wait')}>{enrolled ? 'Verified' : 'Not added'}</span></div>
        {enrolled && <p className="small muted" style={{margin: '6px 0 0'}}>{(profiles.value ?? []).map(p => p.name).join(', ')}</p>}
        {enrolled && <Readiness profiles={profiles.value ?? []} />}
        <ProviderEnroll run={run} refresh={reload} open={enrolled ? false : undefined} label={enrolled ? 'Add another' : 'Add where you get paid'} /></div></section>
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
  return <ul className="olist" aria-label="Receiving by currency" style={{marginTop: 8}}>{profiles.flatMap(p => list.map(a => {
    const entry = approved(p).find(x => x.settlementAssetId === a.id);
    const [label, tone] = !entry ? ['Not enabled', 'wait'] : entry.state === 'reachable' ? ['Ready to receive', 'on'] : ['Approved, not reachable now', 'wait'];
    return <li key={p.id + a.id}><span className="grow"><b>{a.symbol}</b><small className="muted" style={{display: 'block'}}>{profiles.length > 1 ? p.name + ' · ' : ''}{a.testnet && a.kind !== 'native' ? 'Test currency, no real-world value' : a.name}{!entry ? '. Ask the Twillby team to set up receiving it for this wallet.' : entry.state === 'unavailable' ? '. Twillby cannot reach the payment route for it right now; services in it show as unavailable until it can.' : ''}</small></span><span className={'status ' + tone}>{label}</span></li>;
  }))}</ul>;
}

/** First run for an independent expert: what happens, in order, and what to do now. */
function ExpertStart() {
  return <section className="panel" aria-label="Get set up">
    <h2 style={{margin: '0 0 4px'}}>Get paid to help customers</h2>
    <p className="muted" style={{margin: '0 0 18px'}}>Businesses pay you for work you deliver to their customers.</p>
    <ol className="setup">
      <li><div className="setup-n">1</div><div className="setup-b"><h3>Add where you get paid</h3><p className="small muted">You sign a small test request to prove the wallet is yours. Nothing is paid.</p><a className="btn primary small" href="/app/wallet?for=payout">Add where you get paid</a></div></li>
      <li><div className="setup-n">2</div><div className="setup-b"><h3>Create a service</h3><p className="small muted">A live session, a review or a guide, at your price.</p></div></li>
      <li><div className="setup-n">3</div><div className="setup-b"><h3>A business approves it</h3><p className="small muted">Then their customers can ask for you. Have an invitation link? Open it first.</p></div></li>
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
    {asset && !eligible.length && <p className="notice" role="alert"><Icon name="alert" size={20} /><span>This campaign pays in {asset.symbol}. Choose a campaign that pays in a currency your wallet can receive, or ask Twillby to enable {asset.symbol}.</span></p>}
    {!asset && <p className="notice" role="alert"><Icon name="alert" size={20} /><span>This campaign pays in a currency Twillby does not recognise, so a price cannot be set safely.</span></p>}
    {asset && eligible.length > 0 && (kind !== 'resource' || resource) && <form className="form" onSubmit={e => { const v = form(e); const profile = eligible.find(p => p.id === v.profileId); void act(async () => {
      await api('/commerce/offers', 'POST', {programmeId: v.programmeId, profileId: profile.id, hostAccountId: profile.host_account_id, kind, resourceId: resource?.id, title: v.title, brief: v.brief, rate: parseUnits(v.rate, asset!), unitSeconds: Number(v.unitSeconds ?? 30), maxUnits: Number(v.maxUnits ?? 12), reviewSeconds: Number(v.reviewSeconds ?? 1800), authority: v.authority ?? 'requester', requirements: (v.requirements ?? '').split('\n').map(l => l.trim()).filter(Boolean)});
      await refresh(); onClose(); toast('Sent to the sponsor for approval.');
    }); }}>
      <div className="two"><label className="field">Paid to<select name="profileId">{eligible.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="field">Campaign<select name="programmeId" value={chosen?.programme.id} onChange={e => setPid(e.target.value)}>{views.map(v => <option key={v.programme.id} value={v.programme.id}>{v.community.name} · {v.programme.name}</option>)}</select></label></div>
      <label className="field">Title<input name="title" maxLength={120} required defaultValue={kind === 'resource' ? resource?.title : undefined} /></label>
      <label className="field">What the customer will receive<textarea name="brief" minLength={20} maxLength={12000} required rows={3} /></label>
      <label className="field">{kind === 'session' ? `Price per 30 seconds (${asset!.symbol})` : `Price (${asset!.symbol})`}<input name="rate" inputMode="decimal" required placeholder="e.g. 15" /><small>This campaign pays in {asset!.symbol}. Prices are exact to {asset!.decimals} decimal places.</small></label>
      <AssetNote asset={asset} who="provider" />
      {kind === 'session' && <div className="two"><input type="hidden" name="unitSeconds" value="30" /><label className="field">Longest session<select name="maxUnits" defaultValue="10">{[3, 5, 10, 15, 30, 60].map(m => <option key={m} value={m * 2}>{m} minutes</option>)}</select></label></div>}
      {kind === 'review' && <><div className="two"><label className="field">Time to deliver<select name="reviewSeconds" defaultValue="1800">{[5, 10, 15, 30].map(m => <option key={m} value={m * 60}>{m} minutes</option>)}</select></label><label className="field">You get paid when<select name="authority"><option value="requester">The customer accepts it</option><option value="organizer">The sponsor accepts it</option><option value="product_verifier">The sponsor’s product confirms the fix</option></select></label></div>
        <label className="field">What your review will include (one per line)<textarea name="requirements" required rows={3} defaultValue={'Explain the main finding with a concrete example\nProvide actionable next steps and a verification plan'} /></label></>}
      <Button tone="primary" busy={busy}>Send for approval</Button></form>}
  </Sheet>;
}
