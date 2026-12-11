import React from 'react';
import {createRoot} from 'react-dom/client';
import Twillby from './ui/app.js';

if ('serviceWorker' in navigator) window.addEventListener('load', () => { navigator.serviceWorker.register('/service-worker.js').catch(() => {}); });

/** Public sample tour: the same screens running on built-in sample data, so a visitor can try the business, customer and expert sides without an account or any real funds. Only these scenes are offered, and nothing reaches the server. */
const TOURS = ['organizer', 'member', 'provider', 'sponsored'];

async function start() {
  let fixture: string | undefined, tour = false;
  const q = new URLSearchParams(location.search);
  if (q.get('exit-tour')) { sessionStorage.removeItem('twillby:tour'); location.replace('/'); return; }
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
  createRoot(document.getElementById('root')!).render(<Twillby fixture={fixture} tour={tour} />);
}
void start();
