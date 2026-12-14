// Layout check with realistically long names and titles, at phone to wide desktop widths. Fails on sideways scroll,
// text drawn over other text, text spilling out of its box, or a column squeezed to a word per line.
// Run with the fixture dev server up:  node test/ui-layout.mjs   (LONG=0 for the normal fixtures)
import {existsSync} from 'node:fs';
import {chromium} from 'playwright-core';
const origin = process.env.UI_ORIGIN ?? 'http://127.0.0.1:5199';
const long = process.env.LONG === '0' ? '' : '&long=1';
const exe = [process.env.TWILLBY_CHROME_EXECUTABLE, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean).find(p => existsSync(p));
const U = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const prog = `/app/communities/${U(10)}/programmes/${U(20)}`;
const org = t => `/app/organizer?fixture=organizer${t ? '&tab=' + t : ''}`;
const routes = [
  '/app?fixture=member', '/app?fixture=new', '/app/explore?fixture=member', '/app/communities?fixture=member',
  `/app/communities/${U(10)}?fixture=member`, `${prog}/services/${U(32)}?fixture=member`, `${prog}/opportunities/${U(40)}?fixture=member`,
  `${prog}/activity/${U(50)}?fixture=member`, '/app/wallet?fixture=member', '/app/benefits?fixture=member',
  org(), org('customers'), org('experts'), org('tasks'), org('benefits'), org('integration'), org('outcomes'), org('funding'),
  '/app/provider?fixture=provider', '/app/wallet?fixture=provider&for=payout', '/app/sponsored?fixture=sponsored',
  '/app/sponsored?fixture=sponsored&state=check', '/app/sponsored?fixture=sponsored&state=funds', '/app?fixture=signedout', '/app/provider?fixture=signedout', '/app/operator?fixture=operator',
];
const widths = [320, 375, 768, 1024, 1366, 1920];

/** Runs in the page: returns a short description of each layout defect. */
function inspect() {
  const bad = [], vw = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > vw + 1) bad.push('page scrolls sideways by ' + (document.documentElement.scrollWidth - vw) + 'px');
  const hidden = el => { for (let e = el; e && e !== document.body; e = e.parentElement) { const c = getComputedStyle(e); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity === 0 || c.position === 'fixed' || c.position === 'sticky' || e.classList.contains('sr') || (e.tagName === 'DETAILS' && !e.open && el !== e && !e.querySelector(':scope>summary')?.contains(el))) return true; } return false; };
  const clipper = el => { for (let e = el; e && e !== document.body; e = e.parentElement) { const c = getComputedStyle(e); if (c.overflowX !== 'visible' || c.overflowY !== 'visible') return e; } return null; };
  const texts = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const text = n.textContent.trim(), el = n.parentElement;
    if (!text || !el || el.closest('svg,script,style,option,[aria-hidden=true],[role=img],.fixture-bar,.dock') || hidden(el)) continue;
    const range = document.createRange(); range.selectNodeContents(n);
    const clip = clipper(el)?.getBoundingClientRect();
    const rects = [...range.getClientRects()].filter(r => r.width > 1 && r.height > 1)
      .map(r => clip ? {left: Math.max(r.left, clip.left), right: Math.min(r.right, clip.right), top: Math.max(r.top, clip.top), bottom: Math.min(r.bottom, clip.bottom)} : r)
      .filter(r => r.right - r.left > 1 && r.bottom - r.top > 1);
    if (!rects.length) continue;
    const box = el.getBoundingClientRect();
    if (rects.length > 3 && box.width < 90 && text.length > 24) bad.push(`squeezed to ${Math.round(box.width)}px: "${text.slice(0, 40)}"`);
    const holder = el.closest('.panel,.card,.expert,.ticket,.item,.resume,.task,table,.metric');
    if (holder && !clipper(el) && rects.some(r => r.right > holder.getBoundingClientRect().right + 2)) bad.push(`spills out of .${holder.className || holder.tagName}: "${text.slice(0, 40)}"`);
    texts.push({el, text, rects});
  }
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    const a = texts[i], b = texts[j];
    // Lines of one inline run share boxes legitimately; only separate elements count.
    if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
    if (a.rects.some(r => b.rects.some(s => Math.min(r.right, s.right) - Math.max(r.left, s.left) > 3 && Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top) > 6))) bad.push(`overlap: "${a.text.slice(0, 30)}" / "${b.text.slice(0, 30)}"`);
  }
  // Icon badges in lists keep their size; a shrunken badge lets its icon draw over the row.
  for (const icon of document.querySelectorAll('.item>.dot')) { const w = icon.getBoundingClientRect().width; if (w && w < 30) bad.push('icon badge is ' + Math.round(w) + 'px wide'); }
  return [...new Set(bad)];
}

const browser = await chromium.launch({executablePath: exe});
let failures = 0;
for (const width of widths) {
  for (const route of routes) {
    const page = await browser.newPage({viewport: {width, height: 900}, reducedMotion: 'reduce'});
    await page.goto(origin + route + long);
    await page.locator('main h1, main h2').first().waitFor({timeout: 15000}).catch(() => {});
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(400);
    const found = await page.evaluate(inspect);
    if (found.length) { failures++; console.log(`FAIL ${width} ${route}\n  ${found.slice(0, 6).join('\n  ')}`); }
    await page.close();
  }
  console.log('checked ' + width);
}
await browser.close();
console.log(failures ? failures + ' screens with layout defects' : 'no layout defects');
process.exit(failures ? 1 : 0);
