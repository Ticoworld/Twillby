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
  const site = !invited && !desk;
  const start = (mode: boolean) => { setSignIn(mode); setOpen(true); };
  return (
    <div className="landing">
      <div className="wash" />
      <div className="bar-top"><Logo />{site && <nav className="mk-nav" aria-label="Sections"><a href="#how">How it works</a><a href="#roles">Who it is for</a><a href="#proof">Verified results</a><a href="#faq">FAQ</a></nav>}<Button tone="soft" small onClick={() => start(true)}>Sign in</Button></div>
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

      {site ? <Marketing start={start} /> : invited ? null : <section style={{maxWidth: 1520, margin: '0 auto', padding: '10px clamp(16px,4vw,48px)'}}><ol className="loop" aria-label="How it works">{['A customer gets stuck', 'You fund an expert', 'Expert is paid on delivery', 'Your product verifies it worked'].map((h, i) => <li key={h} style={{['--i' as string]: i}}><span className="n">{i + 1}</span><b>{h}</b></li>)}</ol></section>}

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

const FAQ: [string, string][] = [
  ['Does my customer need a wallet or any crypto?', 'No. They sign in, describe the problem and pick a sponsored expert. The allowance you set covers it and they never see a payment screen.'],
  ['How much can I lose?', 'Only what you decide to spend. You set a campaign budget, an allowance per customer and optional caps per expert. Each payment is checked against all three before it happens.'],
  ['When is an expert paid?', 'When they deliver. Sessions are paid in small blocks as they run, reviews and resources on delivery. Experts are paid straight to their own account. Twillby never holds their money.'],
  ['How do I know the help actually worked?', 'Three separate answers are kept. What the customer says, what you confirm, and what your own product verifies. The last one is reported by your server, so it cannot be argued with.'],
  ['What does it take to connect my product?', 'Create a key in Twillby, start sponsored help from your server when a customer gets stuck, and report the result when your product sees the goal reached. The guide has copy-paste examples.'],
  ['Is this real money?', 'Not yet. Twillby runs on the Pudge test network with test funds, so you can try the whole loop with no risk.'],
];

/** The rest of the product site: what it is, how it works, who it serves, why the result can be trusted. */
function Marketing({start}: {start: (signIn: boolean) => void}) {
  return <div className="mk">
    <section className="mk-sec mk-problem" aria-labelledby="mk-p">
      <span className="eyebrow">The problem</span>
      <h2 id="mk-p">Customers rarely tell you they are stuck. They just leave.</h2>
      <p>The first setup, the first integration, the first real request: that is where new customers stall. Support queues are slow, docs do not cover their case, and a stuck customer never reaches the moment your product pays off for them.</p>
    </section>

    <section id="how" className="mk-sec" aria-labelledby="mk-h">
      <span className="eyebrow">How it works</span>
      <h2 id="mk-h">Pay for help that gets customers over the line.</h2>
      <ol className="mk-steps">
        {[['store', 'Fund a campaign', 'Set a budget and an allowance per customer. Choose which experts they can use.'], ['link', 'Invite your customers', 'Send a link, or start help from inside your product the moment someone gets stuck.'], ['live', 'An expert helps', 'A live session, a written review or a guide. The customer pays nothing and needs no wallet.'], ['shield', 'Your product verifies it', 'Your server reports when the customer reaches the goal. You see time and cost for every case.']].map(([icon, h, t], i) => <li key={h}><span className="mk-ico"><Icon name={icon as never} size={24} fill={false} /></span><span className="mk-n">0{i + 1}</span><h3>{h}</h3><p>{t}</p></li>)}
      </ol>
    </section>

    <section id="roles" className="mk-sec" aria-labelledby="mk-r">
      <span className="eyebrow">Who it is for</span>
      <h2 id="mk-r">One loop, three people who each get what they need.</h2>
      <div className="mk-roles">
        <article><h3>Software teams</h3><p>Turn stuck customers into activated ones, and see what each activation cost.</p><ul><li>Budget and allowances you control</li><li>Results verified by your own product</li><li>No customer data leaves your system</li></ul><Button tone="primary" onClick={() => start(false)}>Start a campaign</Button></article>
        <article><h3>Customers</h3><p>Describe what is blocking you and get real help from someone who knows the product.</p><ul><li>Nothing to pay, no wallet</li><li>Live help, a review or a guide</li><li>You say whether it worked</li></ul><a className="btn line" href="https://twillby-relay.getmatterkeep.com/" rel="noreferrer">Try it as a customer</a></article>
        <article><h3>Experts</h3><p>Get paid for the work you deliver, by the sponsors whose customers you help.</p><ul><li>Paid straight to your own account</li><li>See who paid and what was verified</li><li>Set your price and your format</li></ul><a className="btn line" href="/app/provider">Become an expert</a></article>
      </div>
    </section>

    <section id="proof" className="mk-sec mk-proof" aria-labelledby="mk-v">
      <div><span className="eyebrow">Verified results</span>
        <h2 id="mk-v">A finished session is not an activated customer.</h2>
        <p>Twillby keeps three answers apart so you can tell opinion from proof.</p>
        <ol className="mk-layers"><li><b>The customer says</b><span>Whether they feel it is solved.</span></li><li><b>You confirm</b><span>Your own judgement, with a note.</span></li><li className="key"><b>Your product verifies</b><span>Your server reports the goal was reached. This is the one that counts.</span></li></ol></div>
      <figure className="mk-card" aria-label="Example outcomes view"><figcaption className="eyebrow">Example outcomes view</figcaption>
        <div className="mk-big"><b>38</b><span>verified activations</span></div>
        <div className="mk-pair"><div><b>2 hours</b><span>median time to activation</span></div><div><b>Every case</b><span>time and settled cost recorded</span></div></div>
        <p className="tiny faint">Illustration only. Your real figures come from your own campaign.</p></figure>
    </section>

    <section className="mk-sec" aria-labelledby="mk-t">
      <span className="eyebrow">You stay in control</span>
      <h2 id="mk-t">Money moves only inside the limits you set.</h2>
      <ul className="mk-trust">
        <li><b>Three limits on every payment</b><span>Campaign budget, customer allowance and optional per-expert caps.</span></li>
        <li><b>Experts are paid directly</b><span>To their own account, on delivery. Twillby never holds anyone&apos;s money.</span></li>
        <li><b>Customers never need a wallet</b><span>Your sponsorship is the only thing they use.</span></li>
        <li><b>Testnet today</b><span>Everything runs with test funds on Pudge, so you can try it risk free.</span></li>
      </ul>
    </section>

    <section id="faq" className="mk-sec mk-faq" aria-labelledby="mk-f">
      <span className="eyebrow">Questions</span><h2 id="mk-f">Before you start</h2>
      <div>{FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
    </section>

    <section className="mk-cta" aria-label="Get started">
      <h2>Help your next stuck customer get unstuck.</h2>
      <div className="row wrap" style={{justifyContent: 'center'}}><Button tone="primary" onClick={() => start(false)}>Start a campaign</Button><a className="btn line" href="/sponsor-integration.md">Read the integration guide</a></div>
    </section>
  </div>;
}
