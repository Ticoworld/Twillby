import React from 'react';
import {createRoot} from 'react-dom/client';
import {prefetch} from './api.js';
import {Mark} from './ui/art.js';
import './ui/ui.css';
import './ui/tailwind.css';
import {installChunkRecovery} from './chunk-recovery.js';
import {ErrorBoundary} from './ui/resilience.js';

installChunkRecovery(window, import.meta.url, () => sessionStorage, () => location.reload());

if ('serviceWorker' in navigator) window.addEventListener('load', () => { navigator.serviceWorker.register('/service-worker.js').catch(() => {}); });

/** Public sample tour: the same screens running on built-in sample data, so a visitor can try the business, customer and expert sides without an account or any real funds. Only these scenes are offered, and nothing reaches the server. */
const TOURS = ['organizer', 'member', 'provider', 'sponsored'];

/** A same-site path without a tour flag, or the landing page. Anything else is ignored so the exit link cannot be used to redirect elsewhere. */
export function exitTarget(next: string | null) {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes(String.fromCharCode(92)) || /[?&]tour=/.test(next)) return '/';
  return next;
}

const loadWorkspace = () => import('./ui/app.js');
const loadSponsoredHelp = () => import('./ui/sponsored.js');

async function start() {
  let fixture: string | undefined, tour = false;
  const q = new URLSearchParams(location.search);
  // Leaving the sample for the real product: clear sample mode, then go to the destination the visitor chose. Only a same-site path is followed.
  if (q.get('exit-tour')) { sessionStorage.removeItem('twillby:tour'); location.replace(exitTarget(q.get('next'))); return; }
  // The site root is never a sample screen: a stored tour must not survive a visit to the real landing page.
  if (location.pathname === '/' && !q.get('tour')) sessionStorage.removeItem('twillby:tour');
  // A sponsor's handoff is a real case. A sample tour viewed earlier in this tab must not take it over.
  if (location.hash.startsWith('#handoff=')) sessionStorage.removeItem('twillby:tour');
  // Development fixtures are compiled in only when VITE_TWILLBY_FIXTURES=1; production builds drop this branch.
  if (import.meta.env.VITE_TWILLBY_FIXTURES === '1') {
    fixture = q.get('fixture') ?? sessionStorage.getItem('twillby:fixture') ?? 'member';
    sessionStorage.setItem('twillby:fixture', fixture);
    (await import('./ui/fixtures/mock-api.js')).installFixtures(fixture);
  } else {
    const wanted = q.get('tour') ?? sessionStorage.getItem('twillby:tour');
    if (wanted && TOURS.includes(wanted)) {
      sessionStorage.setItem('twillby:tour', wanted); fixture = wanted; tour = true;
      (await import('./ui/fixtures/mock-api.js')).installFixtures(wanted);
    }
  }
  if (location.pathname.replace(/\/$/, '') === '/app/reset' || (location.pathname.replace(/\/$/, '') === '/app' && q.has('reset'))) { const {ResetPassword} = await import('./ui/reset.js'); root.render(<ErrorBoundary><ResetPassword /></ErrorBoundary>); return; }
  const scoped = location.pathname.replace(/\/$/, '') === '/app/sponsored';
  if (!fixture && !scoped && location.pathname.startsWith('/app')) prefetch(['/me', '/consumer-overview', '/operator/access']);
  const {default: Screen} = await (scoped ? loadSponsoredHelp() : loadWorkspace());
  root.render(<ErrorBoundary><Screen fixture={fixture} tour={tour} /></ErrorBoundary>);
}
const root = createRoot(document.getElementById('root')!);
root.render(<div className="boot" role="status" aria-label="Opening Twillby"><Mark size={54} animate /></div>);
void start().catch(() => {
  root.render(<main className="page narrow" role="alert"><h1>We couldn’t open Twillby</h1><p>Reload the page to try again.</p><button className="btn primary" onClick={() => location.reload()}>Reload</button></main>);
});
