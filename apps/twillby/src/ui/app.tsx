import React, {useEffect, useRef, useState} from 'react';
import {api} from '../api.js';
import {invitationCode, programmePath} from '../consumer-routes.js';
import {stopOwnerService} from '../owner-wallet-browser.js';
import {ActivityPage} from './activity.js';
import {Icon, Logo, Mark, Spot} from './art.js';
import {AppProvider, Button, Empty, ErrorPanel, Skeletons, money, receiptPath, useApp, useAction, useTheme, type Member} from './core.js';
import {Landing} from './landing.js';
import {Communities, ContributionPage, Explore, Home, ServicePage} from './member-pages.js';
import {Money} from './money-page.js';
import {Organizer, Provider} from './workspaces.js';
import './ui.css';
import './tailwind.css';

const NAV = [['Home', '/app', 'home'], ['Explore', '/app/explore', 'explore'], ['Communities', '/app/communities', 'people'], ['Money', '/app/wallet', 'money']] as const;

export default function Twillby({fixture}: {fixture?: string}) {
  const [member, setMember] = useState<Member | null | undefined>();
  const [path] = useState(location.pathname.replace(/\/$/, '') || '/');
  useTheme();
  useEffect(() => { api<Member>('/me').then(setMember).catch(() => setMember(null)); }, []);
  const bar = fixture ? <div className="fixture-bar" role="note">FIXTURE DATA · NOT REAL FUNDS · {fixture}</div> : null;
  if (member === undefined) return <>{bar}<div className="boot" role="status" aria-label="Opening Twillby"><Mark size={54} animate /></div></>;
  if (!member) return <>{bar}<Landing path={path} onAuth={m => { setMember(m); if (location.pathname === '/') history.replaceState(null, '', '/app'); }} /></>;
  return <>{bar}<AppProvider member={member} onSignOut={() => setMember(null)}>{() => <Shell member={member} />}</AppProvider></>;
}

function Shell({member}: {member: Member}) {
  const {data, error, loading, path, refresh, live, signOut} = useApp();
  const seg = path.split('/');
  const section = seg[2] ?? 'home';
  const active = section === 'explore' ? 1 : section === 'communities' || section === 'join' ? 2 : section === 'wallet' ? 3 : section === 'organizer' || section === 'provider' ? -1 : 0;
  const nav = (cls: string) => <nav className={cls} aria-label="Main">
    <span className="pill" style={{['--py' as string]: active * 62 + 'px', ['--px' as string]: active * 100 + '%', opacity: active < 0 ? 0 : 1} as React.CSSProperties} />
    {NAV.map(([label, url, icon], i) => <a key={url} href={url} aria-current={i === active ? 'page' : undefined}><Icon name={icon} size={22} fill={i === active} /><span>{label}</span></a>)}
  </nav>;
  return <div className="shell">
    <aside className="rail"><a href="/app" aria-label="Twillby home" className="brand"><Mark size={34} /></a>{nav('nav')}<div className="spacer" />
      <div className="roles" aria-label="Workspaces"><a href="/app/organizer" aria-current={section === 'organizer' ? 'page' : undefined}>Organizer</a><a href="/app/provider" aria-current={section === 'provider' ? 'page' : undefined}>Provider</a></div></aside>
    <div className="main">
      <header className="top"><a href="/app" className="brand-m" aria-label="Twillby home"><Logo size={26} /></a><span className="grow" /><span className="tag" title="Test funds only"><i style={{background: 'var(--mint)'}} />Pudge testnet</span><Profile member={member} onSignOut={() => void signOut()} /></header>
      <main>{!data ? (error ? <div className="page"><ErrorPanel message={error} retry={() => void refresh()} /></div> : <div className="page"><Skeletons rows={3} h={150} /></div>) : <Route member={member} seg={seg} />}</main>
    </div>
    <Capsule />
    <div className="dock">{nav('nav')}</div>
  </div>;
}

function Route({member, seg}: {member: Member; seg: string[]}) {
  const {data, run, go, refresh} = useApp();
  const d = data!;
  const [, , page, communityId, , programmeId, detail, detailId] = seg;
  if (page === 'wallet') return <Money />;
  if (page === 'explore') return <Explore />;
  if (page === 'organizer') return <Organizer />;
  if (page === 'provider') return <Provider member={member} />;
  if (page === 'join') return <Invite token={communityId} />;
  if (page === 'communities') {
    const view = d.programmes.find(v => v.community.id === communityId && v.programme.id === programmeId);
    if (view && detail === 'services') { const offer = view.offers.find(o => o.id === detailId && o.state === 'published'); if (offer) return <ServicePage key={offer.id} {...{view, offer, member}} />; }
    if (view && detail === 'opportunities') { const task = view.tasks.find(t => t.id === detailId && t.state !== 'draft'); if (task) return <ContributionPage key={task.id} {...{task, view, member}} />; }
    if (view && detail === 'activity') return <ActivityPage key={detailId} id={detailId} view={view} member={member} stopOnLeave />;
    if (detail) return <div className="page"><Empty spot="offline" title="That is not available"><p>It may have been unpublished, or the link is for another community.</p><a className="btn soft" href="/app">Back home</a></Empty></div>;
    return <Communities communityId={communityId} programmeId={programmeId} />;
  }
  return <Home member={member} />;
}

function Invite({token}: {token: string}) {
  const {run, go, refresh} = useApp();
  const [busy, act] = useAction(run);
  return <div className="page"><div className="panel" style={{maxWidth: 520, margin: '40px auto', textAlign: 'center', padding: 32}}><div style={{width: 200, margin: '0 auto'}}><Spot name="community" /></div><h1>You have been invited</h1><p className="muted" style={{margin: '8px 0 20px'}}>Accept to join the community and see what it has on offer.</p>
    <Button tone="primary" busy={busy} onClick={() => void act(async () => {
      if (!invitationCode.test(token ?? '')) throw Error('This invitation link is not valid.');
      const joined = await api<{communityId: string; programmeId: string}>('/invitations/' + token + '/join', 'POST', {});
      await refresh(); go(programmePath(joined.communityId, joined.programmeId));
    })}>{busy ? 'Joining…' : 'Accept invitation'}</Button></div></div>;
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
      <a role="menuitem" href="/app/organizer"><Icon name="store" size={20} />Organizer workspace</a>
      <a role="menuitem" href="/app/provider"><Icon name="bolt" size={20} />Provider workspace</a><hr />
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
