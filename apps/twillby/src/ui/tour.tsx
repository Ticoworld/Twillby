import {useEffect, useState} from 'react';

/** The public sample tour is the real screens on made-up data. These four chapters walk one loop through them, so a visitor sees how rescue, delivery, return and outcomes belong together. */
export type Chapter = {key: string; n: number; short: string; title: string; path: string; sees: string; why: string; live: {label: string; href: string; note: string}};

export const RELAY = import.meta.env.VITE_TWILLBY_RELAY_DEMO_URL || 'https://twillby-relay.getmatterkeep.com/';
/** Leave the sample for a real route: clears sample mode first, then lands on `path`. */
export const leave = (path: string) => '/?exit-tour=1&next=' + encodeURIComponent(path);
const clearTour = () => { try { sessionStorage.removeItem('twillby:tour'); } catch { /* private mode */ } };

export const CHAPTERS: Chapter[] = [
  {key: 'rescue', n: 1, short: 'Customer rescue', title: 'A stuck customer gets help someone else pays for', path: '/app/sponsored?tour=sponsored',
    sees: 'This is what a customer sees after the business’s product sends them here: their problem, the services the business approved, and a clear “You pay 0”.',
    why: 'Customers who stall at the first result rarely come back. Here the help arrives at the moment they are stuck, within a limit the business set.',
    live: {label: 'Try it live in the Relay demo', href: RELAY, note: 'A real rescue on the test network, inside a demo product. Trial places are limited. Guides arrive at once. Live sessions and reviews need an expert available at that moment.'}},
  {key: 'expert', n: 2, short: 'Expert and payment', title: 'The expert delivers and is paid', path: '/app/provider?tour=provider',
    sees: 'The expert’s desk: the customer’s written problem, delivery progress, what was paid and the receipt. Payment shows delivered work, not a solved problem.',
    why: 'Experts are paid to their own account for delivered work, so a business can rely on people being willing to help.',
    live: {label: 'Become an expert', href: leave('/app/provider'), note: 'Needs a free account and a Fiber test payout account that you prove you control. Test funds have no monetary value.'}},
  {key: 'outcomes', n: 3, short: 'What the business sees', title: 'The business sees what the money bought', path: '/app/organizer?tab=outcomes&tour=organizer',
    sees: 'Outcomes: every sponsored payment and who received it, next to the results the sponsor’s own product verified. Only recorded payments and reports appear.',
    why: 'Each stuck customer and each renewal cycle is another case under the same budget, so the record of spend and verified results keeps growing.',
    live: {label: 'Fund customer help', href: leave('/app/organizer'), note: 'Your Outcomes tab fills from your payment records and the results your product reports. Nothing is estimated.'}},
  {key: 'return', n: 4, short: 'Customer returns', title: 'The same relationship continues when the customer comes back', path: '/app/benefits?tour=member',
    sees: 'A customer’s passes: progress toward a benefit, one that has unlocked, and one that ended. Each step is confirmed by the business, never claimed by the customer.',
    why: 'The same budget that welcomes a customer also rewards them for coming back, so one programme covers the whole relationship.',
    live: {label: 'Sign in as a customer', href: leave('/app/benefits'), note: 'Customers sign up free. The business confirms each visit by scanning the pass, or its own system reports it.'}},
];

const current = (path: string) => path.startsWith('/app/sponsored') ? 0 : path.startsWith('/app/provider') ? 1 : path.startsWith('/app/benefits') || path.startsWith('/app/benefit') ? 3 : path.startsWith('/app/organizer') ? 2 : -1;

/** The tour's top bar: the sample-data label, the four chapters, and what is sample versus live for the one on screen. */
export function TourBar() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => { const f = () => setPath(location.pathname); window.addEventListener('popstate', f); const t = setInterval(f, 800); return () => { window.removeEventListener('popstate', f); clearInterval(t); }; }, []);
  const scene = (() => { try { return sessionStorage.getItem('twillby:tour'); } catch { return null; } })();
  useEffect(() => { if (!scene) return; const u = new URL(location.href); if (u.searchParams.get('tour') !== scene) { u.searchParams.set('tour', scene); history.replaceState(history.state, '', u); } }, [path, scene]);
  const i = current(path), c = CHAPTERS[i], prev = CHAPTERS[i - 1], next = CHAPTERS[i + 1];
  // The explanation opens the first time a chapter is reached and stays folded afterwards, so the real screen is not pushed away.
  const [seen] = useState(() => { try { return JSON.parse(sessionStorage.getItem('twillby:tour-seen') ?? '[]') as string[]; } catch { return []; } });
  useEffect(() => { if (c && !seen.includes(c.key)) { try { sessionStorage.setItem('twillby:tour-seen', JSON.stringify([...seen, c.key])); } catch { /* private mode */ } } }, [c?.key]);
  // On a phone or a short window the open explanation would hide the screen it explains, so it starts folded there.
  const roomy = typeof matchMedia !== 'function' || matchMedia('(min-width: 720px) and (min-height: 800px)').matches;
  return <>
    <div className="fixture-bar tour-bar" role="note">Sample tour · made-up data, no real funds · <a href="/?evidence">What is real? See the evidence</a> · <a href="/?exit-tour=1">Exit the tour</a></div>
    <nav className="tour-guide" aria-label="Sample tour">
      <ol className="tour-steps">{CHAPTERS.map((ch, k) => <li key={ch.key}><a href={ch.path} aria-current={k === i ? 'step' : undefined} className={k === i ? 'on' : ''}><span className="tour-n" aria-hidden="true">{ch.n}</span><span>{ch.short}</span></a></li>)}</ol>
      {c ? <><details className="tour-about" open={roomy && !seen.includes(c.key)} key={c.key}>
        <summary><b>Step {c.n} of {CHAPTERS.length}: {c.title}</b></summary>
        <p>{c.sees}</p>
        <p><b>Why it matters.</b> {c.why}</p>
        <p className="tour-live"><b>Live version.</b> {c.live.note} <a className="link" href={c.live.href} onClick={clearTour} {...(c.live.href.startsWith('http') ? {rel: 'noreferrer'} : {})}>{c.live.label}</a></p>

      </details>
      <div className="tour-nav">{prev ? <a className="btn line small" href={prev.path}>Back: {prev.short}</a> : <span />}{next ? <a className="btn primary small" href={next.path}>Next: {next.short}</a> : <a className="btn primary small" href={leave('/#tour')}>Finish the tour</a>}</div></> : <p className="tour-about small muted" style={{margin: 0}}>Pick a step above to see that part of the loop.</p>}
    </nav>
  </>;
}
