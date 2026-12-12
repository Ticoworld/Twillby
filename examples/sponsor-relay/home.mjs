// Presentation for Relay's home page. Verification, payment and handoff logic stay in server.mjs.
const esc = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const WANT = {A: 9, B: 3};
const PRODUCT = {A: 'Trail Jacket', B: 'Canvas Tote'};
const STAMP = {
  applied: ['Applied', 'ok', 'Stored as the latest count'],
  repeat: ['Skipped', 'ok', 'Already processed'],
  stale: ['Skipped', 'ok', 'Older than what is stored'],
  ignored: ['Ignored', 'ok', 'Not a stock change'],
  twice: ['Duplicate write', 'bad', 'Same delivery applied again'],
  overwrote: ['Wrong order', 'bad', 'Replaced a newer count'],
  wrong: ['Wrong event', 'bad', 'Changed stock from metadata'],
  lost: ['Update lost', 'bad', 'A real update was skipped']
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

const art = {
  A: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M16 8l8 4 8-4 10 8-5 8-5-3v21H16V21l-5 3-5-8z" fill="#ff7a59"/><path d="M24 12v28" stroke="#fff" stroke-opacity=".7" stroke-width="2"/></svg>',
  B: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M17 20v-4a7 7 0 0114 0v4" fill="none" stroke="#3b5bdb" stroke-width="3" stroke-linecap="round"/><path d="M10 20h28l-2 20H12z" fill="#4c6ef5"/></svg>'
};

export function products(r) {
  const card = (sku, got) => {
    const ran = !!r, want = WANT[sku], ok = ran && got === want, d = ran && Number.isFinite(got) ? got - want : null;
    return `<div class="prod${ran ? (ok ? ' ok' : ' bad') : ''}"><span class="thumb">${art[sku]}</span><div class="pname"><b>${PRODUCT[sku]}</b><small>SKU ${sku} · warehouse has ${want}</small></div><div class="pnum"><strong>${ran ? esc(got ?? '–') : '–'}</strong><small>${!ran ? 'shown in store' : ok ? 'in sync' : d === null ? 'no stock shown' : `${d > 0 ? '+' : '−'}${Math.abs(d)} off`}</small></div></div>`;
  };
  return `<div class="prods" aria-label="Stock the store shows">${card('A', r?.stockA)}${card('B', r?.stockB)}</div>`;
}

export function stream(deliveries, policy) {
  const marks = policy ? trace(deliveries, policy) : null;
  return `<ol class="log${marks ? ' ran' : ''}" aria-label="The eight deliveries the store received"><li class="lh" aria-hidden="true"><span>Delivery</span><span>Product</span><span>Update</span><span>Result</span></li>${deliveries.map((ev, i) => {
    const [label, tone, why] = marks ? STAMP[marks[i]] : ['Pending', 'idle', ''];
    return `<li class="row ${tone}" style="--i:${i}"><span class="c-id"><b>${esc(ev.id)}</b><small>${ev.type === 'stock.updated' ? 'stock.updated' : 'stock.metadata'}</small></span><span class="c-prod">${PRODUCT[ev.sku]}</span><span class="c-upd">${ev.type === 'stock.updated' ? `Set to <b>${esc(ev.quantity)}</b>` : 'Note <b>' + esc(ev.quantity) + '</b>'}<small>revision ${esc(ev.revision)}</small></span><span class="c-res"><em class="chip">${label}</em><small>${esc(why)}</small></span></li>`;
  }).join('')}</ol>`;
}

export function checks(r) {
  const rows = [['Inventory A', r?.stockA, 9], ['Inventory B', r?.stockB, 3], ['Writes', r?.writes, 3], ['Duplicates caught', r?.duplicates, 2], ['Stale updates skipped', r?.stale, 2], ['Unrelated events ignored', r?.ignored, 1]];
  if (!r) return `<div class="card checks idle"><h3>Launch checks</h3><p class="state" role="status">Press Replay deliveries.</p></div>`;
  const bad = rows.filter(([, got, exp]) => got !== exp).length, good = r.passed === true;
  return `<div class="card checks ${good ? 'good' : 'fail'}"><h3>Launch checks <span class="count">${6 - bad} of 6</span></h3><div class="state" role="status"><b>${good ? 'Every check passes. Inventory is correct.' : `Not yet. ${bad} of 6 checks differ from what the retailer needs.`}</b></div><ul>${rows.map(([name, got, exp]) => `<li class="${got === exp ? 'ok' : 'bad'}"><span class="ic" aria-hidden="true">${got === exp ? '✓' : '✕'}</span>${got === exp ? 'Pass' : 'Needs work'}: ${esc(name)} is ${esc(got ?? 'unset')}${got === exp ? '' : `, expected ${exp}`}</li>`).join('')}</ul></div>`;
}

/** Where the visitor is. */
export function flow(r, helping) {
  const good = r?.passed === true;
  const at = good ? 3 : r ? 1 : 0;
  const steps = ['Replay last night', 'Fix the handler', 'Go live'];
  return `<ol class="flow" aria-label="Progress">${steps.map((t, i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}"${i === at ? ' aria-current="step"' : ''}><span class="dot">${i < at ? '✓' : i + 1}</span>${t}</li>`).join('')}</ol>`;
}

export function livePill(r) {
  return r?.passed === true ? '<span class="pill go">Ready to go live</span>' : '<span class="pill hold">Live sync is off</span>';
}

export function helpNudge(r) {
  if (!r || r.passed === true) return '';
  return `<div class="nudge"><b>Stuck?</b><p>An independent expert can walk you through it. Relay covers the cost.</p><a class="btn" href="#sponsored-help">Get expert help</a></div>`;
}

export const homeCss = `
:root{--ink:#0f1419;--mute:#657080;--line:#e6e8ee;--bg:#f5f6f9;--side:#0f1419;--brand:#ff5a36;--act:#111827;--bad:#d92d3a;--badbg:#fdecee;--ok:#12805c;--okbg:#e7f6ef;--warn:#b7791f;--warnbg:#fff4de}
*{box-sizing:border-box}
body{background:var(--bg);color:var(--ink);font:15px/1.45 "Segoe UI",system-ui,-apple-system,sans-serif;margin:0}
.app{display:grid;grid-template-columns:236px minmax(0,1fr);min-height:100vh}
aside{background:var(--side);color:#c9d0db;padding:18px 14px;display:flex;flex-direction:column;gap:20px;position:sticky;top:0;height:100vh}
.brand{display:flex;align-items:center;gap:10px;color:#fff;font-weight:800;font-size:19px;letter-spacing:-.02em;padding:2px 8px}
.brand i{width:26px;height:26px;border-radius:8px;background:var(--brand);display:grid;place-items:center;font-style:normal;font-size:15px;color:#fff}
.store{display:flex;align-items:center;gap:10px;padding:10px;border-radius:12px;background:#1a2129;font-size:13px}
.store b{display:block;color:#fff;font-size:14px}.store small{color:#8a95a5}
.av{width:30px;height:30px;border-radius:8px;background:#2c3b4d;display:grid;place-items:center;color:#fff;font-weight:700}
nav.side{display:grid;gap:2px}
nav.side span{display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:9px;font-weight:600;font-size:14px;color:#9aa5b5}
nav.side span:before{content:"";width:16px;height:16px;border-radius:5px;background:#2a3441}
nav.side .on{background:#1f2832;color:#fff}nav.side .on:before{background:var(--brand)}
.demo{margin-top:auto;font-size:12px;color:#8a95a5;border-top:1px solid #222c37;padding:12px 8px 0}
.pane{min-width:0}
.topbar{display:flex;align-items:center;gap:14px;padding:14px 28px;background:#fff;border-bottom:1px solid var(--line);position:sticky;top:0;z-index:5}
.crumb{color:var(--mute);font-size:14px}.crumb b{color:var(--ink)}
.pill{margin-left:auto;font-size:13px;font-weight:700;padding:6px 12px;border-radius:99px}
.pill:before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:8px;background:currentColor}
.pill.hold{background:var(--warnbg);color:var(--warn)}.pill.go{background:var(--okbg);color:var(--ok)}
main{padding:26px 28px 64px;max-width:1240px}
h1{font-size:30px;line-height:1.1;letter-spacing:-.03em;margin:0 0 4px}
h2{margin:0;font-size:20px;letter-spacing:-.02em}h3{margin:0;font-size:15px}
.sub{margin:0 0 18px;color:var(--mute)}
label,input,button,select{display:block}
input,button,select{padding:10px 12px;border-radius:10px;font:inherit}
input,select{width:100%;border:1px solid #cfd5df;background:#fff;color:var(--ink)}
button,.btn{background:var(--act);color:#fff;border:0;cursor:pointer;font-weight:700;text-decoration:none;display:inline-block;text-align:center;border-radius:10px;padding:11px 16px}
button:hover,.btn:hover{filter:brightness(1.25)}
:focus-visible{outline:3px solid #2b7fd6;outline-offset:2px}
a{color:#2f5be0}code{background:#eef0f4;padding:3px 7px;border-radius:5px}pre{white-space:pre-wrap;overflow-x:auto}
.flow{list-style:none;display:flex;gap:8px;margin:0 0 18px;padding:0;flex-wrap:wrap}
.flow li{display:flex;align-items:center;gap:8px;padding:6px 12px 6px 6px;border-radius:99px;background:#fff;border:1px solid var(--line);font-weight:600;font-size:13.5px;color:var(--mute)}
.flow .dot{width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:#eceff4;font-size:12px}
.flow .done{color:var(--ok)}.flow .done .dot{background:var(--ok);color:#fff}
.flow .now{color:var(--ink);border-color:#c5ccd8}.flow .now .dot{background:var(--ink);color:#fff}
.work{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:20px;align-items:start}
.card,section.card{background:#fff;border:1px solid var(--line);border-radius:16px;padding:18px}
.prods{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:14px}
.prod{display:flex;align-items:center;gap:14px;background:#fff;border:1px solid var(--line);border-radius:16px;padding:14px 16px}
.prod.bad{border-color:#f2b8bd;background:#fffafa}.prod.ok{border-color:#b6e2d1}
.thumb{width:52px;height:52px;border-radius:13px;background:#f1f3f7;display:grid;place-items:center;flex:none}.thumb svg{width:34px;height:34px}
.pname{flex:1;min-width:0}.pname b{display:block}.pname small,.pnum small{color:var(--mute);font-size:12.5px}
.pnum{text-align:right}.pnum strong{display:block;font-size:32px;line-height:1;letter-spacing:-.04em}
.prod.bad .pnum strong{color:var(--bad)}.prod.ok .pnum strong{color:var(--ok)}
.log{list-style:none;margin:0;padding:0;background:#fff;border:1px solid var(--line);border-radius:16px;overflow:hidden}
.log li{display:grid;grid-template-columns:1.1fr 1.2fr 1.1fr 1.7fr;gap:12px;align-items:center;padding:12px 18px;border-top:1px solid #eef0f4}
.log .lh{border-top:0;background:#fafbfc;font-size:12px;font-weight:700;color:var(--mute);letter-spacing:.04em;text-transform:uppercase;padding:10px 18px}
.log small{display:block;color:var(--mute);font-size:12.5px}
.c-id b{font:700 13.5px ui-monospace,Consolas,monospace}
.chip{font-style:normal;font-weight:700;font-size:12.5px;padding:3px 9px;border-radius:99px;background:#eceff4;color:var(--mute);display:inline-block;margin-bottom:2px}
.row.ok .chip{background:var(--okbg);color:var(--ok)}.row.bad .chip{background:var(--badbg);color:var(--bad)}
.row.bad{background:#fffbfb}
.log.ran .row{animation:rise .4s both;animation-delay:calc(var(--i)*80ms)}
@keyframes rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.side-col{display:grid;gap:14px;position:sticky;top:76px}
.handler{display:grid;gap:14px}.handler h3{font-size:16px}
.field{font-weight:600;font-size:13px;color:var(--mute)}.field select{margin-top:5px;color:var(--ink);font-weight:600}
.handler button{padding:13px}
.checks .count{float:right;font-weight:600;color:var(--mute);font-size:13px}
.checks .state{margin:10px 0;padding:9px 12px;border-radius:10px;font-size:13.5px}
.checks.good .state{background:var(--okbg);color:var(--ok)}.checks.fail .state{background:var(--badbg);color:#8d1d27}
.checks.idle .state{padding:0;margin:8px 0 0;color:var(--mute);font-weight:400}
.checks ul{list-style:none;margin:0;padding:0;display:grid;gap:6px;font-size:13.5px}
.checks li{display:flex;gap:9px;align-items:flex-start}
.checks .ic{flex:none;width:18px;height:18px;border-radius:50%;display:grid;place-items:center;font-size:10px;font-weight:900;color:#fff;margin-top:1px}
.checks .ok .ic{background:var(--ok)}.checks .bad .ic{background:var(--bad)}
.nudge{background:#fff7f4;border:1px solid #ffd2c7;border-radius:16px;padding:16px}
.nudge b{font-size:15px}.nudge p{margin:4px 0 12px;color:#6b4a42;font-size:13.5px}.nudge .btn{background:var(--brand);width:100%}
details.logdoc{margin:14px 0;color:var(--mute)}details.logdoc summary{cursor:pointer;font-weight:600;font-size:13.5px}
.notice{margin:0 0 14px;padding:10px 14px;border-radius:12px;background:#fff;border:1px solid var(--line);color:var(--mute);font-size:14px}
section{margin:20px 0}
#sponsored-help{background:#fff;border:1px solid var(--line);border-left:5px solid var(--brand);border-radius:16px;padding:22px 24px;display:grid;gap:10px}
#sponsored-help h2{font-size:22px}
#sponsored-help p{margin:0;max-width:62ch;color:var(--mute)}
#sponsored-help .state{background:var(--okbg);color:var(--ok);padding:8px 12px;border-radius:10px}
#sponsored-help button{background:var(--brand);padding:13px 22px;font-size:16px;justify-self:start}
#sponsored-help details.pass{color:var(--mute)}#sponsored-help details.pass summary{cursor:pointer;font-size:14px}
#sponsored-help input{max-width:340px}details.pass form{margin-top:8px}
#sponsored-help small{color:var(--mute)}
section dl{display:grid;grid-template-columns:auto 1fr;gap:6px 16px}
@media (max-width:1100px){.work{display:flex;flex-direction:column;gap:14px}.main-col,.side-col{display:contents}.prods{order:1;margin:0}.handler{order:2}.checks{order:3}.nudge{order:4}.log{order:5}}
@media (max-width:860px){
 .app{grid-template-columns:1fr}
 aside{position:static;height:auto;flex-direction:row;align-items:center;padding:10px 14px;gap:12px}
 aside .store,aside nav.side,aside .demo{display:none}
 .topbar{top:0;padding:10px 16px}.crumb{display:none}
 main{padding:18px 14px 48px}
 h1{font-size:26px}
 .prods{grid-template-columns:1fr}
 .log li{grid-template-columns:1fr 1fr;gap:4px 12px;padding:12px 14px}
 .log .lh{display:none}.c-res{grid-column:1/-1}
 .c-prod{text-align:right;color:var(--mute)}
 button,.btn{width:100%}
}
@media (prefers-reduced-motion:reduce){.log.ran .row{animation:none}}
`;
