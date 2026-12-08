import React, {useEffect, useState} from 'react';
import {api} from '../api.js';
import {Art, HeroWeave, Icon, Logo} from './art.js';
import {Button, Segmented, Sheet, kindInfo, money, type Member} from './core.js';

type Preview = {name: string; offers: {title: string; brief: string; kind: keyof typeof kindInfo; amount: string; unitSeconds: number}[]};
const ROLES = {
  organizer: {label: 'Sponsors', head: 'Fund help for the users who are stuck.', lines: ['Set a budget, an expiry and a cap per person', 'Approve the experts and services you trust', 'Pay only for delivered help, and see which blockers it cleared']},
  member: {label: 'Stuck users', head: 'Get expert help. Pay nothing.', lines: ['Your sponsor sets what you can use. No wallet to set up', 'See the rate and the limit before anything starts', 'Stop any time and keep the receipt']},
  provider: {label: 'Experts', head: 'Do the work. Get paid directly.', lines: ['Take scoped live sessions and reviews from approved sponsors', 'Payment is reserved before you start', 'Receipts you can verify on your own endpoint']},
} as const;

export function Landing({path, onAuth}: {path: string; onAuth: (m: Member) => void}) {
  const invited = path.includes('/join/');
  const [open, setOpen] = useState(false);
  const [signIn, setSignIn] = useState(false);
  const [role, setRole] = useState<keyof typeof ROLES>('organizer');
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
          {invited && <p className="tag sun" style={{marginBottom: 14}}><Icon name="gift" size={14} fill={false} />A sponsor has invited you to get help</p>}
          <h1>Don't lose customers because <em>they're stuck.</em></h1>
          <p className="lede">Fund expert help and digital tools for your users. Set spending limits, pay for actual services and keep unused funds under your control.</p>
          <div className="row wrap">
            <Button tone="primary" onClick={() => start(false)}>{invited ? 'Accept sponsored access' : 'Create a campaign'}</Button>
            <Button tone="line" onClick={() => start(true)}>{invited ? 'I have an account' : 'Access sponsored help'}</Button>
          </div>
          <div className="roles-tabs">
            <Segmented label="Who are you?" value={role} onChange={setRole} options={(Object.keys(ROLES) as (keyof typeof ROLES)[]).map(k => [k, ROLES[k].label] as const)} />
            <div className="role-card" key={role}><b>{r.head}</b><ul style={{margin: '6px 0 0', paddingLeft: 18, color: 'var(--ink-2)'}}>{r.lines.map(t => <li key={t}>{t}</li>)}</ul></div>
          </div>
        </div>
        <div className="stage"><HeroWeave focus={role} /></div>
      </section>

      <section style={{maxWidth: 1520, margin: '0 auto', padding: '10px clamp(16px,4vw,48px)'}}>
        <ol className="loop" aria-label="How it works">
          {[['Sponsor funds a campaign', 'A budget, an expiry, a cap per person and the experts you approve.'], ['A stuck user gets help', 'Join by invitation, pick an expert, see the limit. No personal payment.'], ['The expert is paid for delivery', 'Metered by the server, settled over Fiber. Held when it is a review.'], ['The sponsor sees the outcome', 'Spend, reserved and unused, next to blockers confirmed resolved.']].map(([h, t], i) => <li key={h} style={{['--i' as string]: i}}><span className="n">{i + 1}</span><b>{h}</b><span>{t}</span></li>)}
        </ol>
      </section>

      {preview && preview.offers.length > 0 && <section id="preview" style={{maxWidth: 1520, margin: '0 auto', padding: '26px clamp(16px,4vw,48px) 80px'}}>
        <div className="eyebrow">A sample campaign</div><h2 style={{margin: '4px 0 14px'}}>{preview.name}</h2>
        <div className="grid">{preview.offers.map(o => (
          <button key={o.kind + o.title} className="card" style={{textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit', padding: 0}} onClick={() => start(false)}>
            <Art seed={o.title} kind={o.kind} /><span className="badge tag violet">{kindInfo[o.kind].label}</span>
            <span className="body"><h3>{o.title}</h3><p>{o.brief}</p><span className="foot"><span className="price">{money(o.amount)}{o.kind === 'session' && <small> / {o.unitSeconds}s</small>}</span><span className="link small">Get help ›</span></span></span>
          </button>))}</div>
      </section>}
      <p className="tiny faint" style={{textAlign: 'center', padding: '0 16px 40px'}}>Pudge testnet · test funds only · pricing shown is proposed, outcomes are not guaranteed</p>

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
