import React, {useId, useRef} from 'react';

/* ───────── brand mark: a 3×3 over/under weave ───────── */
export function Mark({size = 30, animate = false}: {size?: number; animate?: boolean}) {
  const id = useId().replace(/:/g, '');
  const rows = [0, 11, 22];
  const H = ['#3a33f0', '#5a54ff', '#3a33f0'];
  const V = ['#e3a008', '#0f9b76', '#e3a008'];
  return (
    <svg viewBox="0 0 30 30" width={size} height={size} aria-hidden="true" className={animate ? 'mark-anim' : undefined}>
      <defs>{rows.map((y, r) => <clipPath id={`${id}c${r}`} key={r}><rect x="0" y={y} width="30" height="8" rx="4" /></clipPath>)}</defs>
      {rows.map((y, r) => <rect key={'h' + r} x="0" y={y} width="30" height="8" rx="4" fill={H[r]} />)}
      {rows.map((x, c) => <rect key={'v' + c} x={x} y="0" width="8" height="30" rx="4" fill={V[c]} />)}
      {rows.flatMap((y, r) => rows.map((x, c) => (r + c) % 2 === 1
        ? <rect key={`p${r}${c}`} x={x - 0.5} y={y} width="9" height="8" fill={H[r]} clipPath={`url(#${id}c${r})`} />
        : null))}
    </svg>
  );
}
export function Logo({size = 28}: {size?: number}) {
  return <span className="brand" style={{display: 'inline-flex', alignItems: 'center', gap: 9}}>
    <Mark size={size} />
    <span className="display" style={{fontSize: size * 0.78, letterSpacing: '-.03em'}}>twillby</span>
  </span>;
}

/* ───────── icons: rounded duotone, own drawing ───────── */
const I: Record<string, [string, string]> = {
  home: ['M4 11 12 4l8 7v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z', 'M4 11 12 4l8 7v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM10 20v-5h4v5'],
  explore: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.5 8.5l-2 5-5 2 2-5z'],
  people: ['M9 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20a6 6 0 0 1 12 0z', 'M9 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20a6 6 0 0 1 12 0M16 5.3a3.5 3.5 0 0 1 0 6.4M18 14.2a6 6 0 0 1 3 5.8'],
  money: ['M3 8a2 2 0 0 1 2-2h13v3H3zM3 9h18v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M3 8a2 2 0 0 1 2-2h12M3 8v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9H5M16 14.5h2'],
  live: ['M4 12a8 8 0 0 1 16 0 8 8 0 0 1-16 0z', 'M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'],
  review: ['M5 4h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-8l-5 4v-4H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', 'M5 4h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-8l-5 4v-4H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8 9h8M8 12h5'],
  resource: ['M6 3h9l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M6 3h9l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3v5h5M8.5 13h7M8.5 16.5h5'],
  task: ['M12 3l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.4 6.8 19.2l1-5.9L3.5 9.2l5.9-.8z', 'M12 3l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.4 6.8 19.2l1-5.9L3.5 9.2l5.9-.8z'],
  plus: ['', 'M12 5v14M5 12h14'], check: ['', 'M5 12.5l4.5 4.5L19 7.5'], close: ['', 'M6 6l12 12M18 6 6 18'],
  chevron: ['', 'M9 5l7 7-7 7'], back: ['', 'M15 5l-7 7 7 7'], search: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4'],
  clock: ['M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z', 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4.5l3 1.5'],
  stop: ['M6 6h12v12H6z', 'M7.5 6h9A1.5 1.5 0 0 1 18 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 16.5v-9A1.5 1.5 0 0 1 7.5 6z'],
  shield: ['M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z', 'M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6zM9 12l2.2 2.2L15.5 10'],
  receipt: ['M6 3h12v18l-3-2-3 2-3-2-3 2z', 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6'],
  sun: ['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4'],
  moon: ['M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z', 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z'],
  link: ['', 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'],
  copy: ['M9 9h10v10H9z', 'M9 9h10v10H9zM5 15V5h10'],
  alert: ['M12 3 2.5 20h19z', 'M12 3 2.5 20h19zM12 10v4.5M12 17.2v.1'],
  logout: ['', 'M10 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M15 8l4 4-4 4M19 12H9'],
  store: ['M4 10h16v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z', 'M4 10l1.5-5h13L20 10M4 10a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9'],
  bolt: ['M13 3 5 13.5h6L10 21l8-10.5h-6z', 'M13 3 5 13.5h6L10 21l8-10.5h-6z'],
  gift: ['M4 10h16v10H4z', 'M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-1-3-5-3.5-5-1.5S10.5 7 12 7zm0 0c1-3 5-3.5 5-1.5S13.5 7 12 7z'],
  refresh: ['', 'M20 6v5h-5M4 18v-5h5M18.2 9A7 7 0 0 0 6 7.5L4 11M5.8 15A7 7 0 0 0 18 16.5L20 13'],
  lock: ['M5 11h14v9H5z', 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3'],
};
export function Icon({name, size = 22, fill = true}: {name: string; size?: number; fill?: boolean}) {
  const [f, s] = I[name] ?? I.check;
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
    {fill && f && <path d={f} fill="currentColor" opacity=".16" stroke="none" />}
    <path d={s} stroke="currentColor" strokeWidth="1.8" />
  </svg>;
}

/* ───────── deterministic randomness ───────── */
export function hash(text: string) { let h = 2166136261; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function rng(seed: number) { let a = seed; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

type Kind = 'session' | 'review' | 'resource' | 'task' | 'community';
const PALETTES: Record<string, {bg: [string, string]; strands: string[]; halo: string; accent: string}> = {
  session: {bg: ['#15132e', '#3a33f0'], strands: ['#f4efe2', '#e3a008', '#8b86ff', '#f4efe2'], halo: '#0c0b1f', accent: '#e3a008'},
  review: {bg: ['#0c2119', '#1d6b52'], strands: ['#f4efe2', '#7fd0b3', '#f4efe2', '#0c2119'], halo: '#07140f', accent: '#f1c35b'},
  resource: {bg: ['#d9ccaa', '#efe6cf'], strands: ['#12111a', '#3a33f0', '#12111a', '#fbfaf7'], halo: '#8a7a50', accent: '#3a33f0'},
  task: {bg: ['#3a1f17', '#a4553a'], strands: ['#f4efe2', '#12111a', '#e3a008', '#f4efe2'], halo: '#1f0f0a', accent: '#f4efe2'},
  c0: {bg: ['#17163a', '#4a44d6'], strands: ['#f4efe2', '#e3a008', '#f4efe2', '#12111a'], halo: '#0c0b1f', accent: '#e3a008'},
  c1: {bg: ['#0e2a24', '#2f7d66'], strands: ['#f4efe2', '#e3a008', '#12111a', '#f4efe2'], halo: '#07140f', accent: '#f4efe2'},
  c2: {bg: ['#2b2a33', '#58566a'], strands: ['#f4efe2', '#3a33f0', '#e3a008', '#f4efe2'], halo: '#14131a', accent: '#f4efe2'},
  c3: {bg: ['#3a1f17', '#b9694a'], strands: ['#f4efe2', '#12111a', '#f4efe2', '#e3a008'], halo: '#1f0f0a', accent: '#f4efe2'},
};

/** Original woven artwork. Same record id → same picture. Strand halos create real over/under depth. */
export function Art({seed, kind, vt, hero, ratio}: {seed: string; kind: Kind; vt?: string; hero?: boolean; ratio?: string}) {
  const id = useId().replace(/:/g, '');
  const r = rng(hash(seed + kind));
  const p = kind === 'community' ? PALETTES['c' + (hash(seed) % 4)] : PALETTES[kind];
  const strands = Array.from({length: 3}, (_, i) => {
    const y = (i + 0.8) * 48 + r() * 16 - 8;
    const bend = () => (r() - 0.5) * 120;
    return {d: `M-30 ${y + bend() / 2} C ${70 + r() * 40} ${y + bend()}, ${190 + r() * 40} ${y + bend()}, 350 ${y + bend() / 2}`, c: p.strands[i % p.strands.length], w: 13 + r() * 12};
  });
  const cx = 70 + r() * 180, cy = 60 + r() * 60;
  const motif = (() => {
    if (kind === 'session') return <g className="layer" style={{['--d' as string]: 6}}>
      {[22, 40, 58].map((rad, i) => <circle key={i} cx={cx} cy={cy} r={rad} fill="none" stroke="#fff" strokeOpacity={0.5 - i * 0.13} strokeWidth="3" strokeDasharray={i === 1 ? '2 9' : undefined} strokeLinecap="round" />)}
      <circle cx={cx} cy={cy} r="9" fill={p.accent} stroke={p.halo} strokeWidth="4" />
    </g>;
    if (kind === 'review') return <g className="layer" style={{['--d' as string]: 6}} transform={`rotate(${-8 + r() * 16} ${cx} ${cy})`}>
      <rect x={cx - 46} y={cy - 32} width="92" height="64" rx="14" fill="#fff" stroke={p.halo} strokeWidth="4" />
      <path d={`M${cx - 26} ${cy - 10}h52M${cx - 26} ${cy + 6}h30`} stroke={p.halo} strokeWidth="5" strokeLinecap="round" opacity=".5" />
      <circle cx={cx + 34} cy={cy + 26} r="14" fill={p.accent} stroke={p.halo} strokeWidth="4" /><path d={`M${cx + 28} ${cy + 26}l4 4 8-8`} stroke={p.halo} strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </g>;
    if (kind === 'resource') return <g className="layer" style={{['--d' as string]: 6}} transform={`rotate(${-10 + r() * 20} ${cx} ${cy})`}>
      {[10, 0].map((o, i) => <rect key={i} x={cx - 38 + o} y={cy - 46 - o} width="76" height="96" rx="12" fill={i ? '#fff' : '#fff7e0'} stroke={p.halo} strokeWidth="4" />)}
      <path d={`M${cx - 22} ${cy - 22}h42M${cx - 22} ${cy - 6}h42M${cx - 22} ${cy + 10}h26`} stroke={p.accent} strokeWidth="5" strokeLinecap="round" />
    </g>;
    if (kind === 'task') return <g className="layer" style={{['--d' as string]: 6}}>
      <circle cx={cx} cy={cy} r="42" fill="#fff" stroke={p.halo} strokeWidth="4" />
      <circle cx={cx} cy={cy} r="30" fill="none" stroke="#3a33f0" strokeWidth="4" strokeDasharray="3 7" strokeLinecap="round" />
      <path d={`M${cx - 12} ${cy + 2}l8 8 16-18`} fill="none" stroke="#0f9b76" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
    </g>;
    return <g className="layer" style={{['--d' as string]: 6}}>
      {[0, 1, 2].map(i => <circle key={i} cx={cx + (i - 1) * 34} cy={cy + (i % 2 ? 14 : -10)} r={20 + (i === 1 ? 6 : 0)} fill={p.strands[(i + 1) % 4]} stroke={p.halo} strokeWidth="4" opacity=".95" />)}
    </g>;
  })();
  return (
    <span className="art" data-hero={hero ? '' : undefined} style={{viewTransitionName: vt, aspectRatio: ratio} as React.CSSProperties} aria-hidden="true">
      <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={p.bg[0]} /><stop offset="1" stopColor={p.bg[1]} /></linearGradient>
          <filter id={`${id}n`} x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch" /><feColorMatrix type="saturate" values="0" /></filter>
          <radialGradient id={`${id}s`} cx=".3" cy=".1" r=".9"><stop offset="0" stopColor="#fff" stopOpacity=".35" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
        </defs>
        <rect width="320" height="180" fill={`url(#${id}g)`} />
        <g className="layer" style={{['--d' as string]: 2}}>
          {strands.map((s, i) => <g key={i}><path d={s.d} stroke={p.halo} strokeOpacity=".5" strokeWidth={s.w + 6} fill="none" strokeLinecap="round" /><path d={s.d} stroke={s.c} strokeWidth={s.w} fill="none" strokeLinecap="round" /></g>)}
        </g>
        {motif}
        <rect width="320" height="180" fill={`url(#${id}s)`} opacity=".6" />
        <rect width="320" height="180" filter={`url(#${id}n)`} opacity=".16" style={{mixBlendMode: 'overlay'}} />
      </svg>
    </span>
  );
}

/** Pointer-driven parallax for Art layers; disabled for touch & reduced motion via CSS. */
export function useTilt<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  return {
    ref,
    onPointerMove(e: React.PointerEvent<T>) {
      if (e.pointerType !== 'mouse' || !ref.current) return;
      const b = ref.current.getBoundingClientRect();
      const x = (e.clientX - b.left) / b.width - 0.5, y = (e.clientY - b.top) / b.height - 0.5;
      ref.current.style.setProperty('--mx', String(x * 2)); ref.current.style.setProperty('--my', String(y * 2));
      ref.current.style.setProperty('--tilt-x', String(x * 3)); ref.current.style.setProperty('--tilt-y', String(-y * 3));
    },
    onPointerLeave() { const el = ref.current; if (!el) return; ['--mx', '--my', '--tilt-x', '--tilt-y'].forEach(k => el.style.setProperty(k, '0')); },
  };
}

/* ───────── spot illustrations (states) ───────── */
export type SpotName = 'community' | 'activity' | 'earnings' | 'error' | 'pending' | 'success' | 'search' | 'offline';
export function Spot({name}: {name: SpotName}) {
  const t = (d: string, c: string, w = 12, o = 1) => <path d={d} stroke={c} strokeWidth={w} strokeLinecap="round" fill="none" opacity={o} />;
  const h = (d: string, w = 18) => t(d, '#12111a', w + 6, 0.12);
  return (
    <svg viewBox="0 0 200 140" aria-hidden="true">
      <ellipse cx="100" cy="128" rx="70" ry="7" fill="#12111a" opacity=".08" />
      {name === 'community' && <g>
        {h('M30 70c30-40 110-40 140 0')}{t('M30 70c30-40 110-40 140 0', '#3a33f0', 14)}
        {h('M40 92c30-26 90-26 120 0')}{t('M40 92c30-26 90-26 120 0', '#e3a008', 14)}
        <circle cx="62" cy="64" r="16" fill="#0f9b76" stroke="#fff" strokeWidth="5" /><circle cx="100" cy="46" r="20" fill="#c8503f" stroke="#fff" strokeWidth="5" /><circle cx="140" cy="64" r="16" fill="#3a33f0" stroke="#fff" strokeWidth="5" />
        <path d="M70 118a16 16 0 0 1 32 0M98 118a16 16 0 0 1 32 0" stroke="#5a54ff" strokeWidth="8" strokeLinecap="round" fill="none" />
      </g>}
      {name === 'activity' && <g>
        <rect x="52" y="22" width="96" height="104" rx="18" fill="#fff" stroke="#12111a" strokeOpacity=".15" strokeWidth="3" />
        {t('M70 52h60', '#e6e5fb', 10)}{t('M70 74h44', '#f5ebd0', 10)}{t('M70 96h56', '#d8ede4', 10)}
        <circle cx="146" cy="34" r="18" fill="#3a33f0" stroke="#fff" strokeWidth="5" /><path d="M139 34l5 5 9-10" stroke="#fff" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>}
      {name === 'earnings' && <g>
        {h('M28 100c40-60 104-60 144 0')}{t('M28 100c40-60 104-60 144 0', '#0f9b76', 16)}
        <circle cx="100" cy="64" r="30" fill="#e3a008" stroke="#fff" strokeWidth="6" /><circle cx="100" cy="64" r="19" fill="none" stroke="#fff" strokeWidth="4" strokeDasharray="2 8" strokeLinecap="round" />
        <path d="M70 112h60" stroke="#3a33f0" strokeWidth="12" strokeLinecap="round" />
      </g>}
      {name === 'error' && <g>
        {h('M30 40c40 20 100 40 140 20')}{t('M30 40c40 20 100 40 140 20', '#c8503f', 14)}
        {h('M30 90c40-20 100-20 140 6')}{t('M30 90c40-20 100-20 140 6', '#3a33f0', 14, .9)}
        <path d="M92 52l16 16M108 52 92 68" stroke="#fff" strokeWidth="7" strokeLinecap="round" /><circle cx="100" cy="60" r="22" fill="none" stroke="#fff" strokeWidth="5" />
      </g>}
      {name === 'pending' && <g>
        {[34, 60, 86].map((y, i) => <g key={y}>{h(`M24 ${y}h152`, 12)}{t(`M24 ${y}h152`, ['#3a33f0', '#e3a008', '#0f9b76'][i], 12)}</g>)}
        <rect x="84" y="22" width="32" height="76" rx="16" fill="#fff" stroke="#12111a" strokeOpacity=".2" strokeWidth="4"><animate attributeName="x" values="30;138;30" dur="2.8s" repeatCount="indefinite" calcMode="spline" keySplines=".4 0 .2 1;.4 0 .2 1" /></rect>
      </g>}
      {name === 'success' && <g>
        {h('M26 70h148')}{t('M26 70h148', '#e3a008', 16)}
        <circle cx="100" cy="64" r="38" fill="#0f9b76" stroke="#fff" strokeWidth="6" /><path d="M82 64l13 13 25-28" stroke="#fff" strokeWidth="9" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>}
      {name === 'search' && <g>
        {h('M30 96c50-30 90-30 140 0')}{t('M30 96c50-30 90-30 140 0', '#5a54ff', 14)}
        <circle cx="92" cy="58" r="30" fill="#fff" stroke="#3a33f0" strokeWidth="8" /><path d="M114 80l30 30" stroke="#3a33f0" strokeWidth="12" strokeLinecap="round" /><path d="M78 56a14 14 0 0 1 14-14" stroke="#e3a008" strokeWidth="6" strokeLinecap="round" fill="none" />
      </g>}
      {name === 'offline' && <g>
        {h('M26 80h58M116 80h58')}{t('M26 80h58', '#3a33f0', 14)}{t('M116 80h58', '#e3a008', 14)}
        <path d="M90 60l-8 20 14 4-8 22M110 60l8 20-14 4 8 22" stroke="#c8503f" strokeWidth="7" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </g>}
    </svg>
  );
}

/** The signature hero: three threads (organizer, member, provider) that weave through a shared knot. */
export function HeroWeave({focus}: {focus: 'organizer' | 'member' | 'provider'}) {
  const dim = (k: string) => (focus === k ? 1 : 0.38);
  const thread = (d: string, c: string, k: string, delay: number) => (
    <g style={{opacity: dim(k), transition: 'opacity .5s'}}>
      <path d={d} stroke="#12111a" strokeOpacity=".16" strokeWidth="34" strokeLinecap="round" fill="none" />
      <path d={d} stroke={c} strokeWidth="24" strokeLinecap="round" fill="none" pathLength="1" strokeDasharray="1" className="draw" style={{animationDelay: delay + 's'}} />
    </g>
  );
  return (
    <svg viewBox="0 0 400 400" role="img" aria-label="Organizers, members and providers woven together" style={{overflow: 'visible'}}>
      <style>{`.draw{stroke-dashoffset:1;animation:dr 1.4s cubic-bezier(.2,.8,.2,1) forwards}@keyframes dr{to{stroke-dashoffset:0}}.float{animation:fl 6s ease-in-out infinite}@keyframes fl{50%{transform:translateY(-8px)}}@media (prefers-reduced-motion:reduce){.draw{animation:none;stroke-dashoffset:0}.float{animation:none}}`}</style>
      <g className="float">
        {thread('M30 70C140 40 170 190 200 200S300 330 370 320', '#3a33f0', 'provider', 0)}
        {thread('M30 330C130 350 170 220 200 200S290 60 370 80', '#e3a008', 'organizer', .15)}
        {thread('M200 20C230 110 160 160 200 200S170 290 200 380', '#0f9b76', 'member', .3)}
        <g style={{opacity: 1}}>
          <circle cx="200" cy="200" r="44" fill="#fff" stroke="#12111a" strokeOpacity=".14" strokeWidth="5" />
          <g transform="translate(176 176) scale(1.6)"><Mark size={30} /></g>
        </g>
        <g fontFamily="Figtree Variable, system-ui" fontWeight="800" fontSize="15" fill="#12111a">
          <g transform="translate(18 40)"><rect rx="14" width="118" height="34" fill="#fff" stroke="#12111a" strokeOpacity=".12" /><circle cx="18" cy="17" r="6" fill="#3a33f0" /><text x="32" y="22">Provider paid</text></g>
          <g transform="translate(250 38)"><rect rx="14" width="130" height="34" fill="#fff" stroke="#12111a" strokeOpacity=".12" /><circle cx="18" cy="17" r="6" fill="#e3a008" /><text x="32" y="22">Community funds</text></g>
          <g transform="translate(262 352)"><rect rx="14" width="120" height="34" fill="#fff" stroke="#12111a" strokeOpacity=".12" /><circle cx="18" cy="17" r="6" fill="#0f9b76" /><text x="32" y="22">Member earns</text></g>
        </g>
      </g>
    </svg>
  );
}
