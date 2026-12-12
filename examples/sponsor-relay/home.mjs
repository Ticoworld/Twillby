// Presentation for Relay's home page. Verification, payment and handoff logic stay in server.mjs.
const esc = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const CHECKS = r => [
  ['Inventory A', r?.stockA, 9, 'Units shown for product A'],
  ['Inventory B', r?.stockB, 3, 'Units shown for product B'],
  ['Writes', r?.writes, 3, 'Database writes used'],
  ['Duplicates caught', r?.duplicates, 2, 'Repeat deliveries skipped'],
  ['Stale updates skipped', r?.stale, 2, 'Older updates ignored'],
  ['Unrelated events ignored', r?.ignored, 1, 'Messages that are not stock changes']
];

/** The plain-language operational cost of each failing check. */
export function consequences(r) {
  if (!r) return [];
  const out = [];
  if (r.stockA !== 9 || r.stockB !== 3) {
    const wrong = [];
    if (r.stockA !== 9) wrong.push(`product A shows ${r.stockA ?? 'no'} units while the warehouse holds 9`);
    if (r.stockB !== 3) wrong.push(`product B shows ${r.stockB ?? 'no'} units while the warehouse holds 3`);
    out.push(['Customers see the wrong stock', wrong.join('; ') + '. Shoppers are turned away from items you have, or buy items you do not.']);
  }
  if (r.stale !== 2) out.push(['Old updates overwrite new ones', 'A late delivery from earlier in the day replaces the latest count.']);
  if (r.duplicates !== 2) out.push(['The same delivery is written twice', 'Repeat deliveries are applied again, which inflates or drains stock.']);
  if (r.writes !== 3) out.push(['Extra writes', `${r.writes ?? 'No'} writes were made where 3 are needed. That is wasted load and a noisier audit trail.`]);
  if (r.ignored !== 1) out.push(['Unrelated events get through', 'Messages that are not stock changes reach the inventory table.']);
  return out;
}

const bar = (name, got, want, ran) => {
  const max = 10, w = v => Math.max(0, Math.min(100, (Number(v) || 0) / max * 100));
  const ok = ran && got === want;
  return `<div class="bar${ran ? (ok ? ' ok' : ' bad') : ''}"><div class="bar-top"><b>${esc(name)}</b><span>${ran ? `Shows <strong>${esc(got ?? 'nothing')}</strong>` : 'Not replayed yet'} · warehouse has <strong>${want}</strong></span></div><div class="track" role="img" aria-label="${esc(name)}: ${ran ? 'shows ' + esc(got ?? 'nothing') + ', ' : ''}warehouse has ${want}"><i class="fill" style="width:${ran ? w(got) : 0}%"></i><i class="mark" style="left:${w(want)}%"></i></div></div>`;
};

export function heroStock(r) {
  const ran = !!r, good = r?.passed === true;
  return `<div class="stock" aria-label="Stock levels after the last replay"><div class="stock-head"><span>Stock after replay</span><em class="${ran ? (good ? 'pill ok' : 'pill bad') : 'pill'}">${ran ? (good ? 'Matches the warehouse' : 'Out of sync') : 'Waiting for a replay'}</em></div>${bar('Inventory A', r?.stockA, 9, ran)}${bar('Inventory B', r?.stockB, 3, ran)}<p class="stock-note">${ran ? (good ? 'The handler now keeps stock correct, ready to turn on.' : 'The marker shows what the warehouse holds. The bar is what your handler left behind.') : 'Set the handler below and replay the same deliveries the store received.'}</p></div>`;
}

export function resultsPanel(r, {canAskForHelp} = {}) {
  const ran = !!r, good = r?.passed === true;
  const rows = CHECKS(r);
  const failing = rows.filter(([, got, exp]) => got !== exp).length;
  const head = !ran ? 'Launch checks' : good ? 'Every check passes. Inventory is correct.' : `Not yet. ${failing} of 6 checks differ from what the retailer needs.`;
  const list = rows.map(([name, got, exp, what]) => ran
    ? `<li class="${got === exp ? 'ok' : 'bad'}"><span class="ic" aria-hidden="true">${got === exp ? '✓' : '✕'}</span><span>${got === exp ? 'Pass' : 'Needs work'}: ${esc(name)} is ${esc(got ?? 'unset')}${got === exp ? '' : ', expected ' + exp}<small>${esc(what)}</small></span></li>`
    : `<li class="todo"><span class="ic" aria-hidden="true">○</span><span>${esc(name)}: expected ${exp}<small>${esc(what)}</small></span></li>`).join('');
  const cons = ran && !good ? `<div class="cons"><h3>What this does to the business</h3><ul>${consequences(r).map(([t, d]) => `<li><b>${esc(t)}.</b> ${esc(d)}</li>`).join('')}</ul></div>` : '';
  const help = ran && !good && canAskForHelp ? `<div class="stuck"><p><b>Not sure what to change?</b> Relay will pay an independent expert to help you. It costs you nothing.</p><a class="cta" href="#sponsored-help">Get sponsored expert help</a></div>` : '';
  return `<div class="panel results${ran ? (good ? ' good' : ' fail') : ''}"><div class="state" role="status"><b>${esc(head)}</b></div><ul class="checks">${list}</ul>${cons}${help}</div>`;
}

export const homeCss = `
:root{--ink:#10222b;--mute:#53707b;--line:#d5e3e8;--bg:#eef4f6;--teal:#0f5b61;--deep:#0d2e38;--amber:#f2b134;--bad:#b3392f;--badbg:#fdecea;--ok:#13795b;--okbg:#e5f5ee}
*{box-sizing:border-box}
body{background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;margin:0}
header{background:var(--deep);color:#fff;padding:16px max(20px,calc((100vw - 1120px)/2));font-weight:800;font-size:19px;display:flex;align-items:center;gap:10px;letter-spacing:-.01em}
header:before{content:"";width:22px;height:22px;border-radius:7px;background:linear-gradient(135deg,var(--amber),#e9803a)}
.tag{font-weight:500;font-size:12.5px;margin-left:auto;padding:4px 10px;border-radius:99px;background:rgba(255,255,255,.12);color:#d6e8ee}
main{max-width:1120px;margin:auto;padding:28px 20px 64px}
section,.panel{background:#fff;border:1px solid var(--line);border-radius:18px;padding:24px;margin:18px 0}
h1{font-size:clamp(32px,4.6vw,52px);line-height:1.04;letter-spacing:-.035em;margin:.15em 0 .35em}
h2{margin:0 0 6px;font-size:22px;letter-spacing:-.02em}h3{margin:0 0 8px;font-size:16px}
label,input,button,select{display:block}
input,button,select{padding:12px 14px;border-radius:10px;font:inherit}
input,select{width:100%;border:1px solid #7b9aa5;margin:6px 0 2px;background:#fff;color:var(--ink)}
button,.cta{background:var(--teal);color:#fff;border:0;cursor:pointer;font-weight:700;text-decoration:none;display:inline-block;text-align:center}
button:hover,.cta:hover{filter:brightness(1.1)}
:focus-visible{outline:3px solid #2b7fd6;outline-offset:2px}
a{color:#075f69}
code{background:#e6f0f1;padding:4px 8px;border-radius:5px}pre{white-space:pre-wrap;overflow-x:auto}
.eyebrow{margin:0;font-size:13px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--teal)}
.lead{font-size:18px;color:#2f4b56;max-width:56ch}
.hero{display:grid;grid-template-columns:1.15fr .85fr;gap:36px;align-items:center;background:none;border:0;padding:12px 0 4px;margin:0}
.stock{background:#fff;border:1px solid var(--line);border-radius:20px;padding:22px;box-shadow:0 12px 34px rgba(13,46,56,.09)}
.stock-head{display:flex;justify-content:space-between;align-items:center;gap:10px;font-weight:800;margin-bottom:14px}
.pill{font-style:normal;font-size:12.5px;font-weight:700;padding:4px 10px;border-radius:99px;background:#e8eef1;color:var(--mute)}
.pill.bad{background:var(--badbg);color:var(--bad)}.pill.ok{background:var(--okbg);color:var(--ok)}
.bar{margin:14px 0}.bar-top{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:14px;color:var(--mute)}.bar-top b{color:var(--ink)}
.track{position:relative;height:16px;border-radius:99px;background:#e4edf0;margin-top:7px}
.fill{position:absolute;left:0;top:0;bottom:0;border-radius:99px;background:#8aa5ae;transition:width .5s}
.bad .fill{background:var(--bad)}.ok .fill{background:var(--ok)}
.mark{position:absolute;top:-5px;bottom:-5px;width:3px;margin-left:-1.5px;background:var(--ink);border-radius:2px}
.stock-note{margin:14px 0 0;font-size:14px;color:var(--mute)}
ol.story{list-style:none;padding:0;margin:22px 0;display:grid;grid-template-columns:repeat(4,1fr);gap:12px;counter-reset:s}
ol.story li{counter-increment:s;background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px 16px;font-size:14px;color:var(--mute)}
ol.story li b{display:block;color:var(--ink);font-size:15px;margin-bottom:2px}
ol.story li b:before{content:counter(s);display:inline-grid;place-items:center;width:22px;height:22px;margin-right:8px;border-radius:50%;background:var(--teal);color:#fff;font-size:12px}
#replay{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);gap:20px;align-items:start;background:none;border:0;padding:0;margin:18px 0}
#replay>.panel{margin:0}
#replay>.panel:first-child{position:sticky;top:16px}
main>.state{background:#eef3f5;color:var(--mute);margin:14px 0}
#replay details{grid-column:1/-1;background:#fff;border:1px solid var(--line);border-radius:14px;padding:12px 18px;color:var(--mute)}
#replay summary{cursor:pointer;font-weight:600}
.sub{margin:0 0 14px;color:var(--mute);font-size:15px}
.field{display:block;margin:0 0 16px;font-weight:700}
.field small{display:block;font-weight:400;color:var(--mute);margin-top:2px}
#replay form>button{width:100%;padding:14px;font-size:17px;margin-top:6px}
.state{padding:12px 14px;background:var(--okbg);border-radius:10px;margin:0 0 14px}
.results.fail .state{background:var(--badbg);color:#6e231c}
.results:not(.good):not(.fail) .state{background:#eef3f5;color:var(--mute)}
.checks{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.checks li{display:flex;gap:12px;align-items:flex-start;padding:10px 12px;border-radius:10px;border:1px solid var(--line)}
.checks li small{display:block;color:var(--mute);font-size:13px}
.checks .ic{flex:none;width:24px;height:24px;border-radius:50%;display:grid;place-items:center;font-size:13px;font-weight:800;background:#e8eef1;color:var(--mute)}
.checks .ok{background:#f5fbf8;border-color:#bfe3d3}.checks .ok .ic{background:var(--ok);color:#fff}
.checks .bad{background:#fff8f7;border-color:#f0c4be}.checks .bad .ic{background:var(--bad);color:#fff}
.cons{margin-top:18px;padding:14px 16px;border-radius:12px;background:#fff8ec;border:1px solid #f0d9a8}
.cons ul{margin:0;padding-left:18px;display:grid;gap:6px;font-size:14.5px}
.stuck{margin-top:16px;display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:16px;border-radius:12px;background:var(--deep);color:#fff}
.stuck p{margin:0;max-width:38ch;font-size:14.5px}
.cta{background:var(--amber);color:#1b1500;padding:12px 18px;border-radius:10px}
#sponsored-help{background:var(--deep);color:#e6f1f4;border:0;border-radius:22px;padding:30px}
#sponsored-help h2{color:#fff;font-size:26px}
#sponsored-help a{color:#ffd37a}
#sponsored-help .state{background:rgba(255,255,255,.1);color:#fff}
#sponsored-help ol.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;padding:0;list-style:none;counter-reset:h;margin:16px 0}
#sponsored-help ol.steps li{counter-increment:h;background:rgba(255,255,255,.07);border-radius:12px;padding:14px;font-size:14.5px}
#sponsored-help ol.steps li:before{content:counter(h);display:inline-grid;place-items:center;width:22px;height:22px;margin-right:8px;border-radius:50%;background:var(--amber);color:#1b1500;font-size:12px;font-weight:800}
#sponsored-help button{background:var(--amber);color:#1b1500;padding:14px 22px;font-size:17px}
#sponsored-help details.pass{color:#b9d1d9}#sponsored-help details.pass summary{cursor:pointer;font-size:14px}
#sponsored-help input{max-width:340px;background:#fff}
#sponsored-help small{color:#b9d1d9}
details.pass form{margin-top:8px}
@media (max-width:860px){
 #replay>.panel:first-child{position:static}
 main{padding:18px 16px 48px}
 .hero{grid-template-columns:1fr;gap:20px}
 ol.story{grid-template-columns:1fr 1fr}
 #replay{grid-template-columns:1fr}
 #sponsored-help ol.steps{grid-template-columns:1fr}
 #sponsored-help{padding:22px}
 .tag{display:none}
 section,.panel{padding:18px}
 .cta,#sponsored-help button{width:100%}
}
@media (prefers-reduced-motion:reduce){.fill{transition:none}}
`;
