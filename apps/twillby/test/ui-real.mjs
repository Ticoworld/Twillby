// Real-API journeys (no fixtures): sponsor -> customer -> expert -> customer -> sponsor, at desktop and mobile.
// Needs the isolated stack from test/real-api-local.mjs; REAL_API_INFO points at the JSON it writes.
import {mkdirSync, existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
const info = JSON.parse(readFileSync(process.env.REAL_API_INFO, 'utf8'));
const origin = info.origin;
const out = join(process.cwd(), '..', '..', 'docs', 'evidence', 'screenshots', 'real');
mkdirSync(out, {recursive: true});
const exe = [process.env.TWILLBY_CHROME_EXECUTABLE, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean).find(p => existsSync(p));
const sizes = {desktop: {width: 1360, height: 900}, mobile: {width: 390, height: 844}};
const only = process.env.SIZE?.split(',') ?? Object.keys(sizes);
const browser = await chromium.launch({executablePath: exe});
const GOAL = 'A successful first request in production';
let failures = 0; const pages = [];

async function open(size, role) {
  const ctx = await browser.newContext({viewport: sizes[size], deviceScaleFactor: size === 'mobile' ? 2 : 1, reducedMotion: 'reduce', hasTouch: size === 'mobile'});
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && !/404|403|409|400/.test(m.text()) && errors.push(m.text()));
  let n = 0;
  page.shot = async label => { await page.waitForTimeout(400); await page.screenshot({path: join(out, `${size}-${role}-${String(++n).padStart(2, '0')}-${label}.png`)}).catch(() => {}); };
  page.errors = errors; page.role = role; page.size = size; pages.push(page);
  return page;
}
async function signIn(p, email, create) {
  await p.goto(`${origin}/app`);
  await p.getByRole('button', {name: create ? /Create a campaign|Accept sponsored access|Start|Sign in/ : 'Sign in'}).first().click();
  if (create) { const sw = p.getByRole('button', {name: /New here/}); if (await sw.count()) await sw.click(); await p.getByLabel(/name/i).first().fill('Test Customer').catch(() => {}); }
  await p.getByLabel('Email').fill(email);
  await p.getByLabel('Password').fill(info.password);
  await p.locator('form').getByRole('button', {name: create ? 'Create account' : 'Sign in', exact: true}).click();
  await p.getByRole('button', {name: 'Account menu'}).waitFor({timeout: 20000});
}

const journey = async (size, tag) => {
  const customerEmail = `customer-${tag}-${Date.now()}@test.invalid`;
  /* sponsor: goal, funded invitation */
  const sp = await open(size, 'sponsor');
  await signIn(sp, info.sponsorEmail);
  await sp.goto(`${origin}/app/organizer`);
  await sp.getByRole('heading', {name: /Commerce fixture|Northwind API/}).waitFor(); await sp.shot('organizer');
  const goal = sp.getByLabel('What counts as activated?');
  if (await goal.count()) { await goal.fill(GOAL); await sp.getByRole('button', {name: 'Save goal'}).click(); await sp.getByText('Goal saved').waitFor(); }
  await sp.getByText(GOAL).first().waitFor(); await sp.shot('goal');
  await sp.getByRole('button', {name: 'Invite a customer'}).first().click();
  await sp.getByLabel('Allowance per customer').fill('0.000004');
  for (const t of [/Integration help/, /Configuration review/]) await sp.locator('dialog').getByText(t).first().click();
  await sp.shot('terms');
  await sp.getByRole('button', {name: 'Create invitation'}).click();
  const link = await sp.getByLabel('Invitation link').inputValue();
  if (!/\/app\/join\//.test(link)) throw Error('no invitation link');
  await sp.shot('link');
  const path = new URL(link).pathname;
  return {sp, path, customerEmail};
};

for (const size of only) {
  try {
    const {sp, path, customerEmail} = await journey(size, size);
    console.log('PASS sponsor-setup', size);
    /* customer joins */
    const cu = await open(size, 'customer');
    await signIn(cu, customerEmail, true);
    await cu.goto(origin + path);
    await cu.getByRole('button', {name: 'Accept sponsored access'}).click();
    await cu.getByText("You're in").waitFor({timeout: 15000});
    await cu.getByText(/Shared across every expert/).waitFor(); await cu.shot('arrived');
    console.log('PASS customer-join', size);
    /* customer files a problem and asks for a written review */
    await cu.getByRole('button', {name: 'Get help now'}).click();
    await cu.getByLabel('What is blocking you?').fill('Sign-in loops after redirect. After the OAuth callback the app returns to the login page.');
    await cu.getByLabel(/Ticket or reference/).fill('SUP-7001');
    await cu.shot('problem');
    await cu.getByRole('button', {name: 'Choose an expert'}).click();
    await cu.getByRole('button', {name: /Configuration review/}).click();
    await cu.shot('service');
    await cu.getByRole('button', {name: /Request review/}).first().click();
    await cu.getByText('Your problem').first().waitFor(); await cu.shot('checkout');
    await cu.getByRole('button', {name: 'Authorize and continue'}).click();
    await cu.waitForURL(/activity/, {timeout: 20000}); await cu.shot('review-page');
    console.log('PASS customer-authorize', size, cu.url());
    /* customer sends the material; the provider worker holds the funds */
    await cu.getByLabel('Paste the config, code or logs').fill(['app.config: callbackUrl = "https://app.example.com/auth/callback"', 'redirect = "/login"', 'session.cookie.sameSite = "strict"', '// sign-in returns to the login page after the callback'].join('\n'));
    await cu.shot('brief-filled');
    await cu.getByRole('button', {name: 'Send to the expert'}).click();
    await cu.getByText(/Funds held|held|Provider/i).first().waitFor({timeout: 30000}); await cu.shot('submitted');
    console.log('PASS customer-brief', size);
    /* expert: sees the problem, delivers */
    const ex = await open(size, 'expert');
    await signIn(ex, info.providerEmail);
    await ex.goto(origin + '/app/provider');
    await ex.getByRole('button', {name: /Configuration review/}).first().waitFor({timeout: 20000}); await ex.shot('desk');
    if (size === 'mobile') await ex.getByRole('button', {name: /Configuration review/}).first().click();
    await ex.getByText('Sign-in loops after redirect').first().waitFor(); await ex.getByText('SUP-7001').first().waitFor(); await ex.shot('case');
    await ex.getByRole('link', {name: /Open and deliver|Receipt and details|Open room/}).first().click();
    await ex.getByLabel('Main findings').waitFor({timeout: 60000}); await ex.shot('deliver-form');
    await ex.getByLabel('Main findings').fill('The callback URL is registered without the trailing slash, so the session cookie is rejected and the app redirects to login.');
    await ex.getByLabel('What works well').fill('The redirect configuration is otherwise consistent.');
    await ex.getByLabel('Next steps and verification').fill('Register the exact callback URL, set sameSite to lax, then repeat the sign-in and confirm you land on the dashboard.');
    await ex.getByRole('button', {name: 'Publish delivery'}).click();
    await ex.getByText(/Delivered|delivery/i).first().waitFor({timeout: 20000}); await ex.shot('delivered');
    console.log('PASS expert-delivers', size);
    /* customer accepts and reports */
    await cu.reload();
    await cu.getByRole('button', {name: 'Accept and release payment'}).waitFor({timeout: 30000}); await cu.shot('delivery');
    await cu.getByRole('button', {name: 'Accept and release payment'}).click();
    await cu.getByText('Did this get you unstuck?').waitFor({timeout: 60000}); await cu.shot('settled');
    await cu.getByLabel('What now works?').fill('Sign-in now lands on the dashboard.');
    await cu.getByRole('button', {name: 'Save my answer'}).click();
    await cu.getByText('You reported it resolved').waitFor(); await cu.shot('reported');
    console.log('PASS customer-report', size);
    /* sponsor confirms; persisted */
    await sp.goto(origin + '/app/organizer');
    await sp.getByRole('link', {name: 'Outcomes'}).click();
    await sp.getByRole('button', {name: /Sign-in loops after redirect/}).first().click(); await sp.shot('case');
    await sp.getByLabel('Evidence').first().fill('Reproduced the sign-in after the fix.');
    await sp.getByRole('button', {name: 'Record'}).first().click();
    await sp.getByText('You confirmed it is resolved').waitFor({timeout: 10000});
    await sp.reload(); await sp.getByRole('link', {name: 'Outcomes'}).click();
    await sp.getByText('Sponsor confirmed').first().waitFor({timeout: 15000}); await sp.shot('metrics');
    await cu.reload(); await cu.getByText('Sponsor confirmed it is resolved').first().waitFor(); await cu.shot('persisted');
    console.log('PASS sponsor-confirms-persisted', size);
    await ex.context().close();
    await sp.context().close(); await cu.context().close();
  } catch (e) {
    failures++; console.log('FAIL', size, String(e.stack).split('\n').slice(0, 5).join(' | '));
    for (const pg of pages) { await pg.screenshot({path: join(out, `${pg.size}-${pg.role}-FAIL.png`)}).catch(() => {}); console.log(pg.role, pg.url(), pg.errors.slice(0, 3)); }
  }
}
await browser.close();
process.exit(failures ? 1 : 0);
