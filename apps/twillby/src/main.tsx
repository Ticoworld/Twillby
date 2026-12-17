import React from 'react';
import {createRoot} from 'react-dom/client';
import Twillby from './ui/app.js';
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
  root.render(<ErrorBoundary><Twillby fixture={fixture} tour={tour} /></ErrorBoundary>);
}
const root = createRoot(document.getElementById('root')!);
void start().catch(() => {
  root.render(<main className="page narrow" role="alert"><h1>We couldn’t open Twillby</h1><p>Reload the page to try again.</p><button className="btn primary" onClick={() => location.reload()}>Reload</button></main>);
});
