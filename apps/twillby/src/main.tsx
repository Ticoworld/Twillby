import React from 'react';
import {createRoot} from 'react-dom/client';
import Twillby from './ui/app.js';

if ('serviceWorker' in navigator) window.addEventListener('load', () => { navigator.serviceWorker.register('/service-worker.js').catch(() => {}); });

async function start() {
  let fixture: string | undefined;
  // Development fixtures are compiled in only when VITE_TWILLBY_FIXTURES=1; production builds drop this branch.
  if (import.meta.env.VITE_TWILLBY_FIXTURES === '1') {
    fixture = new URLSearchParams(location.search).get('fixture') ?? sessionStorage.getItem('twillby:fixture') ?? 'member';
    sessionStorage.setItem('twillby:fixture', fixture);
    (await import('./ui/fixtures/mock-api.js')).installFixtures(fixture);
  }
  createRoot(document.getElementById('root')!).render(<Twillby fixture={fixture} />);
}
void start();
