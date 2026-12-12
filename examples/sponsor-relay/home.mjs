// Presentation for Relay's home page. Verification, payment and handoff logic stay in server.mjs.
const esc = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const WANT = {A: 9, B: 3};
const STAMP = {
  applied: ['Applied', 'ok'], repeat: ['Repeat skipped', 'ok'], stale: ['Old, skipped', 'ok'], ignored: ['Ignored', 'ok'],
  twice: ['Written twice', 'bad'], overwrote: ['Overwrote newer', 'bad'], wrong: ['Not stock', 'bad'], lost: ['Real update lost', 'bad']
};

/** What each delivery did under the chosen policy. A display of the same rules verifyInventory applies. */
export function trace(deliveries, {deduplicate, ordering, eventFilter}) {
  const ledger = new Map(), receipts = new Set(), ids = new Set();
  return deliveries.map(ev => {
    const seenId = ids.has(ev.id); ids.add(ev.id);
    if (eventFilter === 'updates' && ev.type !== 'stock.updated') return 'ignored';
    const key = deduplicate === 'sku' ? ev.sku : ev.id;
    if (deduplicate !== 'none' && receipts.has(key)) return seenId ? 'repeat' : 'lost';
    receipts.add(key);
    const cur = ledger.get(ev.sku);
    if (ordering === 'revision' && (cur?.revision ?? 0) >= ev.revision) return 'stale';
    ledger.set(ev.sku, ev);
    if (ev.type !== 'stock.updated') return 'wrong';
    if (seenId) return 'twice';
    if (cur && cur.revision > ev.revision) return 'overwrote';
    return 'applied';
  });
}

export function stream(deliveries, policy) {
  const marks = policy ? trace(deliveries, policy) : null;
  return `<ol class="stream${marks ? ' ran' : ''}" aria-label="The eight deliveries the store received">${deliveries.map((ev, i) => {
    const [label, tone] = marks ? STAMP[marks[i]] : ['Waiting', 'idle'];
    return `<li class="dl ${tone}" style="--i:${i}"><span class="id">${esc(ev.id)}</span><span class="what">${esc(ev.sku)} <i>→</i> <b>${esc(ev.quantity)}</b></span><span class="rev">rev ${esc(ev.revision)}${ev.type === 'stock.updated' ? '' : ' · metadata'}</span><em class="stamp">${label}</em></li>`;
  }).join('')}</ol>`;
}

export function tiles(r) {
  const tile = (sku, got) => {
    const ran = !!r, ok = ran && got === WANT[sku];
    return `<div class="tile${ran ? (ok ? ' ok' : ' bad') : ''}"><span class="t-name">Product ${sku}</span><strong class="t-num">${ran ? esc(got ?? '–') : '–'}</strong><span class="t-want">${ran && !ok ? `should be <b>${WANT[sku]}</b>` : `${ok ? 'correct' : `should be <b>${WANT[sku]}</b>`}`}</span></div>`;
  };
  return `<div class="tiles" aria-label="Stock the store shows">${tile('A', r?.stockA)}${tile('B', r?.stockB)}</div>`;
}

export function resultsPanel(r) {
  const rows = [['Inventory A', r?.stockA, 9], ['Inventory B', r?.stockB, 3], ['Writes', r?.writes, 3], ['Duplicates caught', r?.duplicates, 2], ['Stale updates skipped', r?.stale, 2], ['Unrelated events ignored', r?.ignored, 1]];
  if (!r) return `<div class="results idle"><p class="state" role="status">Press Replay deliveries.</p></div>`;
  const bad = rows.filter(([, got, exp]) => got !== exp).length, good = r.passed === true;
  return `<div class="results ${good ? 'good' : 'fail'}"><div class="state" role="status"><b>${good ? 'Every check passes. Inventory is correct.' : `Not yet. ${bad} of 6 checks differ from what the retailer needs.`}</b></div><ul class="chips">${rows.map(([name, got, exp]) => `<li class="${got === exp ? 'ok' : 'bad'}"><span class="ic" aria-hidden="true">${got === exp ? '✓' : '✕'}</span>${got === exp ? 'Pass' : 'Needs work'}: ${esc(name)} is ${esc(got ?? 'unset')}${got === exp ? '' : `, expected ${exp}`}</li>`).join('')}</ul></div>`;
}


/** Where the visitor is: replay, fix, get help if needed, done. */
export function flow(r, helping) {
  const good = r?.passed === true;
  const at = good ? 4 : helping ? 2 : r ? 1 : 0;
  const steps = ['See what breaks', 'Fix the handler', 'Ask an expert', 'Verified'];
  return `<ol class="flow" aria-label="Progress">${steps.map((t, i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}${i === 2 ? ' opt' : ''}"${i === at ? ' aria-current="step"' : ''}><span class="dot">${i < at ? '✓' : i + 1}</span><span class="lbl">${t}${i === 2 ? ' <small>optional</small>' : ''}</span></li>`).join('')}</ol>`;
}

export function nextStep(r) {
  if (!r) return '';
  if (r.passed === true) return `<div class="next win"><h2>Safe to launch</h2><p>Stock matches the warehouse. Every delivery did the right thing.</p></div>`;
  return `<div class="next"><h2>Not safe to launch yet</h2><p>Change the handler and replay, or let an expert do it. Relay pays.</p><a class="cta" href="#sponsored-help">Get sponsored expert help</a></div>`;
}

export const homeCss = `
:root{--ink:#14161f;--mute:#6a6f80;--line:#e3e0d8;--bg:#f6f3ec;--night:#14161f;--night2:#1f2330;--accent:#5b4bff;--amber:#ffbf3c;--bad:#e5484d;--ok:#19a974}
*{box-sizing:border-box}
body{background:var(--bg);color:var(--ink);font:16px/1.45 "Segoe UI",system-ui,-apple-system,sans-serif;margin:0}
header{padding:16px max(20px,calc((100vw - 1180px)/2));font-weight:800;font-size:20px;display:flex;align-items:center;gap:10px;letter-spacing:-.02em}
header:before{content:"";width:24px;height:24px;border-radius:8px;background:conic-gradient(from 200deg,var(--accent),#ff6a88,var(--amber),var(--accent))}
.tag{font-weight:600;font-size:12px;margin-left:auto;padding:5px 11px;border-radius:99px;background:#fff;border:1px solid var(--line);color:var(--mute)}
main{max-width:1180px;margin:auto;padding:8px 20px 56px}
h1{font-size:clamp(34px,5vw,60px);line-height:1;letter-spacing:-.045em;margin:.2em 0 .25em;max-width:14ch}
h2{margin:0;font-size:24px;letter-spacing:-.025em}
label,input,button,select{display:block}
input,button,select{padding:12px 14px;border-radius:12px;font:inherit}
input,select{width:100%;border:1.5px solid #cfcabd;background:#fff;color:var(--ink)}
button,.cta{background:var(--accent);color:#fff;border:0;cursor:pointer;font-weight:800;text-decoration:none;display:inline-block;text-align:center;border-radius:12px}
button:hover,.cta:hover{filter:brightness(1.08)}
:focus-visible{outline:3px solid #2b7fd6;outline-offset:2px}
a{color:var(--accent)}code{background:#ece8dc;padding:3px 7px;border-radius:5px}pre{white-space:pre-wrap;overflow-x:auto}
.top{display:flex;justify-content:space-between;align-items:end;gap:20px;flex-wrap:wrap}
.lead{margin:0 0 10px;font-size:18px;color:var(--mute);max-width:34ch}
.stage{background:var(--night);border-radius:26px;padding:22px;margin:20px 0;color:#fff}
.stage-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#a6abc0;font-weight:700}
.stream{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(8,1fr);gap:10px}
.dl{position:relative;display:grid;gap:2px;background:var(--night2);border:1.5px solid #2d3245;border-radius:14px;padding:12px 12px 14px;min-width:0}
.dl .id{font:700 12px ui-monospace,Consolas,monospace;color:#8f95ad}
.dl .what{font-size:15px;color:#cfd3e4}.dl .what b{font-size:28px;color:#fff;letter-spacing:-.03em}.dl .what i{font-style:normal;color:#6f7590}
.dl .rev{font-size:12px;color:#8f95ad}
.stamp{font-style:normal;font-size:12px;font-weight:800;margin-top:8px;padding:4px 8px;border-radius:8px;background:#2a2f42;color:#9aa0b8;justify-self:start}
.dl.ok{border-color:#1f6b52}.dl.ok .stamp{background:#143d33;color:#5fe0b0}
.dl.bad{border-color:var(--bad);background:#2d1c24}.dl.bad .stamp{background:var(--bad);color:#fff}
.stream.ran .dl{animation:pop .45s both;animation-delay:calc(var(--i)*90ms)}
@keyframes pop{from{opacity:0;transform:translateY(10px) scale(.96)}to{opacity:1;transform:none}}
.deck{display:grid;grid-template-columns:auto 1fr;gap:18px;margin-top:20px;align-items:stretch}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.tile{background:var(--night2);border:1.5px solid #2d3245;border-radius:18px;padding:16px 22px;display:grid;align-content:center;min-width:150px}
.t-name{font-size:13px;color:#a6abc0;font-weight:700}
.t-num{font-size:64px;line-height:1;letter-spacing:-.05em}
.t-want{font-size:13px;color:#a6abc0}.t-want b{color:#fff}
.tile.ok{border-color:var(--ok)}.tile.ok .t-num{color:#5fe0b0}
.tile.bad{border-color:var(--bad)}.tile.bad .t-num{color:#ff8b8f}
.controls{display:grid;gap:16px}
.field{font-weight:700;font-size:13px;color:var(--mute);letter-spacing:.02em}
.field select{margin-top:6px;color:var(--ink);font-weight:700;font-size:15px}
.controls button{padding:14px 22px;font-size:16px}
.results{margin-top:16px}
.state{margin:0 0 10px;font-size:15px}.results.good .state{color:#5fe0b0}.results.fail .state{color:#ffb4b6}.results.idle .state{color:#a6abc0}
.chips{list-style:none;margin:0 0 4px;padding:0;display:flex;flex-wrap:wrap;gap:8px}
.chips li{display:flex;gap:8px;align-items:center;padding:7px 12px 7px 8px;border-radius:99px;background:var(--night2);font-size:13.5px;color:#d9dcea}
.chips .ic{width:20px;height:20px;border-radius:50%;display:grid;place-items:center;font-size:11px;font-weight:900;color:#fff}
.chips .ok .ic{background:var(--ok)}.chips .bad .ic{background:var(--bad)}
.results .cta{background:var(--amber);color:#1b1500;padding:12px 20px;margin-top:12px}
.sec{background:#fff;border:1px solid var(--line);border-radius:20px;padding:20px 22px;margin:16px 0}
details.log{margin:12px 0;color:var(--mute)}details.log summary{cursor:pointer;font-weight:700;font-size:14px}
.notice{margin:12px 0;padding:10px 14px;border-radius:12px;background:#fff;border:1px solid var(--line);color:var(--mute);font-size:14px}
#sponsored-help{background:linear-gradient(135deg,#5b4bff,#8d5bff);color:#fff;border:0;border-radius:26px;padding:28px;display:grid;gap:10px}
#sponsored-help h2{color:#fff;font-size:30px;letter-spacing:-.035em}
#sponsored-help p{margin:0;max-width:60ch;color:#ece9ff}
#sponsored-help a{color:#fff;text-decoration:underline}
#sponsored-help .state{background:rgba(255,255,255,.16);padding:8px 12px;border-radius:10px;color:#fff}
#sponsored-help button{background:var(--amber);color:#1b1500;padding:14px 24px;font-size:17px;justify-self:start}
#sponsored-help details.pass{color:#e0dbff}#sponsored-help details.pass summary{cursor:pointer;font-size:14px}
#sponsored-help input{max-width:340px}#sponsored-help small{color:#e0dbff}
details.pass form{margin-top:8px}

.flow{list-style:none;display:flex;gap:0;margin:6px 0 22px;padding:0}
.flow li{flex:1;display:flex;align-items:center;gap:10px;position:relative;color:var(--mute);font-weight:700;font-size:14px}
.flow li:not(:last-child):after{content:"";flex:1;height:2px;background:#d9d4c6;margin:0 12px}
.flow .dot{flex:none;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:#e6e1d3;font-size:13px;color:var(--mute)}
.flow .done .dot{background:var(--ok);color:#fff}.flow .done:not(:last-child):after{background:var(--ok)}
.flow .now{color:var(--ink)}.flow .now .dot{background:var(--accent);color:#fff;box-shadow:0 0 0 5px rgba(91,75,255,.18)}
.flow small{font-weight:500;color:var(--mute);margin-left:4px}.flow .opt .dot{background:transparent;border:2px dashed #c4bead}
.work{display:grid;grid-template-columns:minmax(300px,.8fr) minmax(0,1.9fr);gap:18px;align-items:start}
.handler{background:#fff;border:1px solid var(--line);border-radius:24px;padding:22px;display:grid;gap:16px;position:sticky;top:16px}
.handler h2{font-size:20px}
.handler button{padding:16px;font-size:17px}
.live{background:var(--night);border-radius:26px;padding:22px;color:#fff;min-width:0}
.live .tiles{margin-top:16px}
.live .tile{padding:12px 20px}
.live .t-num{font-size:52px}
.next{margin:18px 0;background:#fff;border:1px solid var(--line);border-radius:24px;padding:22px 26px;display:grid;gap:6px;justify-items:start}
.next h2{font-size:26px;letter-spacing:-.03em}.next p{margin:0;color:var(--mute);max-width:56ch}
.next.win{background:#e7f8ef;border-color:#9fdcbf}.next .cta{background:var(--amber);color:#1b1500;padding:12px 22px;margin-top:10px}
.chips-wrap{margin-top:14px}
@media (max-width:900px){.work{grid-template-columns:1fr}.handler{position:static}.flow .lbl{display:none}.flow .now .lbl{display:inline}.flow li:not(:last-child):after{margin:0 6px}}
@media (max-width:900px){
 .stream{grid-template-columns:repeat(4,1fr)}
 .deck{grid-template-columns:1fr}
 .controls{grid-template-columns:1fr}
}
@media (min-width:901px){.deck{grid-template-columns:minmax(280px,.8fr) minmax(0,1.6fr)}}
@media (max-width:560px){
 main{padding:4px 14px 44px}
 .stream{grid-template-columns:repeat(2,1fr)}
 .stage{padding:16px;border-radius:22px}
 .tag{display:none}
 .t-num{font-size:52px}.tile{min-width:0;padding:14px 16px}
 button,.cta,#sponsored-help button{width:100%}
 .chips li{width:100%}
}
@media (prefers-reduced-motion:reduce){.stream.ran .dl{animation:none}}
`;
