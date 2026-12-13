import React, {useEffect, useState} from 'react';
import {api} from '../api.js';
import {Art, Icon, Logo, Mark} from './art.js';
import {useAssets} from './assets.js';
import {Button, Sheet, kindInfo, money, type Member} from './core.js';
import {CHAPTERS} from './tour.js';
import {invitePreview, type InvitePreview} from './activation.js';
import {HeroScene, Layers, Limits, OutcomeSample, Reveal, RoleArt, StepArt} from './landing-visuals.js';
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
      <header className={'bar-top' + (site ? ' lp-nav' : '') + (scrolled ? ' scrolled' : '')}><a href={site ? '#top' : '/app'} className="lp-logo" aria-label="Twillby"><Logo /></a>{site && <nav className="mk-nav" aria-label="Sections"><a href="#journey">What you can fund</a><a href="#how">How it works</a><a href="#roles">Who it is for</a><a href="#proof">Results</a><a href="/?evidence">Evidence</a><a href="#faq">FAQ</a></nav>}<span className="lp-nav-act">{site && <Button tone="primary" small className="lp-nav-cta" onClick={() => start(false)}>Fund customer help</Button>}<Button tone="soft" small onClick={() => start(true)}>Sign in</Button></span></header>
      <main>
      {site ? <SiteHero founder={founderDesk} start={start} /> : <section className="hero">
        <div>
          {invited && !expert && <p className="tag sun" style={{marginBottom: 14}}><Icon name="gift" size={14} fill={false} />{offer ? offer.sponsor_name + ' invited you' : 'A sponsor has invited you to get help'}</p>}
          {desk ? <><h1>Get paid to help customers succeed.</h1><p className="lede">Create an expert account, publish a service, and a sponsor approves it. You are paid directly for delivered work, and you see who paid and what was verified.</p></> : pass ? <><h1>Join and keep your progress.</h1><p className="lede">Create a free account. Your pass stays with it, so you can come back any time to see how far you are and use what you unlock. You never need a wallet.</p></> : founderDesk ? <><h1>Fund what your customers need to succeed.</h1><p className="lede">Create an account, fund a campaign, and connect your product with one server call. Your budget caps every payment, and your product confirms whether the customer reached the goal.</p></> : expert ? <><h1>You are invited to help customers succeed.</h1><p className="lede">Create an account to accept. You publish a service, the sponsor approves it, and you are paid directly for delivered work.</p></> : offer ? <>
            <h1>{offer.sponsor_name} will pay an expert to get you unstuck.</h1>
            <p className="lede">{fmt(offer.settlementAssetId)(offer.spending_limit)} is set aside for you{offer.milestone_definition ? <>. The goal: <b>{offer.milestone_definition}</b></> : ''}. You never pay, and there is nothing to fund.</p>
            <p className="small muted">Available until {new Date(offer.expires_at).toLocaleString(undefined, {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'})}. Once you join, the allowance lasts until {new Date(offer.allowance_expires_at).toLocaleDateString(undefined, {month: 'short', day: 'numeric'})}.</p></>
          : invited && offer === null ? <>
            <h1>This invitation is not available.</h1>
            <p className="lede">It may have expired, been used already, or be meant for another account. If you already have an account, sign in. Otherwise ask the sender for a new link.</p></>
          : <>
          <h1>Fund what your customers need to <em>succeed.</em></h1>
          <p className="lede">Pay for the help, guides and benefits that welcome customers, get them to their first result and bring them back. They pay nothing, and your own product reports the result.</p></>}
          <div className="row wrap">
            <Button tone="primary" onClick={() => start(false)}>{expert ? 'Accept invitation' : pass ? 'Create my account' : invited ? 'Accept and describe my problem' : desk ? 'Create an expert account' : founderDesk ? 'Create an account to start' : 'Fund customer help'}</Button>
            {invited || pass ? <Button tone="line" onClick={() => start(true)}>I have an account</Button> : <a className="btn line" href="https://twillby-relay.getmatterkeep.com/" rel="noreferrer">Try the Relay demo</a>}
          </div>
          {!invited && !pass && <p className="small muted" style={{marginTop: 14}}>Runs on Pudge testnet with test funds. Customers never need a wallet.</p>}
                  </div>
        {expert ? <Steps label="What happens next" items={[['Create your account', 'No wallet is needed to start.'], ['Publish a service', 'A session, a review or a resource, with your price.'], ['The sponsor approves it', 'Their customers can then pick you, and you are paid directly for delivered work.']]} />
          : invited ? <Steps label="What happens next" items={[['Create your account', 'It takes a minute. You do not need a wallet.'], ['Describe what is stuck', offer ? `Say what blocks you. ${offer.sponsor_name} pays an approved expert to help.` : 'Say what blocks you. The sponsor pays an approved expert to help.'], ['Choose how you get help', 'A live session, a written review or a resource. Your allowance covers it and you never pay.']]} />
          : pass ? <Steps label="What happens next" items={[['Create your account', 'It takes a minute and needs no wallet.'], ['Your pass is saved', 'The business confirms each visit or purchase against it.'], ['Unlock and use your benefit', 'When you reach the goal, the business pays for help you choose.']]} />
          : <Showcase />}
      </section>}

      {site ? <Marketing start={start} /> : invited || pass ? null : <section style={{maxWidth: 1520, margin: '0 auto', padding: '10px clamp(16px,4vw,48px)'}}><ol className="loop" aria-label="How it works">{['A customer gets stuck', 'You fund an expert', 'Expert is paid on delivery', 'Your product verifies it worked'].map((h, i) => <li key={h} style={{['--i' as string]: i}}><span className="n">{i + 1}</span><b>{h}</b></li>)}</ol></section>}

      {!site && !pass && preview && preview.offers.length > 0 && <section id="preview" style={{maxWidth: 1520, margin: '0 auto', padding: '26px clamp(16px,4vw,48px) 80px'}}>
        <div className="eyebrow">A sample campaign</div><h2 style={{margin: '4px 0 14px'}}>{preview.name}</h2>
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

function SiteHero({founder, start}: {founder: boolean; start: (signIn: boolean) => void}) {
  return <section className="hero lp-hero" aria-labelledby="lp-h1">
    <P k="weave" c="hero" />
    <div className="lp-copy">
      <h1 id="lp-h1"><>Fund what your customers need to <em>succeed.</em></></h1>
      <p className="lede" style={{['--d' as string]: 1}}>When a customer gets stuck in your product, you fund help from an independent expert through Twillby. The expert is paid for delivered work, your product confirms whether the customer reached their goal, and you see what it cost.</p>
      <div className="row wrap lp-cta" style={{['--d' as string]: 2}}>
        <Button tone="primary" onClick={() => start(false)}>{founder ? 'Create an account to start' : 'Fund customer help'}</Button>
        <a className="btn line" href={CHAPTERS[0].path}>Follow one rescue, start to finish</a>
      </div>
      <p className="small muted lp-tourline" style={{['--d' as string]: 2, margin: '2px 0 0'}}>No sign-up needed. Four screens on sample data: <a className="link" href={CHAPTERS[0].path}>the customer</a>, <a className="link" href={CHAPTERS[1].path}>the expert</a>, <a className="link" href={CHAPTERS[2].path}>the business</a> and <a className="link" href={CHAPTERS[3].path}>the customer coming back</a>. Or <a className="link" href="https://twillby-relay.getmatterkeep.com/" rel="noreferrer">try it live in a demo product</a>.</p>
      <ul className="lp-trust" style={{['--d' as string]: 3}}>
        {['Customers pay nothing', 'Experts paid for delivered work', 'Your product confirms the result', 'You cap what you spend'].map(t => <li key={t}><Icon name="check" size={16} fill={false} />{t}</li>)}
      </ul>
    </div>
    <HeroScene />
  </section>;
}

const FAQ: [string, string][] = [
  ['Is this only for software products?', 'It started with software teams helping customers through technical blockers, and that is where the verified-result loop is most mature. Benefits work for any activity your own systems can confirm, such as repeat purchases, renewals or referrals. The services themselves today are live sessions, written reviews and guides.'],
  ['What can I reward customers for?', 'A purchase, a visit, a renewal, a referral or anything else you can check. You decide how many times it counts and the most each customer can use. Either you confirm each one yourself by scanning the customer’s pass, or your product reports it automatically. Each receipt counts once, and nothing is paid until the customer approves a service.'],
  ['Does my customer need a wallet?', 'No. A customer who opens your help link needs no account at all. A customer who keeps a benefit pass signs up for a free Twillby account. Neither needs a wallet, and your allowance covers the help.'],
  ['How much can I lose?', 'Only what you set. Every payment is checked against your total limit, the per-customer limit and, if you set one, a per-expert limit.'],
  ['When is an expert paid?', 'A guide is paid when it is delivered. A live session is paid by the half-minute while both people are connected, up to the limit. A written review holds the payment until the agreed decision. Some reviews pay when the customer or sponsor accepts. For a product-verified review, your product reports the agreed result and Twillby releases the payment. A cancelled review pays nothing.'],
  ['What does Fiber do here?', 'It lets small amounts move straight from the business to the expert’s own account with no middleman holding the money, in tiny steps for live sessions, and with payment held until delivery for reviews. Card payments carry a fixed fee plus a percentage, which makes payments this small impractical.'],
  ['How do I know it worked?', 'Your product reports it. That result is kept apart from what the customer or you say.'],
  ['What does it take to connect?', 'One key and one server call. The guide has copy-paste examples.'],
  ['Is this real money?', 'Not yet. Twillby runs on the Pudge test network with test funds.'],
  ['Which currency are campaigns paid in?', 'Each funded programme uses a single currency, chosen when it is funded, and every amount you see is in that currency. Twillby currently supports CKB and SUSD test funds, and a programme never mixes the two.'],
];

const P = ({k, c = ''}: {k: string; c?: string}) => <i className={`pt pt-${k} ${c}`} aria-hidden="true" />;

/** The product site: one idea per section, shown before it is told. A single thread runs down the margin and ties the sections together. */
function Marketing({start}: {start: (signIn: boolean) => void}) {
  return <div className="lp">
    <section id="journey" className="lp-sec lp-how" aria-labelledby="lp-journey">
      <Reveal className="lp-head"><h2 id="lp-journey">Start with the customer who is stuck. Keep them with the same budget.</h2></Reveal>
      <ol className="lp-steps lp-steps-3">
        {([['Activate', 'A customer stalls before their first result. You fund an expert to help, and your own product reports whether they got there. This is where Twillby starts.', 'plus'], ['Keep', 'The relationship continues. Customers who come back, renew or buy again unlock more help you fund, confirmed by your product or by a scan at your counter.', 'rings'], ['Welcome', 'Invite a new customer with a funded first step. A private link covers the services you choose, up to a limit you set.', 'dots']] as const).map(([h, t], i) => (
          <Reveal as="li" key={h} d={i} className="lp-step"><span className="lp-art"><StepArt n={(i + 1) as 1} /></span><span className="lp-sn">0{i + 1}</span><h3>{h}</h3><p>{t}</p></Reveal>
        ))}
      </ol>
    </section>

    <section id="tour" className="lp-sec" aria-labelledby="lp-tour">
      <Reveal className="lp-head"><h2 id="lp-tour">Walk the whole loop, screen by screen.</h2><p className="lede">The same screens the product runs, with made-up data so nothing real is at risk. Each step says what is sample and how to do it for real.</p></Reveal>
      <ol className="lp-steps lp-tour">
        {CHAPTERS.map(ch => <li className="lp-step" key={ch.key}><span className="lp-sn">0{ch.n}</span><h3>{ch.short}</h3><p>{ch.title}.</p>
          <p className="small muted">{ch.live.note}</p>
          <div className="row wrap"><a className="btn primary small" href={ch.path}>See it with sample data</a><a className="btn line small" href={ch.live.href.startsWith('/?exit-tour') ? new URLSearchParams(ch.live.href.split('?')[1]).get('next')! : ch.live.href} {...(ch.live.href.startsWith('http') ? {rel: 'noreferrer'} : {})}>{ch.live.label}</a></div></li>)}
      </ol>
      <p className="lp-evline"><b>Which of this is real?</b> <a className="link" href="/?evidence">See the dated records</a>: public test-network payments, isolated qualifications, one operator-assisted routed-fee experiment, and what no independent person has validated yet.</p>
    </section>

    <section id="how" className="lp-sec lp-how" aria-labelledby="lp-how">
      <Reveal className="lp-head"><h2 id="lp-how">How a funded service reaches a customer.</h2></Reveal>
      <ol className="lp-steps">
        {([['Fund', 'Set what you will spend in total and per customer.', 'dots'], ['Offer', 'Show help inside your product, or send a link.', 'hatch'], ['Help', 'A live session, a written review or a guide. Reviews are held until the customer accepts.', 'plus'], ['Verify', 'Your server confirms the customer reached their goal.', 'rings']] as const).map(([h, t, pat], i) => (
          <Reveal as="li" key={h} d={i} className="lp-step"><span className="lp-art"><StepArt n={(i + 1) as 1} /></span><span className="lp-sn">0{i + 1}</span><h3>{h}</h3><p>{t}</p></Reveal>
        ))}
      </ol>
    </section>

    <section id="proof" className="lp-sec lp-proof" aria-labelledby="lp-proof">
      <div className="lp-frame">
        <P k="hatch" c="a" />
        <Reveal className="lp-proof-l"><h2 id="lp-proof">A finished session isn&apos;t an activated customer.</h2><Layers /></Reveal>
        <Reveal d={1} className="lp-proof-r"><OutcomeSample /></Reveal>
      </div>
    </section>

    <section className="lp-dark" aria-labelledby="lp-lim">
      <P k="rings" c="a" />
      <div className="lp-dark-in">
        <Reveal className="lp-head"><h2 id="lp-lim">Every payment stays inside your limits.</h2></Reveal>
        <Limits />
        <Reveal as="ul" className="lp-facts" d={1}>
          <li><Icon name="lock" size={18} fill={false} />On the shared trial, Twillby holds the test funds. With your own funding, the money stays in your account.</li>
          <li><Icon name="people" size={18} fill={false} />Customers never need a wallet.</li>
          <li><Icon name="bolt" size={18} fill={false} />Testnet today, so you can try it risk free.</li>
        </Reveal>
      </div>
    </section>

    <section id="roles" className="lp-sec" aria-labelledby="lp-roles">
      <Reveal className="lp-head"><h2 id="lp-roles">Three sides. One loop.</h2></Reveal>
      <div className="lp-roles">
        <Reveal as="article" className="lp-role t1"><span className="lp-art"><RoleArt role="team" /></span><h3>Businesses</h3><p>Rescue stuck customers, then keep them with benefits you fund. You see what it cost and what it achieved.</p><Button tone="primary" onClick={() => start(false)}>Fund customer help</Button></Reveal>
        <Reveal as="article" d={1} className="lp-role t2"><span className="lp-art"><RoleArt role="customer" /></span><h3>Customers</h3><p>Get unstuck with help the business pays for. You pay nothing and need no wallet.</p><a className="btn line" href="https://twillby-relay.getmatterkeep.com/" rel="noreferrer">Try it as a customer</a></Reveal>
        <Reveal as="article" d={2} className="lp-role t3"><span className="lp-art"><RoleArt role="expert" /></span><h3>Experts and providers</h3><p>Get paid for the work you deliver by the businesses whose customers you help.</p><a className="btn line" href="/app/provider">Become an expert</a></Reveal>
      </div>
    </section>

    <section id="fiber" className="lp-sec" aria-labelledby="lp-fiber">
      <Reveal className="lp-head"><h2 id="lp-fiber">Why payments run on Fiber.</h2><p className="lede">Helping one customer is often a small job. Fiber, a payment network on CKB, lets that small payment go to the expert&apos;s own account: a little at a time during a live session, or held until the agreed result for a review. Your customer never touches it.</p></Reveal>
    </section>

    <section id="faq" className="lp-sec lp-faq" aria-labelledby="lp-faq">
      <Reveal className="lp-head"><h2 id="lp-faq">Before you start.</h2></Reveal>
      <Reveal className="lp-faq-l" d={1}>{FAQ.map(([q, a]) => <details key={q}><summary>{q}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></summary><p>{a}</p></details>)}</Reveal>
    </section>

    <Reveal as="section" className="lp-end" aria-label="Get started">
      <Mark size={44} />
      <h2>Fund your customers' next success.</h2>
      <div className="row wrap" style={{justifyContent: 'center'}}><Button tone="primary" onClick={() => start(false)}>Fund customer help</Button><a className="btn line" href="/sponsor-integration.md">Read the integration guide</a></div>
    </Reveal>
  </div>;
}

function Footer({start}: {start: (signIn: boolean) => void}) {
  return <footer className="lp-foot">
    <Logo size={24} />
    <nav aria-label="Footer"><a href="/sponsor-integration.md">Integration guide</a><a href="/?evidence">Evidence</a><a href="https://twillby-relay.getmatterkeep.com/" rel="noreferrer">Relay demo</a><a href="/app/provider">For experts</a><button type="button" onClick={() => start(true)}>Sign in</button></nav>
    <p>Pudge testnet · test funds only</p>
  </footer>;
}
