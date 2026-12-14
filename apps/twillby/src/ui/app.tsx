import React, {Suspense, lazy, useEffect, useRef, useState} from 'react';
import {api} from '../api.js';
import {invitationCode, programmePath} from '../consumer-routes.js';
import {stopOwnerService} from '../owner-wallet-browser.js';
import {ActivityPage} from './activity.js';
import {Icon, Logo, Mark, Spot} from './art.js';
import {AppProvider, Button, Empty, ErrorPanel, PageSkeleton, Skeletons, money, receiptPath, useApp, useAction, useTheme, type Member} from './core.js';
import {Invite} from './invite.js';
import {ConnectionBar, ErrorBoundary} from './resilience.js';
import {Landing} from './landing.js';
import {Communities, ContributionPage, Explore, Home, ServicePage} from './member-pages.js';
import {Money} from './money-page.js';
import {PassPage, PassesPage} from './passes.js';
import {TourBar} from './tour.js';
import {AssetScope} from './assets.js';
import {OP_NAV, Operator, opTab, useOperatorAccess} from './operator.js';
import {ORG_NAV, Organizer, Provider, orgTab} from './workspaces.js';
const Sponsored = lazy(() => import('./sponsored.js'));
const Evidence = lazy(() => import('./evidence.js'));
import './ui.css';
import './tailwind.css';

const NAV = [['Home', '/app', 'home'], ['Find help', '/app/explore', 'explore'], ['Sponsors', '/app/communities', 'people'], ['Funds', '/app/wallet', 'money']] as const;

export default function Twillby({fixture, tour}: {fixture?: string; tour?: boolean}) {
  const [member, setMember] = useState<Member | null | undefined>();
  const [path, setPath] = useState(location.pathname.replace(/\/$/, '') || '/');
  useTheme();
  const scoped = path === '/app/sponsored';
  // Public product evidence: registration-free, reads no API. `/?evidence` works on every deployment; `/app/evidence` once the server lists it.
  const evidence = path === '/app/evidence' || (path === '/' && new URLSearchParams(location.search).has('evidence'));
  useEffect(() => { if (!scoped && !evidence) api<Member>('/me').then(setMember).catch(() => setMember(null)); }, [scoped, evidence]);
  if (evidence) return <Suspense fallback={<div className="boot" role="status" aria-label="Opening the evidence"><Mark size={54} animate /></div>}><Evidence /></Suspense>;
  if (scoped) return <Suspense fallback={<div className="boot" role="status" aria-label="Opening your help"><Mark size={54} animate /></div>}><Sponsored fixture={fixture} tour={tour} /></Suspense>;
  const bar = tour ? <TourBar /> : fixture ? <div className="fixture-bar" role="note">FIXTURE DATA · NOT REAL FUNDS · {fixture}</div> : null;
  if (member === undefined) return <>{bar}<div className="boot" role="status" aria-label="Opening Twillby"><Mark size={54} animate /></div></>;
  if (!member) return <>{bar}<Landing path={path} onAuth={m => { setMember(m); if (location.pathname === '/') history.replaceState(null, '', '/app'); }} /></>;
  return <>{bar}<AppProvider member={member} onSignOut={() => { setPath('/'); setMember(null); }}>{() => <Shell member={member} />}</AppProvider></>;
}

/** Which workspace the person is in decides what the rail offers: a founder runs a campaign, an expert works cases, a customer finds help. */
const EXPERT_NAV = [['Cases', '/app/provider', 'bolt'], ['Payouts', '/app/wallet?for=payout', 'money']] as const;
const CUSTOMER_VIEW = 'twillby:customer-view';

function Shell({member}: {member: Member}) {
  const {data, error, path, search, refresh, signOut, mine, go} = useApp();
  const seg = path.split('/');
  const section = seg[2] ?? 'home';
  const payout = section === 'wallet' && new URLSearchParams(search).get('for') === 'payout';
  const hosting = section === 'communities' && seg[6] === 'activity' && !!data?.programmes.some(v => v.activity.some(x => x.id === seg[7] && x.host_id === member.id));
  const mode = section === 'operator' ? 'operator' : section === 'organizer' ? 'campaigns' : section === 'provider' || payout || hosting ? 'expert' : 'customer';
  const isFounder = !!data?.communities.some(c => c.role === 'organizer');
  // A founder signs in to run a campaign, not to buy help: open the campaign workspace unless they chose the customer view or already use help themselves.
  useEffect(() => {
    if (!data || path !== '/app' || !isFounder || mine.length > 0) return;
    let chose = false; try { chose = !!sessionStorage.getItem(CUSTOMER_VIEW); } catch { /* private mode */ }
    if (!chose) go('/app/organizer');
  }, [data, path, isFounder, mine.length]);
  const isExpert = !!data?.programmes.some(v => v.offers.some(o => o.host_id === member.id));
  const operator = useOperatorAccess();
  const multi = isFounder || isExpert || operator || mode !== 'customer';
  const tab = orgTab(search);
  // A customer who has not used any help yet sees only what they can act on: Home and Find help. Sponsors and Funds appear once they matter.
  const seasoned = mine.length > 0 || !!data?.personalReady;
  const customerNav = seasoned ? NAV : NAV.slice(0, 2);
  const items: readonly (readonly [string, string, string])[] = mode === 'operator' ? OP_NAV.map(([k, label, icon]) => [label, '/app/operator' + (k === 'overview' ? '' : '?tab=' + k), icon] as const) : mode === 'campaigns' ? ORG_NAV.map(([k, label, icon]) => [label, '/app/organizer' + (k === 'overview' ? '' : '?tab=' + k), icon] as const) : mode === 'expert' ? EXPERT_NAV : customerNav;
  const active = mode === 'operator' ? OP_NAV.findIndex(([k]) => k === opTab(search)) : mode === 'campaigns' ? ORG_NAV.findIndex(([k]) => k === tab) : mode === 'expert' ? (payout ? 1 : 0) : section === 'explore' || (section === 'communities' && seg[6] === 'services') ? 1 : section === 'communities' && (seg[6] === 'activity') ? 0 : (section === 'communities' || section === 'join') && seasoned ? 2 : section === 'wallet' && seasoned ? 3 : (section === 'communities' || section === 'join' || section === 'wallet') ? -1 : 0;
  const pageName = ({explore: 'Find help', communities: 'Sponsors', join: 'Invitation', benefit: 'Pass', benefits: 'Passes', wallet: 'Funds', organizer: 'Business', provider: 'Expert desk', operator: 'Operator'} as Record<string, string>)[section] ?? 'Home';
  useEffect(() => { document.title = pageName + ' · Twillby'; }, [pageName]);
  const home = mode === 'operator' ? '/app/operator' : mode === 'campaigns' ? '/app/organizer' : mode === 'expert' ? '/app/provider' : '/app';
  const chooseCustomer = () => { try { sessionStorage.setItem(CUSTOMER_VIEW, '1'); } catch { /* private mode */ } };
  // A bottom bar with more places than fit scrolls instead of squeezing its labels; keep the current one on screen.
  useEffect(() => { document.querySelector('.dock [aria-current=page]')?.scrollIntoView({block: 'nearest', inline: 'nearest'}); }, [active, mode]);
  const nav = (cls: string) => <nav data-many={items.length > 5 || undefined} className={cls} aria-label={mode === 'operator' ? 'Operator' : mode === 'campaigns' ? 'Campaign' : mode === 'expert' ? 'Expert desk' : 'Main'} style={{['--n' as string]: items.length} as React.CSSProperties}>
    <span className="pill" style={{['--py' as string]: Math.max(active, 0) * 62 + 'px', ['--px' as string]: Math.max(active, 0) * 100 + '%', opacity: active < 0 ? 0 : 1} as React.CSSProperties} />
    {items.map(([label, url, icon], i) => <a key={url} href={url} aria-current={i === active ? 'page' : undefined}><Icon name={icon as never} size={22} fill={i === active} /><span>{label}</span></a>)}
  </nav>;
  const spaces: readonly (readonly [string, string, string])[] = [['Business', '/app/organizer', 'campaigns'], ['Expert desk', '/app/provider', 'expert'], ...(operator ? [['Operator', '/app/operator', 'operator'] as const] : []), ['Customer view', '/app', 'customer']];
  return <div className={'shell mode-' + mode}>
    <aside className="rail" aria-label="Twillby"><a href={home} aria-label="Twillby home" className="brand"><Mark size={34} /></a>{nav('nav')}<div className="spacer" />
      {multi && <div className="roles" role="group" aria-label="Switch workspace"><span className="roles-h">Workspace</span>{spaces.map(([label, url, m]) => <a key={url} href={url} aria-current={m === mode ? 'page' : undefined} onClick={m === 'customer' ? chooseCustomer : undefined}>{label}</a>)}</div>}</aside>
    <div className="main">
      <header className="top"><a href={home} className="brand-m" aria-label="Twillby home"><Logo size={26} /></a><span className="grow" /><span className="tag" title="Test funds only"><i style={{background: 'var(--mint)'}} />Pudge testnet</span><Profile member={member} onSignOut={() => void signOut()} />{multi && <nav className="ws-bar" aria-label="Workspaces">{spaces.map(([label, url, m]) => <a key={url} href={url} aria-current={m === mode ? 'page' : undefined} onClick={m === 'customer' ? chooseCustomer : undefined}>{m === 'customer' ? 'Customer' : label}</a>)}</nav>}</header>
      <ConnectionBar stale={!!data && !!error} retry={() => void refresh()} />
      <ErrorBoundary key={path}><main>{!data ? (error ? <div className="page"><ErrorPanel message={error} retry={() => void refresh()} /></div> : <PageSkeleton />) : <Route member={member} seg={seg} />}</main></ErrorBoundary>
    </div>
    <Capsule />
    {section !== 'join' && <div className="dock">{nav('nav')}</div>}
  </div>;
}

function Route({member, seg}: {member: Member; seg: string[]}) {
  const {data, run, go, refresh, search} = useApp();
  const d = data!;
  const [, , page, communityId, , programmeId, detail, detailId] = seg;
  if (page === 'benefit') return <PassPage key={communityId} cycleId={communityId} />;
  if (page === 'benefits') return <PassesPage />;
  if (page === 'wallet') return <Money />;
  if (page === 'explore') return <Explore />;
  if (page === 'operator') return <Operator tab={opTab(search)} />;
  if (page === 'organizer') return <Organizer />;
  if (page === 'provider') return <Provider member={member} />;
  if (page === 'join') return <Invite token={communityId} />;
  if (page === 'communities') {
    const view = d.programmes.find(v => v.community.id === communityId && v.programme.id === programmeId);
    const scope = (node: React.ReactElement) => <AssetScope assetId={view?.programme.settlementAssetId}>{node}</AssetScope>;
    if (view && detail === 'services') { const offer = view.offers.find(o => o.id === detailId && o.state === 'published'); if (offer) return scope(<ServicePage key={offer.id} {...{view, offer, member}} />); }
    if (view && detail === 'opportunities') { const task = view.tasks.find(t => t.id === detailId && t.state !== 'draft'); if (task) return scope(<ContributionPage key={task.id} {...{task, view, member}} />); }
    if (view && detail === 'activity') return scope(<ActivityPage key={detailId} id={detailId} view={view} member={member} stopOnLeave />);
    if (detail) return <div className="page"><Empty spot="offline" title="That is not available"><p>It may have been unpublished, or the link is for another community.</p><a className="btn soft" href="/app">Back home</a></Empty></div>;
    return scope(<Communities communityId={communityId} programmeId={programmeId} />);
  }
  return <Home member={member} />;
}

function Profile({member, onSignOut}: {member: Member; onSignOut: () => void}) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useTheme();
  const ref = useRef<HTMLDivElement>(null);
  const {path} = useApp();
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const next = theme === 'auto' ? 'dark' : theme === 'dark' ? 'light' : 'auto';
  return <div className="profile" ref={ref}>
    <button className="avatar" aria-haspopup="menu" aria-expanded={open} aria-label="Account menu" onClick={() => setOpen(!open)} style={{border: 0, cursor: 'pointer'}}>{(member.display_name || '?').slice(0, 1).toUpperCase()}</button>
    {open && <div className="menu" role="menu">
      <div style={{padding: '8px 12px'}}><b>{member.display_name}</b></div><hr />
      <a role="menuitem" href="/app/organizer"><Icon name="store" size={20} />Business</a>
      <a role="menuitem" href="/app/provider"><Icon name="bolt" size={20} />Expert desk</a><hr />
      <button role="menuitem" onClick={() => setTheme(next)}><Icon name={theme === 'dark' ? 'moon' : 'sun'} size={20} />Appearance: {theme}</button>
      <button role="menuitem" onClick={onSignOut}><Icon name="logout" size={20} />Sign out</button>
    </div>}
  </div>;
}

/** Floating live-session control: spend so far and Stop from anywhere. Values come from the backend poll. */
function Capsule() {
  const {live, path, run, refresh, go} = useApp();
  const [busy, act] = useAction(run);
  const item = live[0];
  if (!item || path.endsWith('/activity/' + item.item.id)) return null;
  const {view, item: a} = item;
  return <div className="capsule" role="region" aria-label="Live session">
    <span className="pulse" aria-hidden="true" />
    <a className="t" href={receiptPath(view, a.id)}><b>{a.title}</b><small>{a.state === 'stopping' ? 'Stopped · checking payments' : <>Spent <b style={{display: 'inline'}} className="num">{money(a.spent_shannons)}</b> · tap to open</>}</small></a>
    {a.state === 'active' && <Button tone="danger" small busy={busy} onClick={() => void act(async () => {
      const agreement = await api<any>('/commerce/agreements/' + a.id);
      const outcomes = await Promise.allSettled([stopOwnerService(agreement), api('/commerce/agreements/' + a.id + '/stop', 'POST', {})]);
      for (const o of outcomes) if (o.status === 'rejected') throw o.reason;
      await refresh();
    })}><Icon name="stop" size={16} fill={false} />Stop</Button>}
  </div>;
}
