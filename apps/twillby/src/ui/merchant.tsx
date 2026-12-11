import React, {useEffect, useRef, useState} from 'react';
import {api} from '../api.js';
import {Icon} from './art.js';
import {Button, money as moneyIn, useApp, useAction} from './core.js';
import {AssetNote, useAssets} from './assets.js';
import {Qr, Ring, confirmLink, joinLink} from './passes.js';

/** One benefit programme as the business sees it. `confirmationMode` says who confirms activity: the business itself, or its own product. */
export type Cycle = {settlementAssetId?: string; awardUnits?: string; id: string; integrationId: string; activity: string; threshold: number; maxAwards: number; closesAt: string; redeemBy: string; awardShannons: string; name?: string; label?: string; closedAt?: string | null; revokedAt?: string | null; unlocked?: number; participants?: number; redeemed?: number; reserved?: string; spent?: string; confirmationMode?: 'merchant' | 'integration'; secret?: string};

export const cap = (t: string) => t.replace(/[._:-]+/g, ' ').replace(/^./, m => m.toUpperCase());
export const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, {month: 'short', day: 'numeric'});

/** Where a programme is in its life: earning (customers can still progress), redeeming (earning is over, unlocked benefits are still usable), ended. */
export function phaseOf(c: Cycle): 'earning' | 'redeeming' | 'ended' | 'stopped' {
  const now = Date.now();
  if (c.revokedAt) return 'stopped';
  if (Date.parse(c.redeemBy) <= now) return 'ended';
  if (c.closedAt || Date.parse(c.closesAt) <= now) return 'redeeming';
  return 'earning';
}
const PHASE = {earning: ['Open', 'mint'], redeeming: ['Closed to new progress', 'sun'], ended: ['Ended', ''], stopped: ['Stopped', 'rose']} as const;

export const friendlyConfirm = (message: string) => ({
  'Incentive cycle unavailable': 'That pass does not belong to this programme, or the programme is no longer open. Check which programme is selected.',
  'Incentive event conflict': 'That receipt or order number already counted for a different customer.',
  'Invalid activation input': 'That is not a valid pass code. Scan the customer’s code again, or paste it.',
} as Record<string, string>)[message] ?? 'That did not go through. Try again.';

const PASS = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/ig;
/** Accept what a customer might hand over: the scanned link, or just the pass code. */
export function readPass(text: string): {pass: string; cycle?: string} | null {
  const t = text.trim();
  try { const u = new URL(t); const pass = u.searchParams.get('pass'), cycle = u.searchParams.get('cycle'); if (pass && /^[0-9a-f-]{36}$/i.test(pass)) return {pass: pass.toLowerCase(), cycle: cycle?.toLowerCase()}; } catch { /* not a link */ }
  const ids = t.match(PASS);
  return ids ? {pass: ids[ids.length - 1].toLowerCase()} : null;
}

/** Camera scan. Uses the browser's own detector when it has one and otherwise a small decoder, so it works on desktop too. */
function Scanner({onCode, onClose}: {onCode: (t: string) => void; onClose: () => void}) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let stop = false, stream: MediaStream | undefined;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'environment'}});
        const el = video.current!; el.srcObject = stream; await el.play();
        const BD = (window as unknown as {BarcodeDetector?: new (o: {formats: string[]}) => {detect: (v: HTMLVideoElement) => Promise<{rawValue: string}[]>}}).BarcodeDetector;
        const detector = BD ? new BD({formats: ['qr_code']}) : null;
        const decode = detector ? null : await import('jsqr').then((m: any) => (m.default?.default ?? m.default ?? m) as (d: Uint8ClampedArray, w: number, h: number) => {data: string} | null);
        const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', {willReadFrequently: true})!;
        const tick = async () => {
          if (stop) return;
          try {
            let text = '';
            if (detector) text = (await detector.detect(el))[0]?.rawValue ?? '';
            else if (el.videoWidth) { canvas.width = el.videoWidth; canvas.height = el.videoHeight; ctx.drawImage(el, 0, 0); const img = ctx.getImageData(0, 0, canvas.width, canvas.height); text = decode!(img.data, img.width, img.height)?.data ?? ''; }
            if (text) { onCode(text); return; }
          } catch { /* keep scanning */ }
          setTimeout(tick, 200);
        };
        void tick();
      } catch { setError('The camera is not available. Allow camera access for this page, or paste the code instead.'); }
    })();
    return () => { stop = true; stream?.getTracks().forEach(t => t.stop()); };
  }, []);
  return <div className="scan">
    {error ? <p className="notice warn" role="alert"><Icon name="alert" size={20} /><span>{error}</span></p> : <video ref={video} muted playsInline aria-label="Camera view for scanning a customer's pass" />}
    <div><Button tone="line" small type="button" onClick={onClose}>Close camera</Button></div>
  </div>;
}

const refId = () => 'visit-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
type EventStatus = 'counted' | 'duplicate' | 'closed' | 'complete';
type Done = {at: number; cycle: string; pass: string; progress: number; threshold: number; state: string; status: EventStatus; replay: boolean};
/** What the server decided about this confirmation, in the owner's words. `counted` is the only one that moved progress. */
const OUTCOME: Record<EventStatus, (d: Done) => [title: string, text: string, ok: boolean]> = {
  counted: d => d.state === 'unlocked' ? ['Unlocked.', 'This customer reached ' + d.threshold + ' and can now use their benefit.', true] : ['Confirmed.', 'Pass ending ' + d.pass.slice(-4) + ' is at ' + d.progress + ' of ' + d.threshold + '.', true],
  duplicate: d => ['Already counted.', (d.replay ? 'You sent this exact confirmation before' : 'That receipt or order number was already used on this pass') + ', so nothing was added. The pass is at ' + d.progress + ' of ' + d.threshold + '.', false],
  closed: d => ['Not counted: this benefit is closed to new progress.', 'The pass stays at ' + d.progress + ' of ' + d.threshold + '. Customers who unlocked can still use theirs.', false],
  complete: d => ['Not counted: this customer already has everything.', 'Their pass is complete at ' + d.threshold + ' of ' + d.threshold + '. They can use their benefit now.', false],
};

/** The quick path: scan or paste a customer's pass, confirm, and be ready for the next one. */
export function ConfirmPanel({cycles, start, onClose}: {cycles: Cycle[]; start?: {cycle?: string; pass?: string}; onClose: () => void}) {
  const {run} = useApp();
  // The list of programmes can arrive after a scanned link opens this panel, so the choice is resolved on every render rather than frozen at the first.
  const [chosen, setCycleId] = useState(start?.cycle ?? '');
  const cycleId = cycles.some(c => c.id === chosen) ? chosen : cycles[0]?.id ?? '';
  const [pass, setPass] = useState(start?.pass ?? '');
  const [ref, setRef] = useState('');
  const [scan, setScan] = useState(false);
  const [done, setDone] = useState<Done[]>([]);
  const [error, setError] = useState('');
  const [busy, act] = useAction(run);
  const input = useRef<HTMLInputElement>(null);
  const pendingVisit = useRef<{cycleId: string; passId: string; reference: string} | null>(null);
  const cycle = cycles.find(c => c.id === cycleId);
  const parsed = readPass(pass);
  const take = (text: string) => { const r = readPass(text); setScan(false); if (!r) { setError('That code is not a Twillby pass.'); return; } setError(''); setPass(r.pass); if (r.cycle && cycles.some(c => c.id === r.cycle)) setCycleId(r.cycle); };
  const submit = () => act(async () => {
    setError('');
    if (!parsed || !cycle) return;
    if (parsed.cycle && parsed.cycle !== cycle.id) { setError('This pass belongs to another programme.'); return; }
    const pending = pendingVisit.current;
    const reference = ref.trim() || (pending?.cycleId === cycle.id && pending.passId === parsed.pass ? pending.reference : refId());
    pendingVisit.current = {cycleId: cycle.id, passId: parsed.pass, reference};
    try {
      const r = await api<{progress: number; threshold: number; state: string; eventStatus: EventStatus; alreadyCounted: boolean}>('/commerce/merchant-benefits/' + cycle.id + '/confirm', 'POST', {passId: parsed.pass, reference});
      setDone(d => [{at: Date.now(), cycle: cycle.id, pass: parsed.pass, progress: r.progress, threshold: r.threshold, state: r.state, status: r.eventStatus, replay: r.alreadyCounted}, ...d].slice(0, 6));
      pendingVisit.current = null;
      setPass(''); setRef(''); input.current?.focus();
    } catch (e) { setError(friendlyConfirm((e as Error).message)); }
  });
  const last = done[0];
  return <section className="mcard" aria-label="Confirm a visit">
    <div className="mcard-h"><div className="grow"><h3>Confirm a visit</h3><p className="muted small" style={{margin: 0}}>Scan the customer’s pass, or paste their code. Their progress goes up by one.</p></div><Button tone="line" small onClick={onClose}>Done</Button></div>
    {last && (() => { const [title, text, ok] = OUTCOME[last.status](last); return <div className={'confirm-ok' + (ok ? '' : ' dup')} role="status" aria-live="polite"><Icon name={ok ? 'check' : 'alert'} size={22} /><span><b>{title}</b> {text}</span></div>; })()}
    <form className="confirm-box" onSubmit={e => { e.preventDefault(); void submit(); }}>
      {cycles.length > 1 && <label className="field">Programme<select value={cycleId} onChange={e => setCycleId(e.target.value)}>{cycles.map(c => <option key={c.id} value={c.id}>{c.label ?? c.activity}</option>)}</select></label>}
      <label className="field">Customer’s pass
        <span className="row" style={{gap: 8}}><input ref={input} value={pass} onChange={e => { const text = e.target.value; if (readPass(text)) take(text); else { setPass(text); setError(''); } }} placeholder="Paste code or link" autoComplete="off" spellCheck={false} aria-invalid={!!pass && !parsed} style={{flex: 1}} />
          <Button tone="soft" type="button" onClick={() => setScan(s => !s)}><Icon name="explore" size={18} fill={false} />Scan</Button></span></label>
      {scan && <Scanner onCode={take} onClose={() => setScan(false)} />}
      <details className="more"><summary>Receipt or order number</summary>
        <label className="field">Optional<input value={ref} onChange={e => setRef(e.target.value)} maxLength={128} placeholder="Leave empty for a new visit" /><small>Use your receipt or order number to make sure one purchase never counts twice. The same number counts once, even for retries.</small></label></details>
      {error && <p className="notice bad" role="alert"><Icon name="alert" size={18} /><span>{error}</span></p>}
      <div><Button tone="primary" busy={busy} disabled={!parsed || !cycle}>Confirm</Button></div>
    </form>
    {done.length > 1 && <div className="list" aria-label="Recent confirmations">{done.slice(1).map(d => <div className="item" key={d.at}><span className="grow">Pass ending {d.pass.slice(-4)}</span><small>{d.status !== 'counted' ? 'Not counted · ' : ''}{d.progress} of {d.threshold}{d.state === 'unlocked' ? ' · unlocked' : ''}</small></div>)}</div>}
  </section>;
}

/** The link and QR customers use to join. They create a free account, which keeps their pass. */
export function SharePanel({cycle, business, onClose}: {cycle: Cycle; business: string; onClose: () => void}) {
  const assets = useAssets(), money = (v: string) => moneyIn(v, assets.get(cycle.settlementAssetId));
  const {toast} = useApp();
  const link = joinLink(cycle.id);
  const label = cycle.label ?? cycle.activity.replace(/[._:-]+/g, ' ');
  return <section className="mcard" aria-label="Share this benefit">
    <div className="mcard-h"><div className="grow"><h3>Invite customers</h3><p className="muted small" style={{margin: 0}}>Show the code at your counter, or send the link. Customers create a free account, which keeps their pass. They do not need a wallet.</p></div><Button tone="line" small onClick={onClose}>Done</Button></div>
    <div className="poster"><span className="eyebrow">{business}</span><h3>{label}</h3><p style={{margin: 0}}>{cycle.threshold === 1 ? 'Do it once' : 'Do it ' + cycle.threshold + ' times'} and unlock help worth up to {money(cycle.awardShannons)}, paid for by {business}.</p><Qr text={link} label={'Join ' + business + ' benefit'} /><small>Scan to join · until {when(cycle.closesAt)}</small></div>
    <div className="row wrap" style={{gap: 8}}>
      <Button tone="primary" small onClick={() => void navigator.clipboard.writeText(link).then(() => toast('Link copied'), () => toast('Copy failed. Select the link instead.', 'bad'))}><Icon name="copy" size={16} fill={false} />Copy link</Button>
      <Button tone="line" small onClick={() => window.print()}>Print poster</Button></div>
    <code style={{wordBreak: 'break-all', fontSize: '.8rem'}}>{link}</code>
  </section>;
}

/** How a programme is doing, in numbers a business owner reads at a glance. */
export function CycleCard({c, business, onConfirm, onShare, onClose, onRepeat, onCode, onPasses, busy}: {c: Cycle; business: string; onConfirm: () => void; onShare: () => void; onClose: () => void; onRepeat: () => void; onCode: () => void; onPasses: () => void; busy?: boolean}) {
  const assets = useAssets(), money = (v: string) => moneyIn(v, assets.get(c.settlementAssetId));
  const phase = phaseOf(c), [tag, tone] = PHASE[phase], merchant = c.confirmationMode === 'merchant';
  const used = c.unlocked ?? 0, pct = Math.round(used / Math.max(1, c.maxAwards) * 100);
  return <article className="mcard" aria-label={c.label ?? c.activity}>
    <div className="mcard-h"><div className="grow"><h3>{cap(c.label ?? c.activity)}</h3>
      <p className="muted small" style={{margin: 0}}>{c.threshold === 1 ? 'Once' : c.threshold + ' times'} unlocks up to {money((c.awardUnits ?? c.awardShannons))} · {merchant ? 'You confirm' : 'Your product confirms'} · earn until {when(c.closesAt)} · use until {when(c.redeemBy)}</p></div>
      <span className={'tag ' + tone}>{tag}</span></div>
    <div className="mstats">
      <div><b>{c.participants ?? 0}</b><small>customers started</small></div>
      <div><b>{used} of {c.maxAwards}</b><small>unlocked</small></div>
      <div><b>{c.redeemed ?? 0}</b><small>used their benefit</small></div>
      <div><b className="num">{money(c.spent ?? '0')}</b><small>spent{BigInt(c.reserved ?? '0') > 0n ? ' · ' + money(c.reserved!) + ' in use' : ''}</small></div>
    </div>
    <div className="mbar" role="img" aria-label={used + ' of ' + c.maxAwards + ' places unlocked'}><i style={{width: pct + '%'}} /></div>
    <div className="row wrap" style={{gap: 8}}>
      {phase === 'earning' && merchant && <Button tone="primary" small onClick={onConfirm}>Confirm a visit</Button>}
      {phase === 'earning' && merchant && <Button tone="soft" small onClick={onShare}>Invite customers</Button>}
      {!merchant && !c.revokedAt && phase !== 'ended' && <Button tone="soft" small onClick={onCode}>Connection code</Button>}
      {merchant && (c.participants ?? 0) > 0 && <Button tone="line" small onClick={onPasses}>Customers ({c.participants})</Button>}
      {phase === 'earning' && <Button tone="line" small busy={busy} onClick={onClose}>Close to new progress</Button>}
      {(phase === 'redeeming' || phase === 'ended') && <Button tone="line" small onClick={onRepeat}>Run it again</Button>}
    </div>
    {phase === 'redeeming' && <p className="muted small" style={{margin: 0}}>Nobody can add progress now. Customers who unlocked can still use their benefit until {when(c.redeemBy)}; unused places have been released.</p>}
  </article>;
}

/** What the customer's pass will look like, so the business sees the other side of what it sets up. */
export function PassPreview({business, label, count, limit, until, assetId}: {business: string; label: string; count: number; limit: string; until: string; assetId?: string}) {
  const assets = useAssets(), money = (v: string) => moneyIn(v, assets.get(assetId));
  const total = Number.isInteger(count) && count > 0 ? count : 3, done = Math.min(total - 1, total > 1 ? 1 : 0);
  return <aside className="demo" aria-label="How it looks to your customer"><div className="demo-h"><span className="eyebrow">Your customer sees</span><span className="tag faint">No money moves</span></div>
    <div className="pass-hero" style={{padding: '20px 14px'}}><span className="eyebrow">{business}</span><b style={{fontFamily: 'var(--display)', fontSize: '1.25rem'}}>{label || 'Your activity'}</b>
      <Ring done={done} total={total} state="earning" />
      <p className="pass-line" style={{margin: 0}}>{total - done} more {total - done === 1 ? 'time' : 'times'} to unlock help worth up to {limit ? money(limit) : '…'}.</p>
      <p className="tiny muted" style={{margin: 0}}>Use it until {when(until + 'T12:00:00')}. They pay nothing.</p></div></aside>;
}

type Holder = {passId: string; joinedAt: string; progress: number; unlocked: boolean};
/** Every pass on one programme, as the business sees it: an opaque ending, when they joined and how far along. No contact details are ever shown. */
export function PassList({programmeId, cycle, onConfirm, onClose}: {programmeId: string; cycle: Cycle; onConfirm: (passId: string) => void; onClose: () => void}) {
  const base = '/commerce/programmes/' + programmeId + '/activation/incentive-cycles/' + cycle.id + '/passes';
  const [rows, setRows] = useState<Holder[]>([]), [next, setNext] = useState<string | null>(null), [loaded, setLoaded] = useState(false), [failed, setFailed] = useState(false), [busy, setBusy] = useState(false), [threshold, setThreshold] = useState(cycle.threshold);
  const more = async (reset = false) => {
    setBusy(true);
    try { const r = await api<{threshold: number; items: Holder[]; nextCursor: string | null}>(base + (!reset && next ? '?after=' + next : '')); setRows(x => reset ? r.items : [...x, ...r.items]); setThreshold(r.threshold); setNext(r.nextCursor); setFailed(false); setLoaded(true); } catch { setFailed(true); } finally { setBusy(false); }
  };
  useEffect(() => { void more(true); }, [cycle.id]);
  const open = phaseOf(cycle) === 'earning' && cycle.confirmationMode === 'merchant';
  return <section className="mcard" aria-label="Customers on this benefit">
    <div className="mcard-h"><div className="grow"><h3>Customers: {cap(cycle.label ?? cycle.activity)}</h3><p className="muted small" style={{margin: 0}}>Each customer is shown by the end of their pass code. You never see their contact details.</p></div><Button tone="line" small onClick={onClose}>Done</Button></div>
    {failed && <p className="notice warn" role="alert"><Icon name="alert" size={20} /><span>The list could not be loaded. <button className="link" onClick={() => void more(!loaded)}>Try again</button></span></p>}
    {!loaded && !failed ? <div className="skel" style={{height: 120}} /> : loaded && rows.length === 0 ? <p className="muted" style={{margin: 0}}>Nobody has joined yet. Invite customers to start.</p> :
      <div className="list" aria-label="Pass holders">{rows.map(r => <div className="item" key={r.passId}><span className="grow"><b>Pass ending {r.passId.slice(-4)}</b><small className="muted" style={{display: 'block'}}>Joined {when(r.joinedAt)}</small></span>
        <span className={'tag ' + (r.unlocked ? 'mint' : '')}>{r.unlocked ? 'Unlocked' : r.progress + ' of ' + threshold}</span>
        {open && !r.unlocked && <Button tone="soft" small onClick={() => onConfirm(r.passId)}>Confirm a visit</Button>}</div>)}</div>}
    {next && <div><Button tone="line" small busy={busy} onClick={() => void more()}>Show more customers</Button></div>}
  </section>;
}

export {confirmLink};
