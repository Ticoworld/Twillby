// Visual QA for the landing page: hero phases and every section, light/dark, desktop/mobile. Writes PNGs to OUT.
import {chromium} from 'playwright-core';
import {mkdirSync} from 'node:fs';
const origin = process.env.ORIGIN || 'http://127.0.0.1:5199';
const out = process.env.OUT || 'landing-shots'; mkdirSync(out, {recursive: true});
const b = await chromium.launch({executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const sets = (process.env.SETS || 'desktop-light').split(',');
for (const set of sets) {
  const [kind, scheme] = set.split('-');
  const vp = kind === 'mobile' ? {width: 390, height: 844} : {width: 1440, height: 900};
  const p = await (await b.newContext({viewport: vp, colorScheme: scheme, deviceScaleFactor: 1})).newPage();
  const errors = []; p.on('pageerror', e => errors.push(String(e))); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await p.goto(origin + '/?fixture=signedout'); await p.waitForTimeout(1200);
  await p.screenshot({path: `${out}/${set}-top.png`});
  for (let i = 0; i < 4; i++) { await p.locator('.sc-steps button').nth(i).click(); await p.waitForTimeout(2600); await p.screenshot({path: `${out}/${set}-hero-${i}.png`}); }
  const h = await p.evaluate(() => document.documentElement.scrollHeight);
  let n = 0; for (let y = vp.height * 0.7; y < h + vp.height; y += vp.height * 0.85) { await p.evaluate(v => window.scrollTo(0, v), y); await p.waitForTimeout(1900); await p.screenshot({path: `${out}/${set}-s${String(n++).padStart(2, '0')}.png`}); }
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  console.log(set, 'pageHeight', h, 'horizontalOverflow', overflow, 'errors', errors.length ? errors.slice(0, 3) : 'none');
}
await b.close();
