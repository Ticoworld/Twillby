// The replay theatre: warehouse truth beside the storefront, a scrubbable delivery timeline, and a live preview.
// The step functions below are pure and self-contained so the very same source runs on the server and in the browser.
export const esc = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/** Inventory replay (public sandbox). Returns one step per delivery with the storefront shelf after it. */
export function replaySteps(deliveries, policy) {
  const ledger = new Map(), receipts = new Set(), ids = new Set(), names = {A: 'Trail Jacket', B: 'Canvas Tote'};
  const shelf = () => ({A: ledger.get('A')?.quantity ?? null, B: ledger.get('B')?.quantity ?? null});
  return deliveries.map((ev, i) => {
    const seen = ids.has(ev.id); ids.add(ev.id);
    const head = 'Delivery ' + ev.id + ' · ' + names[ev.sku];
    const what = (ev.type === 'stock.updated' ? 'Set to ' : 'Catalog note ') + ev.quantity + ' · revision ' + ev.revision;
    const done = (outcome, note) => ({head, what, outcome, note, shelf: shelf(), loc: ev.sku});
    if (policy.eventFilter === 'updates' && ev.type !== 'stock.updated') return done('ok', 'Not a stock change, ignored');
    const key = policy.deduplicate === 'sku' ? ev.sku : ev.id;
    if (policy.deduplicate !== 'none' && receipts.has(key)) return seen ? done('ok', 'Already processed, skipped') : done('bad', 'A real update was skipped');
    receipts.add(key);
    const cur = ledger.get(ev.sku);
    if (policy.ordering === 'revision' && (cur ? cur.revision : 0) >= ev.revision) return done('ok', 'Older than what is stored, skipped');
    ledger.set(ev.sku, ev);
    if (ev.type !== 'stock.updated') return done('bad', 'A catalog note changed stock');
    if (seen) return done('bad', 'The same delivery was written twice');
    if (cur && cur.revision > ev.revision) return done('bad', 'Replaced a newer count with an older one');
    return done('ok', 'Stored as the latest count');
  });
}

/** Warehouse cutover replay for Ridge Outfitters. */
export function repairSteps(rows, policy) {
  const inventory = new Map(), receipts = new Set(), where = {north: 'North', south: 'South'};
  const keyOf = (fields, row) => JSON.stringify(fields.map(f => row[f]));
  const shelf = () => {
    const out = {north: null, south: null};
    for (const w of ['north', 'south']) { const r = [...inventory.values()].find(x => x.shop === 'ridge' && x.warehouse === w); out[w] = r ? r.quantity : null; }
    return out;
  };
  const sourceKey = r => r.shop + '|' + r.warehouse;
  const trueSeen = new Set(), trueRev = new Map();
  return rows.map(row => {
    const head = 'Delivery ' + row.id + ' · ' + where[row.warehouse];
    const what = (row.type === 'inventory.snapshot' ? 'Stock set to ' : 'Catalog change ') + row.quantity + ' · revision ' + row.revision;
    const genuineRepeat = trueSeen.has(sourceKey(row) + '|' + row.id); trueSeen.add(sourceKey(row) + '|' + row.id);
    const newestTrue = trueRev.get(sourceKey(row)) || 0;
    const done = (outcome, note) => ({head, what, outcome, note, shelf: shelf(), loc: row.warehouse});
    if (!policy.eventTypes.includes(row.type)) return done('ok', 'Not a stock snapshot, ignored');
    const receipt = keyOf(policy.receiptKey, row);
    if (receipts.has(receipt)) return genuineRepeat ? done('ok', 'A true repeat, skipped') : done('bad', 'Skipped as a repeat, but it came from another warehouse');
    receipts.add(receipt);
    const loc = keyOf(policy.inventoryKey, row), cur = inventory.get(loc);
    if (policy.revision === 'increasing' && (cur ? cur.revision : 0) >= row.revision) return done('ok', 'Older than the stored count, skipped');
    inventory.set(loc, row);
    if (row.type !== 'inventory.snapshot') return done('bad', 'A catalog change was stored as stock');
    if (cur && sourceKey(cur) !== sourceKey(row)) return done('bad', 'Overwrote another warehouse’s stock');
    if (row.revision < newestTrue) return done('bad', 'Replaced a newer count with an older one');
    trueRev.set(sourceKey(row), Math.max(newestTrue, row.revision));
    return done('ok', 'Stored as the latest count');
  });
}

export const markSvg = '<svg viewBox="0 0 28 28" aria-hidden="true"><rect width="28" height="28" rx="8" fill="#e8532b"/><path d="M8 20V8h7a4 4 0 010 8h-7m6 0l5 4" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const warehouseArt = '<svg viewBox="0 0 64 44" aria-hidden="true"><path d="M4 18L32 4l28 14v24H4z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><rect x="20" y="24" width="24" height="18" rx="1.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M20 30h24M20 36h24" stroke="currentColor" stroke-width="2"/></svg>';
const storeArt = '<svg viewBox="0 0 64 44" aria-hidden="true"><path d="M6 16l4-10h44l4 10z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><path d="M6 16c0 4 4.7 6 8.7 6s8.6-2 8.6-6c0 4 4.7 6 8.7 6s8.6-2 8.6-6c0 4 4.7 6 8.7 6S58 20 58 16" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M10 24v18h44V24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><rect x="26" y="30" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>';
const linkArt = '<svg viewBox="0 0 120 40" aria-hidden="true"><path d="M2 20h104" stroke="currentColor" stroke-width="2.4" stroke-dasharray="3 7" stroke-linecap="round"/><path d="M98 10l14 10-14 10" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const cell = (l, v) => {
  const bad = v !== l.truth;
  return `<div class="th-cell ${bad ? 'bad' : 'ok'}"><small>${esc(l.name)}</small><b>${v == null ? 'none' : esc(v)}</b><em>${bad ? 'should be ' + esc(l.truth) : 'in sync'}</em></div>`;
};

/** One sentence on what the mismatch costs, from the real numbers. */
export function impact(locs, shelf, unit) {
  const parts = [];
  for (const l of locs) {
    const v = shelf[l.id];
    if (v === l.truth) continue;
    if (v == null) parts.push(`${l.name} shows nothing, so its ${l.truth} ${unit} cannot be sold`);
    else if (v > l.truth) parts.push(`${l.name} shows ${v}, ${v - l.truth} more ${unit} than exist, so shoppers can buy stock you do not have`);
    else parts.push(`${l.name} shows ${v}, so ${l.truth - v} ${unit} you hold cannot be sold`);
  }
  return parts.length ? parts.join('. ') + '.' : `Every shelf matches the warehouse.`;
}

export function theatre({locs, steps, rows, unit, nonce, kind, policyJs}) {
  const last = steps[steps.length - 1];
  const data = {locs, unit, steps, rows};
  return `<section class="th" id="theatre" aria-label="Replay of the deliveries"><div class="th-panes">
<div class="th-pane"><h3><span class="th-ic">${warehouseArt}</span>Warehouse<small>what you actually hold</small></h3><div class="th-cells truth">${locs.map(l => `<div class="th-cell ref"><small>${esc(l.name)}</small><b>${esc(l.truth)}</b></div>`).join('')}</div></div>
<div class="th-link"><span class="th-wire">${linkArt}</span><span class="th-lab">Relay sync</span></div>
<div class="th-pane shop"><h3><span class="th-ic">${storeArt}</span>Storefront<small>what shoppers see</small></h3><div class="th-cells" id="th-shelf">${locs.map(l => cell(l, last.shelf[l.id])).join('')}</div></div></div>
<div class="th-track"><p class="th-cap" id="th-cap" aria-live="polite"><b>${esc(last.head)}</b> ${esc(last.what)}<span class="th-chip ${last.outcome}">${esc(last.note)}</span></p>
<div class="th-ctl"><button type="button" class="th-play" id="th-play">Replay the deliveries</button><button type="button" class="th-step" id="th-prev" aria-label="Previous delivery">‹</button><button type="button" class="th-step" id="th-next" aria-label="Next delivery">›</button></div>
<ol class="th-rail" id="th-rail">${steps.map((s, i) => `<li><button type="button" class="th-dot ${s.outcome}${i === steps.length - 1 ? ' cur' : ''}" data-i="${i}" aria-label="Delivery ${i + 1} of ${steps.length}: ${esc(s.note)}">${i + 1}</button></li>`).join('')}</ol></div>
<details class="th-all"><summary>Every delivery in order</summary><ol id="th-list">${steps.map(s => `<li class="${s.outcome}"><b>${esc(s.head)}</b><span>${esc(s.what)}</span><em>${esc(s.note)}</em></li>`).join('')}</ol></details>
<script type="application/json" id="th-data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
<script nonce="${nonce}">${client(kind, policyJs)}</script></section>`;
}

function client(kind, policyJs) {
  const compute = kind === 'repair' ? repairSteps : replaySteps;
  return `(function(){
${compute.toString()}
${impact.toString()}
var D=JSON.parse(document.getElementById('th-data').textContent),steps=D.steps,cur=steps.length-1,timer=0;window.relayImpact=function(s){return impact(D.locs,s,D.unit)};
var shelf=document.getElementById('th-shelf'),cap=document.getElementById('th-cap'),rail=document.getElementById('th-rail'),list=document.getElementById('th-list');
var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
function cells(s){var c=shelf.children;for(var i=0;i<D.locs.length;i++){var l=D.locs[i],v=s?s.shelf[l.id]:null,bad=v!==l.truth;c[i].className='th-cell '+(bad?'bad':'ok');c[i].querySelector('b').textContent=v==null?'none':v;c[i].querySelector('em').textContent=bad?'should be '+l.truth:'in sync'}}
function show(k){cur=k;var s=steps[k];cells(s);cap.textContent='';var b=document.createElement('b');b.textContent=s.head;cap.appendChild(b);cap.appendChild(document.createTextNode(' '+s.what));var ch=document.createElement('span');ch.className='th-chip '+s.outcome;ch.textContent=s.note;cap.appendChild(ch);
var dots=rail.querySelectorAll('.th-dot');for(var i=0;i<dots.length;i++){dots[i].classList.toggle('cur',i===k);dots[i].classList.toggle('past',i<k)}}
function stop(){if(timer){clearInterval(timer);timer=0}document.getElementById('th-play').textContent='Replay the deliveries'}
function play(){stop();if(reduce){show(steps.length-1);return}var k=-1;cells(null);cap.textContent='Every delivery arrives, one by one.';var dots=rail.querySelectorAll('.th-dot');for(var i=0;i<dots.length;i++){dots[i].classList.remove('cur','past')}
document.getElementById('th-play').textContent='Stop';timer=setInterval(function(){k++;if(k>=steps.length){stop();return}show(k)},1100)}
function rebuild(){var dots=rail.querySelectorAll('.th-dot');for(var i=0;i<steps.length;i++){dots[i].className='th-dot '+steps[i].outcome+(i===cur?' cur':'')+(i<cur?' past':'');dots[i].setAttribute('aria-label','Delivery '+(i+1)+' of '+steps.length+': '+steps[i].note)}
list.textContent='';steps.forEach(function(s){var li=document.createElement('li');li.className=s.outcome;['b','span','em'].forEach(function(t,j){var e=document.createElement(t);e.textContent=[s.head,s.what,s.note][j];li.appendChild(e)});list.appendChild(li)});show(cur)}
rail.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;stop();show(+b.dataset.i)});
document.getElementById('th-prev').addEventListener('click',function(){stop();show(Math.max(0,cur-1))});
document.getElementById('th-next').addEventListener('click',function(){stop();show(Math.min(steps.length-1,cur+1))});
document.getElementById('th-play').addEventListener('click',function(){timer?stop():play()});
window.relayPreview=function(policy){D.steps=steps=${kind === 'repair' ? 'repairSteps(D.rows,policy)' : 'replaySteps(D.rows,policy)'};stop();cur=steps.length-1;rebuild();var pl=document.querySelector('.rl-pill');if(pl&&!pl.classList.contains('good')){if(!pl.dataset.was)pl.dataset.was=pl.textContent;var all=D.locs.every(function(l){return steps[steps.length-1].shelf[l.id]===l.truth});pl.className='rl-pill '+(all?'wait':'bad');pl.textContent=all?'Looks right. Replay to verify':pl.dataset.was}var f=document.querySelectorAll('[data-live]');for(var i=0;i<f.length;i++){f[i].textContent=window.relayImpact?window.relayImpact(steps[steps.length-1].shelf):''}};
document.addEventListener('DOMContentLoaded',function(){${policyJs}
if(!reduce)setTimeout(play,500)});
})();`;
}

export const theatreCss = `
.th{background:#10151d;color:#e8edf4;border-radius:26px;padding:22px;margin:20px 0}
.th-panes{display:grid;grid-template-columns:minmax(0,1fr) 124px minmax(0,1fr);gap:8px;align-items:stretch}
.th-pane{background:#171e29;border-radius:20px;padding:18px}
.th-pane h3{display:flex;align-items:center;gap:12px;margin:0 0 14px;font-size:17px;letter-spacing:-.01em}
.th-pane h3 small{display:block;font-weight:500;font-size:12.5px;color:#8c97a8;margin-top:1px}
.th-ic{flex:none;width:44px;color:#9fb0c7;display:block}.th-ic svg{display:block;width:44px;height:30px}
.th-pane.shop .th-ic{color:#ffb089}
.th-cells{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:10px}
.th-cell{background:#1f2836;border-radius:14px;padding:12px 14px;border:1.5px solid transparent;transition:background .3s,border-color .3s}
.th-cell small{display:block;color:#8c97a8;font-size:12.5px;font-weight:600}
.th-cell b{display:block;font-size:46px;line-height:1.05;letter-spacing:-.05em;font-variant-numeric:tabular-nums}
.th-cell em{font-style:normal;font-size:12.5px;color:#8c97a8}
.th-cell.ref b{color:#e8edf4}
.th-cell.ok{border-color:#1f7a5c}.th-cell.ok b{color:#6fe3b6}.th-cell.ok em{color:#6fe3b6}
.th-cell.bad{border-color:#d9434f;background:#2a1a20}.th-cell.bad b{color:#ff8e97}.th-cell.bad em{color:#ff8e97}
.th-link{display:grid;place-items:center;color:#5d6a7e;align-content:center;gap:2px}
.th-wire svg{width:100%;max-width:96px;height:32px;display:block}
.th-lab{font-size:11.5px;letter-spacing:.08em;text-transform:uppercase;font-weight:700}
.th-track{background:#171e29;border-radius:20px;padding:16px 18px;margin-top:8px}
.th-cap{margin:0 0 12px;min-height:3em;font-size:15.5px;color:#cfd7e3}.th-cap b{color:#fff;margin-right:6px}
.th-chip{display:inline-block;margin-left:10px;padding:2px 10px;border-radius:99px;font-size:12.5px;font-weight:700}
.th-chip.ok{background:#12392d;color:#6fe3b6}.th-chip.bad{background:#4a1d25;color:#ff9aa2}
.th-ctl{display:flex;gap:8px;align-items:center;margin-bottom:6px}
.th-play{background:#e8edf4;color:#10151d;border:0;border-radius:10px;padding:9px 16px;font-weight:700;cursor:pointer}
.th-step{padding:0;background:#232d3c;color:#e8edf4;border:0;border-radius:10px;width:38px;height:38px;font-size:20px;cursor:pointer}
.th-rail{list-style:none;display:flex;margin:12px 0 2px;padding:0;position:relative}
.th-rail:before{content:"";position:absolute;left:14px;right:14px;top:50%;height:3px;background:#2b3547;border-radius:3px;transform:translateY(-50%)}
.th-rail li{flex:1;display:grid;place-items:center;position:relative}
.th-dot{padding:0;width:30px;height:30px;border-radius:50%;border:0;font-weight:800;font-size:12.5px;cursor:pointer;background:#2b3547;color:#c4ccd9;transition:transform .2s,box-shadow .2s}
.th-dot.ok{background:#17614a;color:#d8fff0}.th-dot.bad{background:#b52f3c;color:#fff}
.th-dot.cur{transform:scale(1.18);box-shadow:0 0 0 3px #10151d,0 0 0 5px #e8edf4}
summary{list-style:none;width:fit-content;text-decoration:underline;text-underline-offset:3px}summary::-webkit-details-marker{display:none}.th-all{margin-top:10px;color:#9aa6b7}.th-all summary{cursor:pointer;font-weight:600;font-size:14px}
.th-all ol{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:6px}
.th-all li{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1.2fr) minmax(0,1.6fr);gap:10px;padding:9px 12px;border-radius:10px;background:#171e29;font-size:13.5px}
.th-all li.bad em{color:#ff9aa2}.th-all li.ok em{color:#6fe3b6}.th-all em{font-style:normal}
.th-all b{color:#e8edf4}
:focus-visible{outline:3px solid #7db4ff;outline-offset:2px}
@media (max-width:760px){
 .th{padding:14px;border-radius:22px}
 .th-panes{grid-template-columns:1fr}
 .th-link{grid-auto-flow:column;justify-content:center;gap:10px;padding:2px 0}
 .th-wire svg{width:64px;transform:rotate(90deg);height:24px}
 .th-cell b{font-size:38px}
 .th-all li{grid-template-columns:1fr}
 .th-dot{width:26px;height:26px;font-size:11.5px}
}
@media (prefers-reduced-motion:reduce){.th-cell,.th-dot{transition:none}}
`;

export const pageCss = `
:root{--ink:#10151d;--mute:#5e6878;--paper:#f3f0e9;--line:#e0dacb;--brand:#e8532b;--ok:#12805c;--okbg:#e3f5ec;--bad:#c62d3a;--badbg:#fdeaec;--warn:#9a6a10;--warnbg:#fff3d9}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.5 "Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,sans-serif}
.rl{max-width:1180px;margin:auto;padding:0 20px 64px}
.rl-top{display:flex;align-items:center;gap:12px;padding:18px 0}
.rl-mark{display:flex;align-items:center;gap:10px;font-weight:800;font-size:20px;letter-spacing:-.02em}
.rl-mark svg{width:28px;height:28px;display:block}
.rl-store{color:var(--mute);font-size:14px;padding-left:12px;border-left:1px solid var(--line)}
.rl-pill{margin-left:auto;display:inline-flex;align-items:center;gap:8px;font-size:13px;font-weight:700;padding:6px 13px;border-radius:99px;background:var(--badbg);color:var(--bad)}
.rl-pill:before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor}
.rl-pill.good{background:var(--okbg);color:var(--ok)}.rl-pill.wait{background:var(--warnbg);color:var(--warn)}
.rl-kick{margin:10px 0 6px;font-size:13px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--brand)}
h1{font-size:clamp(30px,4.6vw,54px);line-height:1.02;letter-spacing:-.04em;margin:0;max-width:20ch}
h2{margin:0;font-size:22px;letter-spacing:-.02em}h3{margin:0}
.rl-impact{margin:14px 0 0;font-size:18px;color:#2d3646;max-width:62ch}
.rl-lane{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,.85fr);gap:20px;align-items:start;margin-top:4px}
.rl-card{background:#fff;border:1px solid var(--line);border-radius:22px;padding:22px}
.rl-card+.rl-card{margin-top:16px}
.rl-n{display:inline-grid;place-items:center;width:26px;height:26px;border-radius:50%;background:var(--ink);color:#fff;font-size:13px;font-weight:800;margin-right:10px;vertical-align:2px}
.rl-sub{margin:6px 0 16px;color:var(--mute)}
label,input,button,select,textarea{font:inherit}
select,textarea,input[type=password],input[type=text]{width:100%;border:1.5px solid #c9c2b0;border-radius:12px;padding:11px 13px;background:#fff;color:var(--ink)}
textarea{font:13.5px/1.5 ui-monospace,Consolas,monospace;min-height:150px;resize:vertical}
button,.rl-btn{display:inline-block;border:0;border-radius:12px;padding:13px 20px;font-weight:800;cursor:pointer;text-decoration:none;text-align:center;background:var(--ink);color:#fff}
button:hover,.rl-btn:hover{filter:brightness(1.25)}
button.hot,.rl-btn.hot{background:var(--brand)}
button.quiet{background:#ece7da;color:var(--ink)}
:focus-visible{outline:3px solid #2b7fd6;outline-offset:2px}
a{color:#1f4fc4}
.rl-group{margin:0 0 16px;border:0;padding:0}
.rl-group legend{font-weight:700;font-size:14.5px;padding:0;margin-bottom:8px}
.rl-group legend small{font-weight:400;color:var(--mute);margin-left:6px}
.rl-opts{display:flex;flex-wrap:wrap;gap:8px}
.rl-opt{position:relative}
.rl-opt input{position:absolute;opacity:0;inset:0;width:100%;height:100%;margin:0;cursor:pointer}
.rl-opt span{display:block;padding:9px 14px;border-radius:99px;border:1.5px solid #c9c2b0;background:#fff;font-weight:600;font-size:14.5px}
.rl-opt input:checked+span{background:var(--ink);border-color:var(--ink);color:#fff}
.rl-opt input:focus-visible+span{outline:3px solid #2b7fd6;outline-offset:2px}
.rl-json{margin-top:6px}
.rl-json label{display:block;font-weight:700;font-size:14.5px;margin-bottom:6px}
.rl-json small{display:block;color:var(--mute);margin-top:6px;font-size:13px}
.rl-go{margin-top:14px;width:100%;padding:15px;font-size:17px}
.rl-st{display:grid;gap:4px;margin:14px 0;padding:12px 14px;border-radius:14px;background:#f6f3ea;font-size:14.5px}
.rl-st p{margin:0}
.rl-note{margin:6px 0 0;color:var(--mute);font-size:13px}
.rl-checks{list-style:none;margin:14px 0 0;padding:0;display:grid;gap:8px}
.rl-checks li{display:flex;gap:10px;align-items:flex-start;font-size:14.5px}
.rl-checks .ic{flex:none;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:11px;font-weight:900;background:#e6e1d2;color:#6a7080;margin-top:1px}
.rl-checks .ok .ic{background:var(--ok);color:#fff}.rl-checks .bad .ic{background:var(--bad);color:#fff}
.rl-verdict{margin:14px 0 0;padding:11px 14px;border-radius:12px;font-weight:700;font-size:14.5px;background:#f0ece0;color:var(--mute)}
.rl-verdict.good{background:var(--okbg);color:var(--ok)}.rl-verdict.bad{background:var(--badbg);color:#8d1d27}
.rl-err{margin:0 0 14px;padding:11px 14px;border-radius:12px;background:var(--badbg);color:#8d1d27;font-weight:600}
.rl-foot{margin-top:28px;color:var(--mute);font-size:14px}
@media (max-width:900px){.rl-lane{grid-template-columns:1fr}.rl-card+.rl-card{margin-top:0}.rl-lane>div{display:grid;gap:16px}}
@media (max-width:560px){.rl{padding:0 14px 48px}.rl-store{display:none}.rl-card{padding:18px;border-radius:20px}button,.rl-btn{width:100%}}
`;
