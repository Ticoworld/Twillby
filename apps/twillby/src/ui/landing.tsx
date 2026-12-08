import React, {useEffect, useState} from 'react';
import {api} from '../api.js';
import {Art, HeroWeave, Icon, Logo} from './art.js';
import {Button, Segmented, Sheet, kindInfo, money, type Member} from './core.js';

type Preview = {name: string; offers: {title: string; brief: string; kind: keyof typeof kindInfo; amount: string; unitSeconds: number}[]};
const ROLES = {
  organizer: {label: 'Organizers', head: 'Fund what your community needs.', lines: ['Set a budget and sponsor services for members', 'Reward useful contributions when they are approved', 'Watch every payment and what is left']},
  member: {label: 'Members', head: 'Use it, earn it, keep it.', lines: ['Join and use sponsored help without setting up a wallet', 'Contribute to earn rewards that are yours once paid', 'Spend your earnings across communities']},
  provider: {label: 'Providers', head: 'Offer help and get paid.', lines: ['Publish a resource, a live session or a review', 'Payment is confirmed before you deliver', 'Receipts you can verify yourself']},
} as const;

export function Landing({path, onAuth}: {path: string; onAuth: (m: Member) => void}) {
  const invited = path.includes('/join/');
  const [open, setOpen] = useState(false);
  const [signIn, setSignIn] = useState(false);
  const [role, setRole] = useState<keyof typeof ROLES>('member');
  const [preview, setPreview] = useState<Preview>();
  useEffect(() => { void api<Preview>('/preview').then(setPreview).catch(() => {}); }, []);
  const start = (mode: boolean) => { setSignIn(mode); setOpen(true); };
  useEffect(() => { if (invited) setOpen(true); }, [invited]);
  const r = ROLES[role];
  return (
    <div className="landing">
      <div className="wash" />
      <div className="bar-top"><Logo /><Button tone="soft" small onClick={() => start(true)}>Sign in</Button></div>
      <section className="hero">
        <div>
          {invited && <p className="tag sun" style={{marginBottom: 14}}><Icon name="gift" size={14} fill={false} />You have been invited to a community</p>}
          <h1>Give your community its <em>own economy.</em></h1>
          <p className="lede">Fund programmes, sponsor useful services, reward contributions. Members use what the community pays for, and keep what they earn.</p>
          <div className="row wrap">
            <Button tone="primary" onClick={() => start(false)}>{invited ? 'Join the community' : 'Get started'}</Button>
            {preview && preview.offers.length > 0 && <a className="btn line" href="#preview">See what is on offer</a>}
          </div>
          <div className="roles-tabs">
            <Segmented label="Who are you?" value={role} onChange={setRole} options={(Object.keys(ROLES) as (keyof typeof ROLES)[]).map(k => [k, ROLES[k].label] as const)} />
            <div className="role-card" key={role}><b>{r.head}</b><ul style={{margin: '6px 0 0', paddingLeft: 18, color: 'var(--ink-2)'}}>{r.lines.map(t => <li key={t}>{t}</li>)}</ul></div>
          </div>
        </div>
        <div className="stage"><HeroWeave focus={role} /></div>
      </section>

      <section style={{maxWidth: 1240, margin: '0 auto', padding: '10px clamp(16px,4vw,48px)'}}>
        <div className="bento">
          <div className="tile sun span3"><span className="label">Community-paid</span><b className="display" style={{fontSize: '1.35rem'}}>No wallet needed to start.</b><span className="hint">Organizers pay the provider directly. Your allowance is permission to use a service, not money you hold.</span></div>
          <div className="tile mint span3"><span className="label">Yours</span><b className="display" style={{fontSize: '1.35rem'}}>Earnings you keep.</b><span className="hint">Rewards become yours once they actually settle, and you can spend them in any community.</span></div>
        </div>
      </section>

      {preview && preview.offers.length > 0 && <section id="preview" style={{maxWidth: 1240, margin: '0 auto', padding: '26px clamp(16px,4vw,48px) 80px'}}>
        <div className="eyebrow">Open programme</div><h2 style={{margin: '4px 0 14px'}}>{preview.name}</h2>
        <div className="grid">{preview.offers.map(o => (
          <button key={o.kind + o.title} className="card" style={{textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit', padding: 0}} onClick={() => start(false)}>
            <Art seed={o.title} kind={o.kind} /><span className="badge tag violet">{kindInfo[o.kind].label}</span>
            <span className="body"><h3>{o.title}</h3><p>{o.brief}</p><span className="foot"><span className="price">{money(o.amount)}{o.kind === 'session' && <small> / {o.unitSeconds}s</small>}</span><span className="link small">Join to use ›</span></span></span>
          </button>))}</div>
      </section>}
      <p className="tiny faint" style={{textAlign: 'center', padding: '0 16px 40px'}}>Pudge testnet · test funds only</p>

      <Sheet open={open} onClose={() => setOpen(false)} title={signIn ? 'Welcome back' : invited ? 'Create an account to join' : 'Create your account'}>
        <AuthForm signIn={signIn} onSwitch={() => setSignIn(!signIn)} onAuth={m => { setOpen(false); onAuth(m); }} />
      </Sheet>
    </div>
  );
}

function AuthForm({signIn, onSwitch, onAuth}: {signIn: boolean; onSwitch: () => void; onAuth: (m: Member) => void}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const credentials = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setError('');
    try { await api(signIn ? '/auth/sign-in/email' : '/auth/sign-up/email', 'POST', credentials); onAuth(await api<Member>('/me')); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <form className="form" onSubmit={submit}>
    {!signIn && <label className="field">Your name<input name="name" autoComplete="name" required /></label>}
    <label className="field">Email<input name="email" type="email" autoComplete="email" required /></label>
    <label className="field">Password
      <span style={{position: 'relative', display: 'block'}}><input name="password" type={show ? 'text' : 'password'} autoComplete={signIn ? 'current-password' : 'new-password'} minLength={12} maxLength={200} required style={{paddingRight: 70}} />
        <button type="button" className="link small" style={{position: 'absolute', right: 14, top: 14}} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button></span>
      {!signIn && <small>At least 12 characters.</small>}
    </label>
    {error && <p className="notice bad" role="alert">{error}</p>}
    <Button tone="primary" block busy={busy}>{busy ? 'One moment…' : signIn ? 'Sign in' : 'Create account'}</Button>
    <button type="button" className="link" onClick={onSwitch}>{signIn ? 'New here? Create an account' : 'Have an account? Sign in'}</button>
  </form>;
}
