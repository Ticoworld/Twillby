// End-to-end workflow checks against dev fixtures, at desktop and mobile. Each flow asserts visible outcomes and saves a
// screenshot per step. Run with the fixture dev server up:  node test/ui-flows.mjs   (FLOW=name,name to filter)
import {mkdirSync, existsSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
const origin = process.env.UI_ORIGIN ?? 'http://127.0.0.1:5199';
const out = join(process.cwd(), '..', '..', 'docs', 'evidence', 'screenshots', 'flows');
mkdirSync(out, {recursive: true});
const exe = [process.env.TWILLBY_CHROME_EXECUTABLE, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean).find(p => existsSync(p));
const C = '00000000-0000-4000-8000-0000000000';
const prog = `/app/communities/${C}10/programmes/${C}20`;
const sizes = {desktop: {width: 1360, height: 900}, mobile: {width: 390, height: 844}};
const browser = await chromium.launch({executablePath: exe});
let failures = 0;

const flows = {
  async campaign(p, s) {
    await p.goto(`${origin}/app/organizer?fixture=campaign`);
    await p.getByRole('button', {name: /Create a campaign/}).click();
    await p.getByLabel('Your company or project').fill('Acme API');
    await p.getByLabel('Campaign name').fill('First deploy help');
    await s('goal');
    await p.getByRole('button', {name: 'First deploy', exact: true}).click();
    await p.getByLabel('How you will know it worked').fill('First successful API call in production');
    await p.getByRole('button', {name: 'Continue'}).click();
    await p.getByLabel('Total budget').fill('0.5');
    await p.getByLabel('Per person').fill('0.05');
    await p.getByText(/10 people can be fully covered/).waitFor();
    await s('budget');
    await p.getByRole('button', {name: 'Continue'}).click();
    await p.getByRole('heading', {name: 'Who can help?'}).waitFor(); await s('experts');
    await p.getByRole('button', {name: 'Continue'}).click();
    await p.getByRole('button', {name: 'Open campaign'}).click();
    await p.getByRole('heading', {name: 'Your campaign is live'}).waitFor({timeout: 8000});
    if (!(await p.getByLabel('Invitation link').inputValue()).includes('/app/join/')) throw Error('no invite link');
    await s('live');
  },
  async invite(p, s) {
    await p.goto(`${origin}/app/join/${'a'.repeat(43)}?fixture=invite`);
    await p.getByRole('heading', {name: /set aside expert help/}).waitFor(); await s('preview');
    await p.getByRole('button', {name: 'Accept sponsored access'}).click();
    await p.getByText("You're in").waitFor(); await p.getByText(/Sponsored for you/).waitFor(); await s('arrived');
    await p.getByRole('button', {name: 'Get help now'}).click();
    await p.getByRole('button', {name: 'Sign-in'}).click();
    await p.getByLabel('In one line').fill('Sign-in loops after redirect');
    await p.getByLabel('What happens').fill('After the OAuth callback the app returns to the login page.');
    await s('brief');
    await p.getByRole('button', {name: 'Choose an expert'}).click();
    await s('pick');
    await p.getByRole('button', {name: /Northlight Studio.*Turn an idea/}).click();
    await p.getByRole('button', {name: /Join session|Start/}).first().click();
    await p.getByText('Your brief').first().waitFor(); await s('checkout');
    await p.getByRole('button', {name: 'Authorize and continue'}).click();
    await p.waitForURL(/activity/); await p.getByText('Sign-in loops after redirect').first().waitFor(); await s('session');
  },
  async expert(p, s, size) {
    await p.goto(`${origin}/app/provider?fixture=provider`);
    await p.getByText('Sign-in loops after redirect').first().waitFor();
    if (size === 'mobile') await p.getByRole('button', {name: /Sign-in loops after redirect/}).click();
    await p.getByText('Their blocker').first().waitFor(); await s('active-case');
    if (size === 'mobile') await p.keyboard.press('Escape');
    await p.getByRole('button', {name: /Deploy fails on build step/}).click();
    await p.getByText('Build container runs out of memory').first().waitFor(); await s('requested-case');
    if (size === 'mobile') await p.keyboard.press('Escape');
    await p.getByRole('button', {name: /API key rejected in production/}).click();
    await p.getByText('Confirmed resolved').first().waitFor(); await s('finished-case');
  },
  async resolution(p, s) {
    await p.goto(`${origin}/app?fixture=member`);
    await p.getByText('Did the expert get you unstuck?').waitFor(); await s('nudge');
    await p.getByRole('button', {name: 'Yes', exact: true}).click();
    await p.getByText('Did the expert get you unstuck?').waitFor({state: 'detached', timeout: 6000}); await s('answered');
  },
  async report(p, s) {
    await p.goto(`${origin}/app/organizer?fixture=organizer`);
    await p.getByRole('button', {name: 'Outcomes'}).click();
    await p.getByText('Cost per resolved blocker').first().waitFor();
    await p.getByText(/2 confirmed resolved/).waitFor(); await s('report');
    await p.getByRole('button', {name: 'Not resolved', exact: true}).click();
    await p.getByText('Webhook signature mismatch').waitFor(); await s('filtered');
  },
  async external(p, s) {
    const ch = 'b'.repeat(43);
    await p.goto(`${origin}${prog}/services/${C}32?fixture=member&planner=${ch}`);
    await p.getByRole('heading', {name: /is asking to buy this/}).waitFor();
    await p.getByText(/Sponsored access/).waitFor(); await s('approve');
    await p.getByRole('button', {name: 'Approve purchase'}).click();
    await p.waitForURL(/returned=1/, {timeout: 15000});
    await s('returned');
  },
  async 'external-failure'(p, s) {
    const ch = 'c'.repeat(43);
    await p.goto(`${origin}${prog}/services/${C}32?fixture=member&failpay=1&planner=${ch}`);
    await p.getByRole('button', {name: 'Approve purchase'}).click();
    await p.getByText('The payment did not go through.').waitFor({timeout: 10000}); await s('failed');
    if (p.url().includes('returned=1')) throw Error('must not return to the app after a failed payment');
  },
  async recovery(p, s) {
    await p.goto(`${origin}/app?fixture=member&apifail=1`);
    await p.getByText(/did not load completely/).waitFor(); await s('degraded');
    await p.goto(`${origin}/app?fixture=member`);
    await p.getByText(/Good (morning|afternoon|evening)|Still up/).waitFor();
    await p.context().setOffline(true);
    await p.evaluate(() => window.dispatchEvent(new Event('offline')));
    await p.getByText(/You are offline/).waitFor(); await s('offline');
    await p.context().setOffline(false);
    await p.evaluate(() => window.dispatchEvent(new Event('online')));
    await p.getByText(/You are offline/).waitFor({state: 'detached'}); await s('back-online');
  },
  async 'invalid-invite'(p, s) {
    await p.goto(`${origin}/app/join/short?fixture=member`);
    await p.getByRole('heading', {name: 'This link is not valid'}).waitFor(); await s('invalid');
  },
};

const only = process.env.FLOW?.split(',');
for (const [name, flow] of Object.entries(flows)) {
  if (only && !only.includes(name)) continue;
  for (const [size, viewport] of Object.entries(sizes)) {
    const ctx = await browser.newContext({viewport, deviceScaleFactor: size === 'mobile' ? 2 : 1, reducedMotion: 'reduce', hasTouch: size === 'mobile'});
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && !/404|No fixture/.test(m.text()) && errors.push(m.text()));
    let n = 0; const step = async label => { await page.waitForTimeout(450); await page.screenshot({path: join(out, `${name}-${size}-${++n}-${label}.png`)}); };
    try { await flow(page, step, size); console.log('PASS', name, size, errors.length ? 'console:' + errors.slice(0, 2) : ''); }
    catch (e) { failures++; console.log('FAIL', name, size, String(e.message).split('\n')[0]); await page.screenshot({path: join(out, `${name}-${size}-FAIL.png`)}); }
    await ctx.close();
  }
}
await browser.close();
process.exit(failures ? 1 : 0);
