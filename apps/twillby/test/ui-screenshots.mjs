// Captures the redesigned frontend against dev fixtures. Run with the fixture dev server up:
//   VITE_TWILLBY_FIXTURES=1 npx vite --port 5199   then   node test/ui-screenshots.mjs [outDir]
import {mkdirSync, existsSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
const origin = process.env.UI_ORIGIN ?? 'http://127.0.0.1:5199';
const out = process.argv[2] ?? join(process.cwd(), '..', '..', 'docs', 'evidence', 'screenshots', 'ui');
mkdirSync(out, {recursive: true});
const exe = [process.env.TWILLBY_CHROME_EXECUTABLE, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean).find(p => existsSync(p));
const C = '00000000-0000-4000-8000-0000000000';
const prog = `/app/communities/${C}10/programmes/${C}20`;
const sizes = {mobile: {width: 390, height: 844}, tablet: {width: 820, height: 1100}, desktop: {width: 1360, height: 900}};
const browser = await chromium.launch({executablePath: exe});
async function shot(name, scenario, size, path, steps, scheme = 'light') {
  const ctx = await browser.newContext({viewport: sizes[size], colorScheme: scheme, deviceScaleFactor: size === 'mobile' ? 2 : 1, reducedMotion: 'reduce'});
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`${origin}${path}?fixture=${scenario}`); await page.waitForTimeout(900);
  if (steps) await steps(page);
  await page.waitForTimeout(500);
  await page.screenshot({path: join(out, `${name}-${size}.png`), fullPage: false});
  if (errors.length) console.log('ERRORS', name, size, errors.slice(0, 3));
  await ctx.close();
}
const plan = [
  ['landing', 'signedout', '/', null],
  ['landing-signup', 'signedout', '/', async p => { await p.getByRole('button', {name: 'Create a campaign'}).click(); }],
  ['home', 'member', '/app', null],
  ['home-new', 'new', '/app', null],
  ['home-public', 'public', '/app', null],
  ['explore', 'member', '/app/explore', null],
  ['community', 'member', `/app/communities/${C}10`, null],
  ['service', 'member', `${prog}/services/${C}30`, null],
  ['checkout', 'member', `${prog}/services/${C}30`, async p => { await p.getByRole('button', {name: 'Join session'}).click(); }],
  ['contribute', 'member', `${prog}/opportunities/${C}40`, null],
  ['resource-receipt', 'member', `${prog}/activity/${C}50`, null],
  ['money', 'member', '/app/wallet', null],
  ['money-nonaccount', 'public', '/app/wallet', null],
  ['organizer', 'organizer', '/app/organizer', null],
  ['organizer-access', 'organizer', '/app/organizer', async p => { await p.getByRole('button', {name: 'Recipients'}).click(); }],
  ['provider', 'provider', '/app/provider', null],
  ['session-live', 'member', `${prog}/services/${C}30`, async p => {
    await p.getByRole('button', {name: 'Join session'}).click(); await p.getByRole('button', {name: 'Authorize and continue'}).click();
    await p.waitForURL(/activity/); await p.waitForTimeout(600); await p.getByRole('button', {name: /Join session/}).click().catch(() => {}); await p.waitForTimeout(7500);
  }],
];
const only = process.env.ONLY?.split(',');
for (const [name, scenario, path, steps] of plan) {
  if (only && !only.includes(name)) continue;
  for (const size of Object.keys(sizes)) await shot(name, scenario, size, path, steps, name === 'home' && size === 'desktop' ? 'dark' : 'light');
  console.log('captured', name);
}
await shot('home-dark', 'member', 'mobile', '/app', null, 'dark');
await browser.close();
