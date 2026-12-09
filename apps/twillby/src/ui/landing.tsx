import React, {useEffect, useState} from 'react';
import {api} from '../api.js';
import {Art, Icon, Logo, Mark} from './art.js';
import {Button, Sheet, kindInfo, money, type Member} from './core.js';
import {invitePreview, type InvitePreview} from './activation.js';

type Preview = {name: string; offers: {title: string; brief: string; kind: keyof typeof kindInfo; amount: string; unitSeconds: number}[]};


export function Landing({path, onAuth}: {path: string; onAuth: (m: Member) => void}) {
  const invited = path.includes('/join/');
  const expert = invited && location.search.includes('as=expert');
  const desk = !invited && path.startsWith('/app/provider');
  const founderDesk = !invited && path.startsWith('/app/organizer');
  const [open, setOpen] = useState(false);
  const [signIn, setSignIn] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [offer, setOffer] = useState<InvitePreview | null>();
  const token = invited ? path.split('/join/')[1]?.split('/')[0] ?? '' : '';
  useEffect(() => { if (token) void invitePreview(token).then(setOffer); }, [token]);
  useEffect(() => { void api<Preview>('/preview').then(setPreview).catch(() => {}); }, []);
  const start = (mode: boolean) => { setSignIn(mode); setOpen(true); };
  return (
    <div className="landing">
      <div className="wash" />
      <div className="bar-top"><Logo /><Button tone="soft" small onClick={() => start(true)}>Sign in</Button></div>
      <section className="hero">
        <div>
          {invited && !expert && <p className="tag sun" style={{marginBottom: 14}}><Icon name="gift" size={14} fill={false} />{offer ? offer.sponsor_name + ' invited you' : 'A sponsor has invited you to get help'}</p>}
          {desk ? <><h1>Get paid to help customers get unstuck.</h1><p className="lede">Create an expert account, publish a service, and a sponsor approves it. You are paid directly for delivered work, and you see who paid and what was verified.</p></> : founderDesk ? <><h1>Fund help for the customers who get stuck.</h1><p className="lede">Create an account, fund a campaign, and connect your product with one server call. You pay only for delivered help, and your product verifies it worked.</p></> : expert ? <><h1>You are invited to help customers get unstuck.</h1><p className="lede">Create an account to accept. You publish a service, the sponsor approves it, and you are paid directly for delivered work.</p></> : offer ? <>
            <h1>{offer.sponsor_name} will pay an expert to get you unstuck.</h1>
            <p className="lede">{money(offer.spending_limit)} is set aside for you{offer.milestone_definition ? <>. The goal: <b>{offer.milestone_definition}</b></> : ''}. You never pay, and there is nothing to fund.</p>
            <p className="small muted">Available until {new Date(offer.expires_at).toLocaleString(undefined, {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'})}. Once you join, the allowance lasts until {new Date(offer.allowance_expires_at).toLocaleDateString(undefined, {month: 'short', day: 'numeric'})}.</p></>
          : invited && offer === null ? <>
            <h1>This invitation is not available.</h1>
            <p className="lede">It may have expired, been used already, or be meant for another account. If you already have an account, sign in. Otherwise ask the sender for a new link.</p></>
          : <>
          <h1>Don't lose customers because <em>they're stuck.</em></h1>
          <p className="lede">When a customer hits a blocker in your product, you fund an expert to fix it. They pay nothing, and your product verifies it worked.</p></>}
          <div className="row wrap">
            <Button tone="primary" onClick={() => start(false)}>{expert ? 'Accept invitation' : invited ? 'Accept sponsored access' : desk ? 'Create an expert account' : founderDesk ? 'Create an account to start' : 'Start a campaign'}</Button>
            {invited ? <Button tone="line" onClick={() => start(true)}>I have an account</Button> : <a className="btn line" href="https://twillby-relay.getmatterkeep.com/" rel="noreferrer">Try the Relay demo</a>}
          </div>
          {!invited && <p className="small muted" style={{marginTop: 14}}>Runs on Pudge testnet with test funds. Customers never need a wallet.</p>}
                  </div>
        {expert ? <Steps label="What happens next" items={[['Create your account', 'No wallet is needed to start.'], ['Publish a service', 'A session, a review or a resource, with your price.'], ['The sponsor approves it', 'Their customers can then pick you, and you are paid directly for delivered work.']]} />
          : invited ? <Steps label="What happens next" items={[['Create your account', 'It takes a minute. You do not need a wallet.'], ['Describe what is stuck', offer ? `Say what blocks you. ${offer.sponsor_name} pays an approved expert to help.` : 'Say what blocks you. The sponsor pays an approved expert to help.'], ['Choose how you get help', 'A live session, a written review or a resource. Your allowance covers it and you never pay.']]} />
          : <Showcase />}
      </section>

      <section style={{maxWidth: 1520, margin: '0 auto', padding: '10px clamp(16px,4vw,48px)'}}>
        <ol className="loop" aria-label="How it works">
          {['A customer gets stuck', 'You fund an expert', 'Expert is paid on delivery', 'Your product verifies it worked'].map((h, i) => <li key={h} style={{['--i' as string]: i}}><span className="n">{i + 1}</span><b>{h}</b></li>)}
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

function Steps({label, items}: {label: string; items: [string, string][]}) {
  return <ol className="story steps" aria-label={label}>
    <li className="eyebrow" style={{listStyle: 'none'}}>{label}</li>
    {items.map(([h, t], i) => <li key={h} className="st"><span className="who">Step {i + 1}</span><b>{h}</b><p>{t}</p></li>)}
  </ol>;
}

/** The whole loop as one readable example: the stuck customer, who pays, and the proof. Labelled as an example. */
function Showcase() {
  return <figure className="story" aria-label="Example: a stuck customer, sponsored help, and verified result">
    <figcaption className="eyebrow">Example, from the Relay demo</figcaption>
    <div className="st st-1"><span className="who">Customer is stuck</span><q>Stock sync overwrites newer inventory with older webhook deliveries.</q></div>
    <div className="st st-2"><span className="who">Relay pays an expert</span><p>The customer asks for help in Relay and an expert reviews their policy. They pay nothing and need no wallet.</p></div>
    <div className="st st-3"><span className="tick"><Icon name="check" size={20} /></span><div><span className="who">Verified by Relay</span><p>Relay re-ran the real deliveries and the inventory is correct. Expert paid, time and cost recorded.</p></div></div>
  </figure>;
}
