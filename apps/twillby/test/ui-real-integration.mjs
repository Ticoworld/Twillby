// Real-API business integration: sponsor creates a key in the dashboard, a "software company" server calls the handoff,
// a signed-out customer sees the preview, joins, and the sponsor tops up and revokes. Run after real-api-restart.sh.
import {mkdirSync, existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
const info = JSON.parse(readFileSync(process.env.REAL_API_INFO, 'utf8'));
const origin = info.origin;
const out = join(process.cwd(), '..', '..', 'docs', 'evidence', 'screenshots', 'real');
mkdirSync(out, {recursive: true});
const exe = [process.env.TWILLBY_CHROME_EXECUTABLE, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean).find(p => existsSync(p));
const sizes = {desktop: {width: 1360, height: 900}, mobile: {width: 390, height: 844}};
const browser = await chromium.launch({executablePath: exe});
let failures = 0;
async function open(size, role) {
  const ctx = await browser.newContext({viewport: sizes[size], deviceScaleFactor: size === 'mobile' ? 2 : 1, reducedMotion: 'reduce', hasTouch: size === 'mobile'});
  const page = await ctx.newPage(); let n = 0;
  page.shot = async label => { await page.waitForTimeout(400); await page.screenshot({path: join(out, `integration-${size}-${role}-${String(++n).padStart(2, '0')}-${label}.png`)}).catch(() => {}); };
  return page;
}
const handoff = (secret, requestKey) => fetch(origin + '/api/sponsor-integrations/handoff', {method: 'POST', headers: {Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json'}, body: JSON.stringify({requestKey, issue: 'Stock webhook retries overwrite current inventory.'})});

for (const size of (process.env.SIZE?.split(',') ?? Object.keys(sizes))) {
  let sp;
  try {
    sp = await open(size, 'sponsor');
    await sp.goto(`${origin}/app`); await sp.getByRole('button', {name: 'Sign in'}).first().click();
    await sp.getByLabel('Email').fill(info.sponsorEmail); await sp.getByLabel('Password').fill(info.password);
    await sp.locator('form').getByRole('button', {name: 'Sign in', exact: true}).click();
    await sp.getByRole('button', {name: 'Account menu'}).waitFor({timeout: 20000});
    await sp.goto(`${origin}/app/organizer`);
    await sp.getByRole('heading', {name: 'Activation goal'}).waitFor({timeout: 20000});
    const goal = sp.getByLabel('What counts as activated?');
    if (await goal.count()) { await goal.fill('A successful first request in production'); await sp.getByRole('button', {name: 'Save goal'}).click(); await sp.getByText('Goal saved').waitFor(); }
    /* budget breakdown comes from the new budget fields */
    await sp.getByText('Available to assign').first().waitFor({timeout: 15000}); await sp.shot('budget');
    await sp.getByRole('link', {name: 'Product'}).click();
    await sp.getByLabel(/Per request/).fill('0.000002');
    await sp.getByLabel(/Where should customers return/).fill('https://relay.example.test/resume');
    await sp.getByRole('button', {name: 'Create key'}).click();
    await sp.getByText('Copy your key now. It is shown once.').waitFor({timeout: 15000});
    const secret = (await sp.locator('.secret code').innerText()).trim();
    await sp.shot('key');
    /* the sponsor's own server calls the handoff (no cookies, no Origin) */
    const key = 'ticket-' + Date.now() + '-attempt-1';
    const r1 = await handoff(secret, key); const j1 = await r1.json();
    if (r1.status !== 200 || !j1.url?.includes('/app/join/')) throw Error('handoff failed ' + r1.status + ' ' + JSON.stringify(j1));
    const j2 = await (await handoff(secret, key)).json();
    if (j2.url !== j1.url) throw Error('retry with the same key must return the same link');
    if ((await handoff('A'.repeat(43), key)).status !== 401) throw Error('unknown key must be refused');
    console.log('PASS handoff', size);
    /* signed-out customer sees the real preview, then creates an account and joins */
    const c = await open(size, 'customer');
    await c.goto(j1.url);
    await c.getByRole('heading', {name: /will pay an expert to get you unstuck/}).waitFor({timeout: 15000});
    await c.getByText('A successful first request in production').first().waitFor(); await c.shot('preview-signed-out');
    await c.getByRole('button', {name: 'Accept sponsored access'}).first().click();
    await c.getByLabel('Your name').fill('Handoff Customer');
    await c.getByLabel('Email').fill(`handoff-${size}-${Date.now()}@test.invalid`); await c.getByLabel('Password').fill(info.password);
    await c.locator('form').getByRole('button', {name: 'Create account', exact: true}).click();
    await c.getByRole('button', {name: 'Accept sponsored access'}).first().waitFor({timeout: 20000});
    await c.getByRole('heading', {name: /set aside expert help for you/}).waitFor();
    await c.getByRole('button', {name: 'Accept sponsored access'}).first().click();
    await c.getByText("You're in").waitFor({timeout: 15000});
    await c.getByRole('link', {name: /Back to relay.example.test/}).waitFor({timeout: 10000}); await c.shot('joined');
    console.log('PASS customer-join', size);
    /* the product server verifies the task and reports it; a returning customer gets a distinct case */
    const ms = await fetch(origin + '/api/sponsor-integrations/handoff/milestone', {method: 'POST', headers: {Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json'}, body: JSON.stringify({caseId: j1.caseId, requestKey: key, eventId: 'event-' + Date.now() + '-replay', evidence: 'Replay passed: final stock A=9, B=3.'})});
    const msj = await ms.json(); if (ms.status !== 200 || msj.time_to_milestone_seconds === undefined) throw Error('milestone failed ' + ms.status + ' ' + JSON.stringify(msj));
    const again = await (await fetch(origin + '/api/sponsor-integrations/handoff', {method: 'POST', headers: {Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json'}, body: JSON.stringify({requestKey: 'repeat-' + Date.now() + '-case-two', previousRequestKey: key, issue: 'Second problem: webhook retries.'})})).json();
    if (!again.url) throw Error('repeat handoff failed ' + JSON.stringify(again));
    await c.goto(again.url); await c.getByRole('button', {name: 'Accept sponsored access'}).first().click(); await c.getByText("You're in").waitFor({timeout: 15000}); await c.shot('repeat-case');
    console.log('PASS verified-milestone+repeat', size);
    /* sponsor sees the customer by name, tops the allowance up, then revokes the key */
    await sp.goto(`${origin}/app/organizer`); await sp.getByRole('link', {name: 'Customers'}).click();
    await sp.getByText('Handoff Customer').first().waitFor({timeout: 15000});
    await sp.getByRole('link', {name: 'Outcomes'}).click(); await sp.getByText('Verified outcomes').first().waitFor({timeout: 15000}); await sp.shot('verified');
    await sp.getByRole('link', {name: 'Customers'}).click();
    await sp.getByRole('button', {name: 'Add budget'}).first().click();
    await sp.getByLabel('Add (CKB)').fill('0.000001');
    await sp.locator('form').getByRole('button', {name: 'Add budget'}).click();
    await sp.getByText('Budget added').waitFor({timeout: 15000}); await sp.shot('topped-up');
    console.log('PASS top-up', size);
    /* expert onboarding: the sponsor creates an expert link, a new person joins as an expert */
    await sp.getByRole('link', {name: 'Experts', exact: true}).click();
    await sp.getByRole('button', {name: 'Create expert link'}).click();
    const expertUrl = await sp.getByLabel('Expert invitation link').inputValue(); await sp.shot('expert-link');
    const x = await open(size, 'expert');
    await x.goto(expertUrl); await x.getByRole('heading', {name: /invited to help customers get unstuck/}).waitFor({timeout: 15000});
    await x.getByRole('button', {name: 'Accept invitation'}).click();
    await x.getByLabel('Your name').fill('Expert Person'); await x.getByLabel('Email').fill(`expert-${size}-${Date.now()}@test.invalid`); await x.getByLabel('Password').fill(info.password);
    await x.locator('form').getByRole('button', {name: 'Create account', exact: true}).click();
    await x.getByRole('button', {name: 'Accept invitation'}).first().waitFor({timeout: 20000}); await x.getByRole('button', {name: 'Accept invitation'}).first().click();
    await x.getByRole('link', {name: 'Set up my expert profile'}).waitFor({timeout: 15000}); await x.shot('expert-joined');
    console.log('PASS expert-invite', size);
    await sp.getByRole('link', {name: 'Product'}).click();
    await sp.getByRole('button', {name: 'Revoke'}).first().click(); await sp.getByText('Key revoked').waitFor();
    if ((await handoff(secret, 'ticket-' + Date.now() + '-attempt-2')).status !== 401) throw Error('revoked key must be refused');
    console.log('PASS revoke', size);
  } catch (e) { failures++; await sp?.shot('FAIL'); console.log('FAIL', size, String(e.stack).split('\n').slice(0, 4).join(' | ')); }
}
await browser.close(); process.exit(failures ? 1 : 0);
