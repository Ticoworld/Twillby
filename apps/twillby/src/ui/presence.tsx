import React, {useEffect, useState} from 'react';
import {api} from '../api.js';

/** Customers see an expert as Online only while the expert is accepting requests and has used Twillby in the last few minutes.
 *  An open but untouched tab turns Away; turning the switch off turns Away at once. */
const KEY = 'twillby.accepting', EVENT = 'twillby-accepting';
export const IDLE_MS = 5 * 60_000, BEAT_MS = 20_000;
export const accepting = () => localStorage.getItem(KEY) !== 'off';

export function usePresence(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let last = Date.now();
    const touch = () => { last = Date.now(); };
    const kinds = ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart'] as const;
    kinds.forEach(k => window.addEventListener(k, touch, {passive: true}));
    const beat = () => { const on = accepting() && Date.now() - last < IDLE_MS; void api('/presence', 'POST', on ? {} : {away: true}).catch(() => undefined); };
    const changed = () => { touch(); beat(); };
    beat();
    const timer = setInterval(beat, BEAT_MS);
    window.addEventListener(EVENT, changed);
    return () => { clearInterval(timer); window.removeEventListener(EVENT, changed); kinds.forEach(k => window.removeEventListener(k, touch)); };
  }, [enabled]);
}

export function AcceptingSwitch() {
  const [on, setOn] = useState(accepting);
  const flip = () => { const next = !on; localStorage.setItem(KEY, next ? 'on' : 'off'); setOn(next); window.dispatchEvent(new Event(EVENT)); };
  return <label className="accepting" title={on ? 'Customers see you as Online while you use Twillby. After 5 minutes without activity you show as Away.' : 'Customers see you as Away.'}>
    <input type="checkbox" role="switch" checked={on} onChange={flip} />
    <span className="track" aria-hidden="true"><i /></span>
    <span>{on ? 'Accepting requests' : 'Not accepting requests'}</span>
  </label>;
}
