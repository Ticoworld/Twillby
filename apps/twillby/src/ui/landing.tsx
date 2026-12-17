import React, {useEffect, useState} from 'react';
import {api} from '../api.js';
import {Art, Icon, Logo, Mark} from './art.js';
import {useAssets} from './assets.js';
import {Button, Sheet, kindInfo, money, type Member} from './core.js';
import {CHAPTERS, RELAY} from './tour.js';
import {invitePreview, type InvitePreview} from './activation.js';
import {Layers, Reveal} from './landing-visuals.js';
import {ForgotPassword} from './reset.js';
import roadPhoto from './img/road.webp';
import businessPhoto from './img/business.webp';
import customerPhoto from './img/customer.webp';
import expertPhoto from './img/expert.webp';
import deskPhoto from './img/expert-desk.webp';
import './landing.css';

type Preview = {name: string; offers: {title: string; brief: string; kind: keyof typeof kindInfo; amount: string; unitSeconds: number}[]};


export function Landing({path, onAuth}: {path: string; onAuth: (m: Member) => void}) {
  const invited = path.includes('/join/');
  const expert = invited && location.search.includes('as=expert');
  const pass = path.startsWith('/app/benefit/');
  const desk = !invited && path.startsWith('/app/provider');
  const founderDesk = !invited && path.startsWith('/app/organizer');
  const [open, setOpen] = useState(false);
  const [signIn, setSignIn] = useState(false);
  const [preview, setPreview] = useState<Preview>();
  const [offer, setOffer] = useState<InvitePreview | null>();
  const {fmt} = useAssets();
  const token = invited ? path.split('/join/')[1]?.split('/')[0] ?? '' : '';
  useEffect(() => { if (token) void invitePreview(token).then(setOffer); }, [token]);
  useEffect(() => { void api<Preview>('/preview').then(setPreview).catch(() => {}); }, []);
  const site = !invited && !desk && !pass;
  const start = (mode: boolean) => { if (token && offer) { try { sessionStorage.setItem('twillby:invite-consent', token); } catch { /* private mode */ } } setSignIn(mode); setOpen(true); };
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => { const on = () => setScrolled(window.scrollY > 12); on(); window.addEventListener('scroll', on, {passive: true}); return () => window.removeEventListener('scroll', on); }, []);
  return (
    <div className="landing" id="top">
      <div className="wash" />
      <header className={'bar-top' + (site ? ' lp-nav' : '') + (scrolled ? ' scrolled' : '')}><a href={site ? '#top' : '/app'} className="lp-logo" aria-label="Twillby"><Logo /></a>{site && <nav className="mk-nav" aria-label="Sections"><a href="#how">How it works</a><a href="#proof">What you get</a><a href="#roles">Who it is for</a><a href="/?evidence">Evidence</a><a href="#faq">FAQ</a></nav>}<span className="lp-nav-act">{site && <Button tone="primary" small className="lp-nav-cta" onClick={() => start(false)}>Fund customer help</Button>}<Button tone="soft" small onClick={() => start(true)}>Sign in</Button></span></header>
      <main>
      {site ? <SiteHero founder={founderDesk} start={start} /> : <section className="hero">
        <div>
          {invited && !expert && <p className="tag sun" style={{marginBottom: 14}}><Icon name="gift" size={14} fill={false} />{offer ? offer.sponsor_name + ' invited you' : 'A sponsor has invited you to get help'}</p>}
          {desk ? <><h1>Get paid to help customers succeed.</h1><p className="lede">Create an expert account, publish a service, and a sponsor approves it. You are paid directly for delivered work, and you see who paid and what was verified.</p></> : pass ? <><h1>Join and keep your progress.</h1><p className="lede">Create a free account. Your pass stays with it, so you can come back any time to see how far you are and use what you unlock. A sponsored benefit needs no wallet.</p></> : founderDesk ? <><h1>Fund what your customers need to succeed.</h1><p className="lede">Create an account, fund a campaign, and connect your product with one server call. Your budget caps every payment, and your product confirms whether the customer reached the goal.</p></> : expert ? <><h1>You are invited to help customers succeed.</h1><p className="lede">Create an account to accept. You publish a service, the sponsor approves it, and you are paid directly for delivered work.</p></> : offer ? <>
            <h1>{offer.sponsor_name} will pay an expert to get you unstuck.</h1>
            <p className="lede">{fmt(offer.settlementAssetId)(offer.spending_limit)} is set aside for you{offer.milestone_definition ? <>. The goal: <b>{offer.milestone_definition}</b></> : ''}. For this help you pay nothing, and there is nothing to fund.</p>
            <p className="small muted">Available until {new Date(offer.expires_at).toLocaleString(undefined, {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'})}. Once you join, it lasts until {new Date(offer.allowance_expires_at).toLocaleDateString(undefined, {month: 'short', day: 'numeric'})}.</p></>
          : invited && offer === null ? <>
            <h1>This invitation is not available.</h1>
            <p className="lede">It may have expired, been used already, or be meant for another account. If you already have an account, sign in. Otherwise ask the sender for a new link.</p></>
          : <>
          <h1>Fund what your customers need to <em>succeed.</em></h1>
          <p className="lede">Pay for the help, guides and benefits that welcome customers, get them to their first result and bring them back. What you sponsor costs them nothing, and your own product reports the result.</p></>}
          <div className="row wrap">
            <Button tone="primary" onClick={() => start(false)}>{expert ? 'Accept invitation' : pass ? 'Create my account' : invited ? 'Accept and describe my problem' : desk ? 'Create an expert account' : founderDesk ? 'Create an account to start' : 'Fund customer help'}</Button>
            {invited || pass ? <Button tone="line" onClick={() => start(true)}>I have an account</Button> : <a className="btn line" href={RELAY} rel="noreferrer">Try the Relay demo</a>}
          </div>
          {!invited && !pass && <p className="small muted" style={{marginTop: 14}}>Runs on Pudge testnet with test funds. Sponsored help needs no customer wallet.</p>}
                  </div>
        {expert ? <Steps label="What happens next" items={[['Create your account', 'No wallet is needed to start.'], ['Publish a service', 'A session, a review or a resource, with your price.'], ['The sponsor approves it', 'Their customers can then pick you, and you are paid directly for delivered work.']]} />
          : invited ? <Steps label="What happens next" items={[['Create your account', 'It takes a minute. You do not need a wallet.'], ['Describe what is stuck', offer ? `Say what blocks you. ${offer.sponsor_name} pays an approved expert to help.` : 'Say what blocks you. The sponsor pays an approved expert to help.'], ['Choose how you get help', 'A live session, a written review or a resource. Your sponsor covers it, so you pay nothing.']]} />
          : pass ? <Steps label="What happens next" items={[['Create your account', 'It takes a minute and needs no wallet.'], ['Your pass is saved', 'The business confirms each visit or purchase against it.'], ['Unlock and use your benefit', 'When you reach the goal, the business pays for help you choose.']]} />
          : <Showcase />}
      </section>}

      {site ? <Marketing start={start} /> : invited || pass ? null : <section style={{maxWidth: 1520, margin: '0 auto', padding: '10px clamp(16px,4vw,48px)'}}><ol className="loop" aria-label="How it works">{['You publish a service', 'A sponsor approves it', 'A stuck customer picks you', 'You deliver and get paid'].map((h, i) => <li key={h} style={{['--i' as string]: i}}><span className="n">{i + 1}</span><b>{h}</b></li>)}</ol></section>}

      {desk && <img className="lp-band" src={deskPhoto} alt="" />}

      {!site && !pass && preview && preview.offers.length > 0 && <section id="preview" style={{maxWidth: 1520, margin: '0 auto', padding: '26px clamp(16px,4vw,48px) 80px'}}>
        <h2 style={{margin: '4px 0 14px'}}>{preview.name}</h2>
        <div className="grid">{preview.offers.map(o => (
          <button key={o.kind + o.title} className="card" style={{textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit', padding: 0}} onClick={() => start(false)}>
            <Art seed={o.title} kind={o.kind} /><span className="badge tag violet">{kindInfo[o.kind].label}</span>
            <span className="body"><h3>{o.title}</h3><p>{o.brief}</p><span className="foot"><span className="price">{money(o.amount)}{o.kind === 'session' && <small> / {o.unitSeconds}s</small>}</span><span className="link small">Get help ›</span></span></span>
          </button>))}</div>
      </section>}
      </main>
      {site ? <Footer start={start} /> : <footer className="tiny faint" style={{textAlign: 'center', padding: '0 16px 40px'}}>Pudge testnet · test funds only</footer>}

      <Sheet open={open} onClose={() => setOpen(false)} title={signIn ? 'Welcome back' : invited ? 'Create an account to join' : 'Create your account'}>
        <AuthForm signIn={signIn} onSwitch={() => setSignIn(!signIn)} onAuth={m => { setOpen(false); onAuth(m); }} />
      </Sheet>
    </div>
  );
}

function AuthForm({signIn, onSwitch, onAuth}: {signIn: boolean; onSwitch: () => void; onAuth: (m: Member) => void}) {
  const [forgot, setForgot] = useState(false);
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
  if (forgot) return <ForgotPassword onBack={() => setForgot(false)} />;
  return <form className="form" onSubmit={submit}>
    {!signIn && <label className="field">Your name<input name="name" autoComplete="name" required /></label>}
    <label className="field">Email<input name="email" type="email" autoComplete="email" required /></label>
    <label className="field">Password
      <span style={{position: 'relative', display: 'block'}}><input name="password" type={show ? 'text' : 'password'} autoComplete={signIn ? 'current-password' : 'new-password'} minLength={12} maxLength={200} required style={{paddingRight: 70}} />
        <button type="button" className="link small" style={{position: 'absolute', right: 14, top: 14}} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button></span>
      {!signIn && <small>At least 12 characters.</small>}
    </label>
    {signIn && <button type="button" className="link small" style={{alignSelf: 'flex-start', marginTop: -6}} onClick={() => setForgot(true)}>Forgot password?</button>}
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
    <div className="st st-2"><span className="who">Relay pays an expert</span><p>The customer asks for help in Relay and an expert reviews their policy. Relay sponsors it, so they pay nothing and need no wallet.</p></div>
    <div className="st st-3"><span className="tick"><Icon name="check" size={20} /></span><div><span className="who">Verified by Relay</span><p>Relay re-ran the real deliveries and the inventory is correct. Expert paid, time and cost recorded.</p></div></div>
  </figure>;
}

function SiteHero({founder, start}: {founder: boolean; start: (signIn: boolean) => void}) {
  return <section className="hero lp-hero lp-hero-photo" aria-labelledby="lp-h1">
    <img className="lp-hero-bg" src={deskPhoto} alt="" fetchPriority="high" />
    <div className="lp-copy">
      <h1 id="lp-h1">Don&apos;t lose the customer who got <em>stuck.</em></h1>
      <p className="lede" style={{['--d' as string]: 1}}>Pay an expert to get them unstuck. You set the budget, and your product confirms they made it.</p>
      <div className="row wrap lp-cta" style={{['--d' as string]: 2}}>
        <Button tone="primary" onClick={() => start(false)}>{founder ? 'Create an account to start' : 'Fund customer help'}</Button>
        <a className="btn line" href={RELAY} rel="noreferrer">Try it live</a>
      </div>
      <p className="small muted" style={{['--d' as string]: 3}}>Try it live with a real test payment, no sign-up. Or take the <a className="link" href={CHAPTERS[0].path}>sample tour</a>.</p>
    </div>
    <div className="lp-hero-proof" aria-label="Example from the Relay demo">
      <div className="hp"><span className="hp-ic r">R</span><div><b>Relay sponsors this</b><span>The customer pays 0 CKB</span></div></div>
      <div className="hp ok"><span className="hp-ic"><Icon name="check" size={18} /></span><div><b>Verified by Relay</b><span>Solved in 14 min · expert paid</span></div></div>
    </div>
  </section>;
}

const FAQ: [string, string][] = [
  ['What’s the most I can spend?', 'Only what you set. Every payment is checked against your total limit, the limit per customer and, if you set one, a limit per expert.'],
  ['When is an expert paid?', 'A guide is paid when it is delivered. A live session is paid by the half-minute while both people are connected. A written review holds the payment until the agreed result; a cancelled review pays nothing.'],
  ['Does my customer need a wallet?', 'Not for help you sponsor. A customer who opens your help link needs no account or wallet, and your budget covers the cost.'],
  ['What does it take to connect?', 'One key and one server call. The integration guide has copy-paste examples.'],
  ['Is this only for stuck customers?', 'No. The same budget can welcome new customers, and reward visits, renewals or purchases that your own systems confirm.'],
  ['Is this real money?', 'Not yet. Twillby runs on the Pudge test network with test funds.'],
];

const P = ({k, c = ''}: {k: string; c?: string}) => <i className={`pt pt-${k} ${c}`} aria-hidden="true" />;

/** The product site: the problem, how it is solved, what you get back, and who it is for. */
function Marketing({start}: {start: (signIn: boolean) => void}) {
  return <div className="lp">
    <section id="how" className="lp-sec lp-how" aria-labelledby="lp-how">
      <Reveal className="lp-head"><h2 id="lp-how">From stuck to sorted.</h2></Reveal>
      <ol className="lp-steps lp-steps-3 lp-flow">
        <Reveal as="li" d={0} className="lp-step"><div className="lp-art lp-ui" aria-hidden="true">
          <span className="ui-bar"><i /><i /><i /><em>relay.app/inventory</em></span>
          <p className="ui-msg">Stock sync broke after the warehouse cutover.</p>
          <span className="ui-btn">Get help</span>
          <span className="ui-cap">Paid by Relay · you pay 0 CKB</span>
        </div><span className="lp-sn">01</span><h3>They hit a wall</h3><p>Help appears inside your product, or in a link you send.</p></Reveal>
        <Reveal as="li" d={1} className="lp-step"><div className="lp-art lp-ui" aria-hidden="true">
          <span className="ui-who"><span className="ui-av">MO</span><span><b>Maya Okafor</b><small>Integration expert</small></span><span className="ui-chip">Review sent</span></span>
          <p className="ui-reply">Ignore stale webhooks and add an idempotency key. Then replay the last hour.</p>
        </div><span className="lp-sn">02</span><h3>An expert steps in</h3><p>A live session, a written review or a guide, from people you approve.</p></Reveal>
        <Reveal as="li" d={2} className="lp-step"><div className="lp-art lp-ui" aria-hidden="true">
          <span className="ui-goal"><Icon name="check" size={16} />Goal reached</span>
          <dl className="ui-rows"><div><dt>Expert paid</dt><dd>0.0021 CKB</dd></div><div><dt>Customer paid</dt><dd>0 CKB</dd></div><div><dt>Confirmed by</dt><dd>Your product</dd></div></dl>
        </div><span className="lp-sn">03</span><h3>You see who got there</h3><p>The expert is paid for delivered work. Your product confirms the goal.</p></Reveal>
      </ol>
      <p className="lp-evline">Payments go straight to the expert over <b>Fiber</b>, CKB&apos;s payment network: small enough to pay by the half-minute, or held until the work is accepted.</p>
    </section>

    <section id="proof" className="lp-sec lp-proof" aria-labelledby="lp-proof">
      <div className="lp-frame">
        <P k="hatch" c="a" />
        <Reveal className="lp-proof-l"><h2 id="lp-proof">A finished session isn&apos;t a fixed customer.</h2><Layers /></Reveal>
        <Reveal d={1} className="lp-proof-r">
          <figure className="oc" aria-label="Sample case record">
            <figcaption><span>One customer helped</span><em>Sample</em></figcaption><span className="oc-stamp" aria-hidden="true">Verified</span>
            <div className="oc-big"><b>0.03</b><span>CKB spent</span></div>
            <dl className="oc-case">
              <div><dt>Problem</dt><dd>Stock sync overwrites newer inventory</dd></div>
              <div><dt>Paid to</dt><dd>Maya Okafor, live session</dd></div>
              <div><dt>Result</dt><dd>Confirmed by the product</dd></div>
            </dl>
          </figure>
          <p className="small muted"><a className="link" href="/?evidence">See the real test-network records</a></p>
        </Reveal>
      </div>
    </section>

    <section id="roles" className="lp-sec" aria-labelledby="lp-roles">
      <Reveal className="lp-head"><h2 id="lp-roles">Who it helps.</h2></Reveal>
      <div className="lp-roles">
        <Reveal as="article" className="lp-role t1"><img className="lp-photo" src={businessPhoto} alt="" loading="lazy" /><h3>Businesses</h3><p>Keep customers you would have lost, at a cost you cap.</p><Button tone="primary" onClick={() => start(false)}>Fund customer help</Button></Reveal>
        <Reveal as="article" d={1} className="lp-role t2"><img className="lp-photo" src={customerPhoto} alt="" loading="lazy" /><h3>Customers</h3><p>Real help with your problem, paid for by the business.</p><a className="btn line" href={RELAY} rel="noreferrer">Try it as a customer</a></Reveal>
        <Reveal as="article" d={2} className="lp-role t3"><img className="lp-photo" src={expertPhoto} alt="" loading="lazy" /><h3>Experts</h3><p>Get paid for work you deliver, straight to your own account.</p><a className="btn line" href="/app/provider">Become an expert</a></Reveal>
      </div>
    </section>

    <section id="faq" className="lp-sec lp-faq" aria-labelledby="lp-faq">
      <Reveal className="lp-head"><h2 id="lp-faq">Common questions.</h2></Reveal>
      <Reveal className="lp-faq-l" d={1}>{FAQ.map(([q, a]) => <details key={q}><summary>{q}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></summary><p>{a}</p></details>)}</Reveal>
    </section>

    <Reveal as="section" className="lp-end" aria-label="Get started">
      <img className="lp-end-photo" src={roadPhoto} alt="" loading="lazy" />
      <Mark size={44} />
      <h2>Get your next customer unstuck.</h2>
      <div className="row wrap" style={{justifyContent: 'center'}}><Button tone="primary" onClick={() => start(false)}>Fund customer help</Button><a className="btn line" href="/sponsor-integration.md">Read the integration guide</a></div>
    </Reveal>
  </div>;
}

function Footer({start}: {start: (signIn: boolean) => void}) {
  return <footer className="lp-foot">
    <Logo size={24} />
    <nav aria-label="Footer"><a href="/sponsor-integration.md">Integration guide</a><a href="/?evidence">Evidence</a><a href={RELAY} rel="noreferrer">Relay demo</a><a href="/app/provider">For experts</a><button type="button" onClick={() => start(true)}>Sign in</button></nav>
    <p>Pudge testnet · test funds only</p>
  </footer>;
}
