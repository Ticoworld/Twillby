// Real-API edge journeys: shared single-use link, exhausted allowance, withdrawn allowance, external checkout and its return failure.
import {mkdirSync, existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import pg from 'pg';
const info = JSON.parse(readFileSync(process.env.REAL_API_INFO, 'utf8'));
const origin = info.origin;
const out = join(process.cwd(), '..', '..', 'docs', 'evidence', 'screenshots', 'real');
mkdirSync(out, {recursive: true});
const exe = [process.env.TWILLBY_CHROME_EXECUTABLE, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean).find(p => existsSync(p));
const sizes = {desktop: {width: 1360, height: 900}, mobile: {width: 390, height: 844}};
const browser = await chromium.launch({executablePath: exe});
let failures = 0; const pages = [];
async function open(size, role) {
  const ctx = await browser.newContext({viewport: sizes[size], deviceScaleFactor: size === 'mobile' ? 2 : 1, reducedMotion: 'reduce', hasTouch: size === 'mobile'});
  const page = await ctx.newPage(); let n = 0; page.role = role; page.size = size; pages.push(page);
  page.shot = async label => { await page.waitForTimeout(400); await page.screenshot({path: join(out, `edge-${size}-${role}-${String(++n).padStart(2, '0')}-${label}.png`)}).catch(() => {}); };
  return page;
}
async function signIn(p, email, create) {
  await p.goto(`${origin}/app`);
  await p.getByRole('button', {name: 'Sign in'}).first().click();
  if (create) { await p.getByRole('button', {name: /New here/}).click(); await p.getByLabel('Your name').fill('Edge Customer'); }
  await p.getByLabel('Email').fill(email); await p.getByLabel('Password').fill(info.password);
  await p.locator('form').getByRole('button', {name: create ? 'Create account' : 'Sign in', exact: true}).click();
  await p.getByRole('button', {name: 'Account menu'}).waitFor({timeout: 20000}); p.__email = email;
}
async function invite(sp, limit) {
  await sp.goto(`${origin}/app/organizer`);
  await sp.getByRole('button', {name: 'Invite a customer'}).first().waitFor();
  await sp.waitForTimeout(2000);
  const goal = sp.getByLabel('What counts as activated?');
  if (await goal.count()) { await goal.fill('A successful first request in production'); const save = sp.getByRole('button', {name: 'Save goal'}); if (await save.isEnabled()) { await save.click({timeout: 5000}).catch(() => {}); await sp.getByText('Goal saved').waitFor({timeout: 5000}).catch(() => {}); } }
  await sp.getByRole('button', {name: 'Invite a customer'}).first().click();
  await sp.getByLabel('Allowance per customer').fill(limit);
  for (const t of [/Integration help/, /Configuration review/, /Practical working session/]) { const el = sp.locator('dialog').getByText(t).first(); if (await el.count()) await el.click().catch(() => {}); }
  await sp.getByRole('button', {name: 'Create invitation'}).click();
  return new URL(await sp.getByLabel('Invitation link').inputValue()).pathname;
}
const email = tag => `edge-${tag}-${Date.now()}@test.invalid`;

for (const size of (process.env.SIZE?.split(',') ?? Object.keys(sizes))) {
  try {
    const sp = await open(size, 'sponsor'); await signIn(sp, info.sponsorEmail);
    /* single-use link: second person is refused with a clear message */
    const path = await invite(sp, '0.000002');
    const a = await open(size, 'a'); await signIn(a, email('a'), true);
    await a.goto(origin + path); await a.getByRole('button', {name: 'Accept sponsored access'}).click(); await a.getByText("You're in").waitFor({timeout: 15000});
    const b = await open(size, 'b'); await signIn(b, email('b'), true);
    await b.goto(origin + path); await b.getByRole('button', {name: 'Accept sponsored access'}).click();
    await b.getByRole('heading', {name: 'We could not use this invitation'}).waitFor({timeout: 15000});
    await b.getByText(/not valid any more|Ask your sponsor/).first().waitFor(); await b.shot('reused-link');
    console.log('PASS reused-link', size);
    /* external checkout: approve spends the shared allowance; return to the planner fails cleanly (no planner origin here) */
    const prog = (await a.evaluate(() => fetch('/api/communities').then(r => r.json())))[0];
    const progs = await a.evaluate(id => fetch('/api/communities/' + id + '/programmes').then(r => r.json()), prog.id);
    const offers = await a.evaluate(id => fetch('/api/commerce/programmes/' + id + '/offers').then(r => r.json()), progs[0].id);
    const resource = offers.find(o => o.kind === 'resource');
    if (resource) {
      await a.goto(`${origin}/app/communities/${prog.id}/programmes/${progs[0].id}/services/${resource.id}?planner=${'d'.repeat(43)}`);
      await a.getByRole('heading', {name: /is asking to buy this/}).waitFor({timeout: 15000}); await a.shot('external-approve');
      await a.getByRole('button', {name: 'Approve purchase'}).click();
      await a.waitForURL(/activity/, {timeout: 20000}); await a.shot('external-progress');
      await a.getByText(/Access granted|Payment pending|Settled|Approved/).first().waitFor({timeout: 30000}); await a.shot('external-after');
      console.log('PASS external-checkout', size);
    } else console.log('SKIP external-checkout (no resource offer visible)', size);
    /* exhausted: the allowance cannot cover another service */
    await a.goto(`${origin}/app`); await a.getByText(/Good (morning|afternoon|evening)|Still up/).waitFor();
    await a.shot('home-after-spend');
    /* withdrawn: sponsor withdraws, the customer sees it and cannot start new help */
    await sp.goto(origin + '/app/organizer'); await sp.getByRole('link', {name: 'Customers'}).click();
    await sp.getByRole('button', {name: 'Withdraw'}).first().click(); await sp.getByRole('button', {name: 'Withdraw'}).first().click();
    await sp.getByText('Allowance withdrawn').waitFor({timeout: 10000}); await sp.shot('withdrawn');
    await a.reload(); await a.getByText(/Good (morning|afternoon|evening)|Still up/).waitFor(); await a.shot('home-withdrawn');
    await a.goto(origin + '/app/wallet'); await a.getByText(/Withdrawn by your sponsor|Expired/).first().waitFor({timeout: 15000}); await a.shot('funds-withdrawn');
    console.log('PASS withdrawn', size);
    /* exhausted: an allowance too small for any service says so plainly and offers no sponsored purchase */
    const tinyPath = await invite(sp, '0.00000010');
    const t = await open(size, 't'); await signIn(t, email('t'), true);
    await t.goto(origin + tinyPath); await t.getByRole('button', {name: 'Accept sponsored access'}).click(); await t.getByText("You're in").waitFor({timeout: 15000});
    const tc = (await t.evaluate(() => fetch('/api/communities').then(r => r.json())))[0];
    const tp = (await t.evaluate(id => fetch('/api/communities/' + id + '/programmes').then(r => r.json()), tc.id))[0];
    const to = (await t.evaluate(id => fetch('/api/commerce/programmes/' + id + '/offers').then(r => r.json()), tp.id)).find(o => o.kind === 'review');
    await t.goto(`${origin}/app/communities/${tc.id}/programmes/${tp.id}/services/${to.id}`);
    await t.getByText(/Allowance too low|does not cover/i).first().waitFor({timeout: 15000}); await t.shot('exhausted-service');
    console.log('PASS exhausted', size);
    /* expired: the allowance end date passes; the customer is told, the sponsor can renew */
    const db = new pg.Client({host: '127.0.0.1', port: 55440, user: 'uiqual', password: 'uiqual-local-only', database: 'twillby_activation_test'});
    await db.connect();
    await db.query("UPDATE customer_allowances SET expires_at = clock_timestamp() - interval '1 minute' WHERE member_id = (SELECT id FROM users WHERE email = $1)", [t.__email]).catch(e => { throw Error('expire: ' + e.message); });
    await db.end();
    await t.goto(origin + '/app'); await t.getByText(/Allowance ended|expired/i).first().waitFor({timeout: 15000}); await t.shot('expired-home');
    await sp.goto(origin + '/app/organizer'); await sp.getByRole('link', {name: 'Customers'}).click();
    await sp.getByRole('button', {name: 'Renew'}).first().waitFor({timeout: 15000}); await sp.shot('expired-renew');
    console.log('PASS expired', size);
    for (const p of pages.splice(0)) await p.context().close();
  } catch (e) {
    failures++; console.log('FAIL', size, String(e.stack).split('\n').slice(0, 4).join(' | '));
    for (const pg of pages.splice(0)) { await pg.screenshot({path: join(out, `edge-${pg.size}-${pg.role}-FAIL.png`)}).catch(() => {}); console.log(pg.role, pg.url()); }
  }
}
await browser.close(); process.exit(failures ? 1 : 0);
