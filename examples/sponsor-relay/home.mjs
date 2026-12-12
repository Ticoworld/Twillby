// Page-specific pieces for Relay's public inventory sandbox. The shared replay theatre lives in theatre.mjs.
import {esc} from './theatre.mjs';

export const HOME_LOCS = [{id: 'A', name: 'Trail Jacket', truth: 9}, {id: 'B', name: 'Canvas Tote', truth: 3}];
export const DEFAULT_POLICY = {deduplicate: 'none', ordering: 'arrival', eventFilter: 'all'};

export function homeChecks(r) {
  const rows = [['Inventory A', r?.stockA, 9], ['Inventory B', r?.stockB, 3], ['Writes', r?.writes, 3], ['Duplicates caught', r?.duplicates, 2], ['Stale updates skipped', r?.stale, 2], ['Unrelated events ignored', r?.ignored, 1]];
  if (!r) return `<ul class="rl-checks">${rows.map(([n, , e]) => `<li><span class="ic" aria-hidden="true">○</span><span>${esc(n)}: expected ${e}</span></li>`).join('')}</ul><p class="rl-verdict" role="status">Not run yet. Replay the deliveries to check.</p>`;
  const bad = rows.filter(([, got, exp]) => got !== exp).length, good = r.passed === true;
  return `<ul class="rl-checks">${rows.map(([n, got, e]) => `<li class="${got === e ? 'ok' : 'bad'}"><span class="ic" aria-hidden="true">${got === e ? '✓' : '✕'}</span><span>${got === e ? 'Pass' : 'Needs work'}: ${esc(n)} is ${esc(got ?? 'unset')}${got === e ? '' : `, expected ${e}`}</span></li>`).join('')}</ul><p class="rl-verdict ${good ? 'good' : 'bad'}" role="status">${good ? 'Every check passes. Inventory is correct.' : `Not yet. ${bad} of 6 checks differ from what the retailer needs.`}</p>`;
}

export const homeJs = `var fs=document.querySelectorAll('form[action="/verify"] select');
function pol(){var p={};fs.forEach(function(s){p[s.name]=s.value});return p}
fs.forEach(function(s){s.addEventListener('change',function(){relayPreview(pol());var e=document.querySelector('[data-live]');if(e)e.textContent=relayImpact(steps[steps.length-1].shelf)})});`;

export const homeCss = `
.rl-field{display:block;font-weight:700;font-size:14.5px;color:#2d3646;margin:0 0 14px}
.rl-field select{margin-top:6px;font-weight:600}
.rl-lane.home>div{display:grid;gap:16px;align-content:start}
.rl .notice{margin:14px 0 0;padding:11px 14px;border-radius:12px;background:#fff;border:1px solid var(--line);color:var(--mute);font-size:14.5px}
.rl>section:not(.th),.rl>details.rl-doc{background:#fff;border:1px solid var(--line);border-radius:22px;padding:20px 22px;margin:16px 0}
.rl-doc{color:var(--mute)}.rl-doc summary{cursor:pointer;font-weight:600}.rl-doc pre{white-space:pre-wrap;overflow-x:auto;font-size:13px}
#sponsored-help{display:grid;gap:10px}
#sponsored-help p{margin:0;color:var(--mute)}
#sponsored-help .state{background:var(--okbg);color:var(--ok);padding:9px 12px;border-radius:12px;font-weight:600}
#sponsored-help form button,#sponsored-help>form button{background:var(--brand);justify-self:start}
#sponsored-help details.pass{color:var(--mute)}#sponsored-help details.pass summary{cursor:pointer;font-size:14.5px;font-weight:600}
#sponsored-help details.pass form{display:grid;gap:8px;margin-top:10px}#sponsored-help input{max-width:360px}
#sponsored-help small{color:var(--mute)}
dl{display:grid;grid-template-columns:auto 1fr;gap:6px 16px}dt{font-weight:700}dd{margin:0}
progress{width:100%}
`;
