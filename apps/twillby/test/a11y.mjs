// Automated accessibility scan (axe-core) of the main screens against fixtures. AXE=path/to/axe.min.js node test/a11y.mjs
import {readFileSync, existsSync} from 'node:fs';
import {chromium} from 'playwright-core';
const origin = process.env.UI_ORIGIN ?? 'http://127.0.0.1:5199';
const axe = readFileSync(process.env.AXE, 'utf8');
const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(p => existsSync(p));
const C = '00000000-0000-4000-8000-0000000000';
const pages = [
  ['home', '/app?fixture=member'], ['explore', '/app/explore?fixture=member'], ['funds', '/app/wallet?fixture=member'],
  ['invite', `/app/join/${'a'.repeat(43)}?fixture=invite`], ['organizer', '/app/organizer?fixture=organizer', null],
  ['organizer-customers', '/app/organizer?fixture=organizer', 'Customers'], ['organizer-outcomes', '/app/organizer?fixture=organizer', 'Outcomes'],
  ['organizer-product', '/app/organizer?fixture=organizer', 'Product'], ['organizer-experts', '/app/organizer?fixture=organizer', 'Experts'],
  ['expert', '/app/provider?fixture=provider'],
  ['sponsored', '/app/sponsored?fixture=sponsored'], ['operator', '/app/operator?fixture=operator'], ['operator-money', '/app/operator?tab=money&fixture=operator'], ['pass', '/app/benefit/00000000-0000-4000-8000-000000000800?fixture=member'], ['pass-unlocked', '/app/benefit/00000000-0000-4000-8000-000000000801?fixture=member'], ['sponsored-check', '/app/sponsored?fixture=sponsored&state=check'], ['sponsored-funds', '/app/sponsored?fixture=sponsored&state=funds'], ['sponsored-ended', '/app/sponsored?fixture=sponsored&state=ended'], ['benefit', '/app/sponsored?fixture=sponsored&state=reward'], ['benefits-founder', '/app/organizer?tab=benefits&fixture=organizer'],
  ['service', `/app/communities/${C}10/programmes/${C}20/services/${C}31?fixture=member`],
  ['landing', '/?fixture=signedout'], ['landing-expert', '/app/provider?fixture=signedout'],
];
if (process.env.ONLY) { const keep = process.env.ONLY.split(','); for (let i = pages.length - 1; i >= 0; i--) if (!keep.includes(pages[i][0])) pages.splice(i, 1); }
// A page can reload under us (dev server, redirects). Retry a step once the new document has settled.
const retry = async (p, fn) => { for (let i = 0; i < 3; i++) { try { return await fn(); } catch (e) { if (!/context was destroyed|navigation/.test(String(e.message))) throw e; await p.waitForLoadState('load').catch(() => {}); await p.waitForTimeout(800); } } return fn(); };
const browser = await chromium.launch({executablePath: exe});
let bad = 0;
let errors = 0;
const scan = p => p.evaluate(() => axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'], resultTypes: ['violations']}));
async function scanPage(ctx, label, run) {
  console.log('START '+label);
  const p = await ctx.newPage();
  p.setDefaultTimeout(12000);
  let timer;
  try {
    await Promise.race([run(p), new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error('Page scan exceeded 40 seconds')), 40000);
    })]);
    console.log('DONE '+label);
  } catch (error) {
    errors++;
    console.error('ERROR '+label+' '+error.message);
  } finally {
    clearTimeout(timer);
    await p.close();
  }
}
for (const scheme of ['light', 'dark']) for (const [size, vp] of [['desktop', {width: 1360, height: 900}], ['mobile', {width: 390, height: 844}]]) {
  const ctx = await browser.newContext({viewport: vp, colorScheme: scheme, reducedMotion: 'reduce'});
  for (const [name, url, tab] of pages) {
    await scanPage(ctx, `${scheme}/${size}/${name}`, async p => {
    await p.goto(origin + url, {waitUntil: 'domcontentloaded'}); await p.waitForTimeout(1000);
    if (name.startsWith('landing')) { for (let y = 0; y < 9000; y += 600) { await p.evaluate(v => scrollTo(0, v), y); await p.waitForTimeout(120); } await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(500); }
    if (tab) await p.getByRole('link', {name: tab, exact: true}).click().then(() => p.waitForTimeout(600)).catch(() => {});
    // Settle first: loading placeholders gone and finite animations finished, so fades are not scanned half-way.
    await retry(p, () => p.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, {timeout: 20000})).catch(() => {});
    // Paused animations can leave their finished promises pending indefinitely.
    await retry(p, () => p.evaluate(() => Promise.race([
      Promise.allSettled(document.getAnimations().filter(a => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime ?? Infinity)).map(a => a.finished)),
      new Promise(resolve => setTimeout(resolve, 1500)),
    ])));
    const res = await retry(p, async () => { await p.evaluate(axe); return scan(p); });
    for (const v0 of res.violations.filter(v => ['serious', 'critical', 'moderate'].includes(v.impact))) {
      const v = {...v0, nodes: v0.nodes.filter(n => !n.target.join(' ').includes('fixture-bar'))}; if (!v.nodes.length) continue; bad++; console.log(`${scheme}/${size}/${name}: [${v.impact}] ${v.id} (${v.nodes.length}) ${v.nodes[0].target.join(' ')} :: ${v.nodes[0].failureSummary?.split('\n')[1] ?? ''}`.slice(0, 260)); }
    });
  }
  await ctx.close();
}
// Loading transitions: scan while the placeholder is showing.
for (const [size, vp] of [['desktop', {width: 1360, height: 900}], ['mobile', {width: 390, height: 844}]]) {
  const ctx = await browser.newContext({viewport: vp, reducedMotion: 'reduce'});
  for (const [name, url] of pages.filter(([n]) => ['home', 'organizer', 'expert', 'pass', 'operator'].includes(n))) {
    await scanPage(ctx, `loading/${size}/${name}`, async p => {
    await p.addInitScript(() => { const f = window.fetch; window.fetch = (...a) => new Promise(r => setTimeout(r, 4000)).then(() => f(...a)); });
    await p.goto(origin + url, {waitUntil: 'commit'}); const shown = await p.waitForSelector('[aria-busy="true"]', {timeout: 8000}).then(() => true).catch(() => false);
    if (!shown) throw Error('Loading state was not observed');
    await p.evaluate(axe);
    const res = await scan(p);
    for (const v0 of res.violations.filter(v => ['serious', 'critical', 'moderate'].includes(v.impact))) { const v = {...v0, nodes: v0.nodes.filter(n => !n.target.join(' ').includes('fixture-bar'))}; if (!v.nodes.length) continue; bad++; console.log(`loading/${size}/${name}: [${v.impact}] ${v.id} (${v.nodes.length}) ${v.nodes[0].target.join(' ')}`); }
    });
  }
  await ctx.close();
}
console.log(`${bad} findings, ${errors} incomplete scans`);
await browser.close();
process.exitCode = bad || errors ? 1 : 0;
