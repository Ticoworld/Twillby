import React, {useEffect, useRef, useState} from 'react';
import {Icon} from './art.js';

/* ───────── motion helpers ───────── */

export function useReducedMotion() {
  const [reduced, setReduced] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return;
    const q = matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(q.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  return reduced;
}

/** True once the element has scrolled into view. Stays true so reveals play once. */
export function useInView<T extends Element>(margin = '0px 0px -10% 0px') {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return; }
    const io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { setSeen(true); io.disconnect(); } }, {rootMargin: margin, threshold: 0.12});
    io.observe(el);
    return () => io.disconnect();
  }, [margin]);
  return [ref, seen] as const;
}

/** Fades and lifts its children in when scrolled into view. `d` staggers siblings. */
export function Reveal({as = 'div', d = 0, className = '', children, ...rest}: {as?: string; d?: number; className?: string; children?: React.ReactNode} & Record<string, unknown>) {
  const [ref, seen] = useInView<HTMLElement>();
  return React.createElement(as, {...rest, ref, 'data-r': '', className: className + (seen ? ' in' : ''), style: {'--d': d, ...(rest.style as object)}}, children);
}

/** Counts up to `to` when scrolled into view. Shows the final number straight away with reduced motion. */
export function CountUp({to, ms = 1400}: {to: number; ms?: number}) {
  const [ref, seen] = useInView<HTMLSpanElement>();
  const reduced = useReducedMotion();
  const [n, setN] = useState(reduced ? to : 0);
  useEffect(() => {
    if (!seen) return;
    if (reduced) { setN(to); return; }
    let raf = 0; const t0 = performance.now();
    const tick = (t: number) => { const p = Math.min(1, (t - t0) / ms); setN(Math.round(to * (1 - Math.pow(1 - p, 3)))); if (p < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [seen, reduced, to, ms]);
  return <span ref={ref}>{n}</span>;
}

/* ───────── hero: the whole loop as one small animated scene ───────── */

const PHASES = ['Stuck', 'Sponsored', 'Helped', 'Verified'] as const;
const CAPTIONS = [
  'A customer hits a blocker inside your product.',
  'You sponsor an expert. They pay nothing.',
  'The expert fixes it, live or by review.',
  'Your product confirms the goal. The expert is paid.',
];
export function HeroScene() {
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState(reduced ? 3 : 0);
  const [paused, setPaused] = useState(false);
  const [hover, setHover] = useState(false);
  useEffect(() => { if (reduced) setPhase(3); }, [reduced]);
  const idle = reduced || paused || hover;
  const cls = `scene p${phase}${phase >= 1 ? ' s1' : ''}${phase >= 2 ? ' s2' : ''}${phase >= 3 ? ' s3' : ''}`;
  return (
    <figure className={'hs' + (idle ? ' idle' : '')} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <div className="scene-wrap">
        <div className={cls} role="img" aria-label="Illustration. A customer is stuck in a product, the product sponsors an expert, the expert helps, and the product verifies the result.">
          <svg className="sc-stream" viewBox="0 0 36 34" aria-hidden="true"><path pathLength="1" d="M27.5 4.6C27.5 8.6 27.5 11 27.5 15.4" /></svg>
          <svg className="sc-stream sm" viewBox="0 0 26 29" aria-hidden="true"><path pathLength="1" d="M16 4.4C16 8 16 10.4 16 13.6" /></svg>

          <div className="sc-win">
            <div className="sc-bar"><i /><i /><i /><span>relay.app/inventory</span></div>
            <div className="sc-body">
              <div className="sc-h"><b /><u /></div>
              <div className="sc-rows">{[0, 1, 2, 3].map(i => <span key={i}><i /><b /><u /></span>)}</div>
              <div className="sc-alert bad">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2.5 20h19z" /><path d="M12 10v4.5M12 17.2v.1" /></svg>
                <div><b>Stock sync failed</b><small>Old updates overwrite new stock</small></div>
                <span className="sc-help"><span className="w0">Get expert help</span><span className="w1">Sponsored</span></span>
              </div>
              <div className="sc-alert good">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                <div><b>Stock sync fixed</b><small>Inventory is correct again</small></div>
              </div>
            </div>
            <svg className="sc-cursor" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3l14 8-6 1.8L10.4 19z" /></svg>
          </div>

          <div className="sc-sponsor">
            <span className="sc-logo">R</span>
            <div><b>Relay sponsors this</b><div className="sc-meter"><i /></div></div>
          </div>

          <div className="sc-expert">
            <div className="sc-who"><span className="sc-av">MO</span><div><b>Maya Okafor</b><small>Integration expert</small></div><span className="sc-live"><i />Live</span></div>
            <div className="sc-chat">
              <p className="sc-msg me">Stock sync overwrites newer inventory.</p>
              <p className="sc-typing" aria-hidden="true"><i /><i /><i /></p>
              <p className="sc-msg them">Ignore stale webhooks and add an idempotency key.</p>
            </div>
          </div>

          <div className="sc-stamp">
            <svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17" /><path pathLength="1" d="M12.5 20.5l5 5L28 14.5" /></svg>
            <div><b>Verified by Relay</b><small>Solved in 14 min · expert paid</small></div>
          </div>
        </div>
      </div>

      <div className="sc-ctrl">
        <ol className="sc-steps" aria-label="Walkthrough steps">
          {PHASES.map((p, i) => <li key={p}>
            <button type="button" className={i === phase ? 'on' : i < phase ? 'done' : ''} aria-current={i === phase ? 'step' : undefined} onClick={() => setPhase(i)}>
              <span className="sc-fill" key={i === phase ? 'a' + phase : 'n' + i} onAnimationEnd={i === phase && !reduced ? () => setPhase(p => (p + 1) % 4) : undefined} />
              <i>{i + 1}</i><span>{p}</span>
            </button>
          </li>)}
        </ol>
        {!reduced && <button type="button" className="sc-pause" aria-pressed={paused} aria-label={paused ? 'Play the walkthrough' : 'Pause the walkthrough'} onClick={() => setPaused(!paused)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">{paused ? <path d="M8 5l11 7-11 7z" /> : <path d="M8 5v14M16 5v14" />}</svg>
        </button>}
      </div>
      <figcaption className="sc-cap">{CAPTIONS[phase]} <span className="faint">Illustration</span></figcaption>
    </figure>
  );
}

/* ───────── step illustrations ───────── */

export function StepArt({n}: {n: 1 | 2 | 3 | 4}) {
  if (n === 1) return (
    <svg className="il il-fund" viewBox="0 0 160 120" aria-hidden="true">
      <rect className="il-card" x="14" y="10" width="132" height="100" rx="14" />
      <path className="il-line" d="M28 27h34" />
      <rect className="il-track" x="28" y="40" width="104" height="14" rx="7" />
      <rect className="il-seg f-v" x="28" y="40" width="62" height="14" rx="7" />
      <rect className="il-seg s2 f-s" x="94" y="40" width="24" height="14" rx="7" />
      {[0, 1, 2].map(i => <g key={i} className="il-tok" style={{['--i' as string]: i}}><circle className="il-card" cx={46 + i * 34} cy="84" r="13" /><circle className="f-m" cx={46 + i * 34} cy="80" r="4.2" /><path className="f-m" d={`M${39 + i * 34} 92a7 7 0 0 1 14 0z`} /></g>)}
    </svg>
  );
  if (n === 2) return (
    <svg className="il il-invite" viewBox="0 0 160 120" aria-hidden="true">
      <rect className="il-card" x="12" y="26" width="62" height="68" rx="12" />
      <rect className="f-v il-bar" x="22" y="36" width="30" height="7" rx="3.5" />
      <path className="il-line" d="M22 54h42M22 64h30" />
      <circle className="il-pulse f-r" cx="62" cy="82" r="5" />
      <path className="il-dash il-arc" pathLength="1" d="M76 52C94 28 112 30 122 46" />
      <path className="il-plane f-s" d="M118 36l16 9-16 8 3-8z" />
      <circle className="il-card" cx="124" cy="78" r="22" />
      <circle className="f-m il-head" cx="124" cy="71" r="7.5" />
      <path className="f-m il-body" d="M110 94a14 14 0 0 1 28 0z" />
    </svg>
  );
  if (n === 3) return (
    <svg className="il il-help" viewBox="0 0 160 120" aria-hidden="true">
      <g className="il-pop" style={{['--i' as string]: 0}}><path className="il-card" d="M14 14h66a10 10 0 0 1 10 10v14a10 10 0 0 1-10 10H34l-12 10v-10h-8a10 10 0 0 1-10-10V24a10 10 0 0 1 10-10z" transform="translate(4 0)" /><path className="il-line" d="M28 26h40M28 37h24" /></g>
      <g className="il-pop" style={{['--i' as string]: 1}}><path className="f-v" d="M62 62h74a10 10 0 0 1 10 10v10a10 10 0 0 1-10 10h-4v10l-12-10H62a10 10 0 0 1-10-10V72a10 10 0 0 1 10-10z" /><path className="il-line-w" d="M70 73h50M70 83h30" /></g>
      <g className="il-wave">{[0, 1, 2, 3, 4].map(i => <rect key={i} className="f-s" x={16 + i * 9} y="72" width="5" height="26" rx="2.5" style={{['--i' as string]: i}} />)}</g>
    </svg>
  );
  return (
    <svg className="il il-verify" viewBox="0 0 160 120" aria-hidden="true">
      <circle className="il-ring" cx="80" cy="60" r="34" /><circle className="il-ring r2" cx="80" cy="60" r="34" />
      <path className="il-card" d="M80 12l38 13v29c0 25-16 40-38 48-22-8-38-23-38-48V25z" />
      <path className="il-tick" pathLength="1" d="M62 60l13 13 24-26" />
      <circle className="f-s il-dot" cx="26" cy="30" r="4" /><circle className="f-v il-dot d2" cx="138" cy="40" r="3.4" /><circle className="f-m il-dot d3" cx="132" cy="96" r="4.4" />
    </svg>
  );
}

/* ───────── role illustrations ───────── */

export function RoleArt({role}: {role: 'team' | 'customer' | 'expert'}) {
  if (role === 'team') return (
    <svg className="il ra" viewBox="0 0 240 150" aria-hidden="true">
      <rect className="il-card" x="20" y="14" width="200" height="122" rx="16" />
      <path className="il-line" d="M38 36h46" /><circle className="f-s" cx="196" cy="36" r="5" />
      {[34, 60, 52, 82, 74, 104].map((h, i) => <rect key={i} className={i % 2 ? 'f-v' : 'f-v soft'} x={40 + i * 22} y={120 - h} width="14" height={h} rx="5" style={{['--i' as string]: i}} />)}
      <path className="il-trend" pathLength="1" d="M42 100C70 96 82 80 104 82S144 62 164 56 196 40 206 32" />
      <circle className="f-m il-end" cx="206" cy="32" r="5.5" />
    </svg>
  );
  if (role === 'customer') return (
    <svg className="il ra" viewBox="0 0 240 150" aria-hidden="true">
      <rect className="il-card" x="44" y="20" width="152" height="98" rx="12" />
      <path className="il-card" d="M26 126h188l-10 8H36z" />
      <path className="il-line" d="M60 40h50M60 54h34" />
      <g className="il-pop" style={{['--i' as string]: 0}}><path className="f-s" d="M120 62h62a8 8 0 0 1 8 8v16a8 8 0 0 1-8 8h-30l-12 9v-9h-20a8 8 0 0 1-8-8V70a8 8 0 0 1 8-8z" /><path className="il-line-d" d="M130 74h46M130 84h26" /></g>
      <g className="il-tag"><rect className="f-m" x="14" y="54" width="62" height="26" rx="13" /><path className="il-line-w" d="M26 67l5 5 9-10" /><text x="46" y="71" className="il-txt">Free</text></g>
    </svg>
  );
  return (
    <svg className="il ra" viewBox="0 0 240 150" aria-hidden="true">
      <rect className="il-card" x="36" y="32" width="168" height="98" rx="16" />
      <circle className="f-v" cx="68" cy="66" r="14" /><path className="il-line" d="M92 60h64M92 74h40" />
      <path className="il-line" d="M52 104h136" />
      <rect className="il-slot" x="96" y="26" width="48" height="8" rx="4" />
      <g className="il-coin"><circle className="f-s" cx="120" cy="6" r="13" /><path className="il-line-d" d="M120 0v12M115 6h10" /></g>
      <g className="il-check"><circle className="f-m" cx="190" cy="124" r="14" /><path className="il-line-w" d="M183 124l5 5 9-10" /></g>
    </svg>
  );
}

/* ───────── the three limits ───────── */

export function Limits() {
  const [ref, seen] = useInView<HTMLOListElement>('0px 0px -15% 0px');
  const nodes: [string, string, string][] = [
    ['store', 'Campaign budget', 'The most you will spend.'],
    ['people', 'Customer allowance', 'What one customer can use.'],
    ['shield', 'Expert cap', 'Optional, per expert.'],
    ['money', 'Expert account', 'Paid directly, on delivery.'],
  ];
  return <ol ref={ref} className={'lim' + (seen ? ' in' : '')} aria-label="Every payment passes three limits before reaching the expert">
    <span className="lim-track" aria-hidden="true"><i /></span>
    {nodes.map(([icon, t, s], i) => <li key={t} style={{['--i' as string]: i}}><span className="lim-n"><Icon name={icon} size={26} fill={false} /></span><b>{t}</b><small>{s}</small></li>)}
  </ol>;
}

/* ───────── outcomes sample ───────── */

export function OutcomeSample() {
  return <figure className="oc" aria-label="Sample outcomes view">
    <figcaption><span>Outcomes</span><em>Sample</em></figcaption>
    <div className="oc-big"><b>38</b><span>verified activations</span></div>
    <svg className="oc-chart" viewBox="0 0 300 110" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="ocg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity=".28" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient></defs>
      <path className="oc-area" fill="url(#ocg)" d="M0 96C30 92 40 80 70 78S110 70 130 58S170 52 190 38S240 30 300 12V110H0z" />
      <path className="oc-line" pathLength="1" d="M0 96C30 92 40 80 70 78S110 70 130 58S170 52 190 38S240 30 300 12" />
    </svg>
    <div className="oc-pair"><div><b>2 h</b><span>median time to activate</span></div><div><b>Every case</b><span>time and cost on record</span></div></div>
  </figure>;
}

/* ───────── the three answers ───────── */

export function Layers() {
  const [ref, seen] = useInView<HTMLOListElement>();
  const rows: [string, string, string, string][] = [
    ['The customer says', 'Solved', 'review', ''],
    ['You confirm', 'Confirmed', 'people', ''],
    ['Your product verifies', 'Goal reached', 'shield', 'key'],
  ];
  return <ol ref={ref} className={'lay' + (seen ? ' in' : '')}>
    {rows.map(([t, s, icon, k], i) => <li key={t} className={k} style={{['--i' as string]: i}}>
      <span className="lay-ico"><Icon name={icon} size={22} fill={false} /></span>
      <div><b>{t}</b>{k && <small>This is the one that counts.</small>}</div>
      <span className="lay-s"><svg viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5" /></svg>{s}</span>
    </li>)}
  </ol>;
}

/* ───────── the thread: two strands run down the page margin and cross over between sections ───────── */

export function Thread() {
  const root = useRef<SVGSVGElement>(null);
  const reduced = useReducedMotion();
  const [geo, setGeo] = useState<{w: number; h: number; a: string; b: string} | null>(null);
  useEffect(() => {
    const svg = root.current; const host = svg?.parentElement;
    if (!svg || !host) return;
    const build = () => {
      const w = host.clientWidth, h = host.clientHeight;
      const small = w < 700; const x0 = w - (small ? 9 : 26), amp = small ? 3.2 : 5.5, period = small ? 70 : 96;
      const strand = (sign: number) => {
        let d = '';
        for (let y = 30; y <= h - 20; y += 6) d += (d ? ' L' : 'M') + (x0 + sign * amp * Math.sin((y / period) * Math.PI * 2)).toFixed(1) + ' ' + y;
        return d;
      };
      setGeo({w, h, a: strand(1), b: strand(-1)});
    };
    build();
    const ro = new ResizeObserver(build); ro.observe(host);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const svg = root.current; if (!svg || !geo) return;
    const paths = [...svg.querySelectorAll('path')] as SVGPathElement[]; const dot = svg.querySelector('circle') as SVGCircleElement;
    const lens = paths.map(p => p.getTotalLength());
    let raf = 0;
    const draw = () => {
      raf = 0;
      const host = svg.parentElement!; const top = host.getBoundingClientRect().top;
      const p = reduced ? 1 : Math.min(1, Math.max(0, (innerHeight * 0.75 - top) / host.clientHeight));
      paths.forEach((el, i) => { el.style.strokeDasharray = String(lens[i]); el.style.strokeDashoffset = String(lens[i] * (1 - p)); });
      const pt = paths[0].getPointAtLength(lens[0] * p); dot.setAttribute('cx', String(pt.x)); dot.setAttribute('cy', String(pt.y)); dot.style.opacity = reduced || p >= 0.995 || p <= 0 ? '0' : '1';
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(draw); };
    draw(); addEventListener('scroll', on, {passive: true}); addEventListener('resize', on);
    return () => { removeEventListener('scroll', on); removeEventListener('resize', on); cancelAnimationFrame(raf); };
  }, [geo, reduced]);
  return <svg ref={root} className="thread" width={geo?.w ?? 0} height={geo?.h ?? 0} viewBox={`0 0 ${geo?.w ?? 0} ${geo?.h ?? 0}`} aria-hidden="true">
    {geo && <><path className="t-a" d={geo.a} /><path className="t-b" d={geo.b} /><circle r="5" className="t-n" /></>}
  </svg>;
}

/* ───────── marquee that moves only when you scroll ───────── */

export function ScrollMarquee({items}: {items: string[]}) {
  const box = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const el = box.current; if (!el || reduced) return;
    let raf = 0;
    const draw = () => { raf = 0; const half = el.scrollWidth / 2; const r = el.parentElement!.getBoundingClientRect(); const t = (innerHeight - r.top) * 0.45; el.style.transform = `translate3d(${-(t % half)}px,0,0)`; };
    const on = () => { if (!raf) raf = requestAnimationFrame(draw); };
    draw(); addEventListener('scroll', on, {passive: true}); addEventListener('resize', on);
    return () => { removeEventListener('scroll', on); removeEventListener('resize', on); cancelAnimationFrame(raf); };
  }, [reduced]);
  return <div className="lp-marq" aria-hidden="true"><div ref={box}>{[0, 1].map(k => <ul key={k}>{items.map(w => <li key={w + k}>{w}<svg viewBox="0 0 24 24"><path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z" /></svg></li>)}</ul>)}</div></div>;
}
