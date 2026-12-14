// End-to-end workflow checks against dev fixtures, at desktop and mobile. Each flow asserts visible outcomes and saves a
// screenshot per step. Run with the fixture dev server up:  node test/ui-flows.mjs   (FLOW=name,name to filter)
import {mkdirSync, existsSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
const origin = process.env.UI_ORIGIN ?? 'http://127.0.0.1:5199';
const out = process.env.TWILLBY_FLOW_SCREENSHOTS ?? join(process.cwd(), '..', '..', 'docs', 'evidence', 'screenshots', 'flows');
mkdirSync(out, {recursive: true});
const exe = [process.env.TWILLBY_CHROME_EXECUTABLE, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean).find(p => existsSync(p));
const C = '00000000-0000-4000-8000-0000000000';
const U = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const prog = `/app/communities/${C}10/programmes/${C}20`;
const sizes = {desktop: {width: 1360, height: 900}, mobile: {width: 390, height: 844}};
const browser = await chromium.launch({executablePath: exe});
let failures = 0;

const flows = {
  // A signed-out visit to a protected route must end in that workspace after signing in, including after signing out.
  async returnto(p) {
    const signIn = async () => {
      await p.getByRole('button', {name: 'Sign in', exact: true}).first().click();
      await p.getByLabel('Email').fill('expert@example.test');
      await p.getByLabel('Password').fill('fixture-password-only');
      await p.locator('form').getByRole('button', {name: 'Sign in', exact: true}).click();
    };
    for (const [route, mode] of [['/app/organizer', 'campaigns'], ['/app/provider', 'expert'], ['/app/wallet?for=payout', 'expert']]) {
      await p.goto(`${origin}${route}${route.includes('?') ? '&' : '?'}fixture=signedout`);
      await signIn();
      await p.locator('.shell.mode-' + mode + ' main h1, .shell.mode-' + mode + ' main h2').first().waitFor();
      if (!p.url().includes(route.split('?')[0])) throw Error('signed in to ' + p.url() + ' instead of ' + route);
    }
    await p.getByRole('button', {name: 'Account menu'}).click();
    await p.getByRole('menuitem', {name: 'Sign out'}).click();
    await p.getByRole('heading', {name: /got stuck/}).waitFor();
  },
  async campaign(p, s) {
    await p.goto(`${origin}/app/organizer?fixture=campaign`);
    await p.getByRole('button', {name: /Create a campaign/}).click();
    await p.getByLabel('Your company or project').fill('Acme API');
    await p.getByLabel('Campaign name').fill('First deploy help');
    await p.getByRole('button', {name: 'First project deployed and live'}).click();
    await s('goal');
    await p.getByRole('button', {name: 'Continue'}).click();
    await p.getByLabel('Total budget').fill('0.5');
    await p.getByLabel('Allowance per customer').fill('0.05');
    await p.getByText(/10 customers can be fully covered/).waitFor();
    await s('budget');
    await p.getByRole('button', {name: 'Continue'}).click();
    await p.getByRole('button', {name: 'Open campaign'}).click();
    await p.getByRole('heading', {name: 'Your campaign is open'}).waitFor({timeout: 8000});
    await p.getByText('Invite an expert').filter({visible: true}).first().waitFor();
    await s('live');
  },
  async 'invite-customer'(p, s) {
    await p.goto(`${origin}/app/organizer?fixture=organizer`);
    await p.getByRole('link', {name: 'Customers'}).click();
    await p.getByText('Anyone with the link').first().waitFor(); await s('recipients');
    await p.getByRole('button', {name: 'Invite a customer'}).click();
    await p.getByLabel('Allowance for this customer').fill('0.05');
    await s('terms');
    await p.getByRole('button', {name: 'Create invitation'}).click();
    if (!(await p.getByLabel('Invitation link', {exact: true}).inputValue()).includes('/app/join/')) throw Error('no invite link');
    await s('link');
  },
  async integration(p, s) {
    await p.goto(`${origin}/app/organizer?fixture=organizer`);
    await p.getByRole('link', {name: 'Product'}).click();
    await p.getByRole('heading', {name: 'Add help to your product'}).waitFor();
    await s('setup');
    await p.getByLabel(/Per request/).fill('20');
    await p.getByRole('button', {name: 'Create key'}).click();
    await p.getByText('Copy your key now. It is shown once.').waitFor();
    await p.getByRole('button', {name: 'I have stored it'}).click();
    await p.getByRole('button', {name: 'Node'}).click();
    await p.getByText(/process.env.TWILLBY_KEY/).waitFor();
    await p.getByRole('button', {name: /Get expert help, paid by/}).click();
    await p.getByText('POST /api/sponsor-integrations/handoff').waitFor();
    await p.getByRole('button', {name: 'Redirect the customer'}).click();
    await p.getByRole('button', {name: 'Accept and describe my problem'}).waitFor(); await s('demo');
    await p.getByRole('button', {name: 'Revoke'}).first().click();
    await p.getByText('Revoked', {exact: true}).first().waitFor();
  },
  async 'invite-expert'(p, s) {
    await p.goto(`${origin}/app/organizer?fixture=organizer`);
    await p.getByRole('link', {name: 'Experts', exact: true}).click();
    await p.getByRole('heading', {name: 'Invite an expert'}).waitFor();
    await p.getByRole('button', {name: 'Create expert link'}).click();
    if (!(await p.getByLabel('Expert invitation link').inputValue()).includes('as=expert')) throw Error('no expert link'); await s('link');
    await p.goto(`${origin}/app/join/${'a'.repeat(43)}?fixture=invite&as=expert`);
    await p.getByRole('heading', {name: /invited to help customers succeed/}).waitFor(); await s('arrive');
    await p.getByRole('button', {name: 'Accept invitation'}).click();
    await p.getByRole('link', {name: 'Set up my expert profile'}).waitFor(); await s('joined');
  },
  async 'top-up'(p, s) {
    await p.goto(`${origin}/app/organizer?fixture=organizer`);
    await p.getByRole('link', {name: 'Customers'}).click();
    await p.getByText('Mara Lindqvist').first().waitFor();
    await p.getByRole('button', {name: 'Add budget'}).first().click();
    await p.getByLabel('Add (CKB)').fill('0.00001');
    await p.locator('form').getByRole('button', {name: 'Add budget'}).click();
    await p.getByText('Budget added').waitFor(); await s('added');
  },
  async 'funding-grant'(p, s) {
    await p.goto(`${origin}/app/organizer?fixture=campaign&grant=1`);
    await p.getByRole('button', {name: /Create a campaign|New campaign/}).first().click();
    await p.getByPlaceholder('e.g. Acme API').fill('Acme'); await p.getByPlaceholder('e.g. First deploy help').fill('First deploy');
    await p.getByRole('button', {name: 'First project deployed and live'}).click();
    await p.getByRole('button', {name: 'Continue'}).click();
    await p.getByText('Your own funded account').waitFor(); await s('choose');
    await p.getByRole('button', {name: /of testnet funding/}).click();
    await p.getByLabel('Total budget').waitFor(); await s('granted');
  },
  async 'funding-states'(p, s) {
    await p.goto(`${origin}/app/organizer?fixture=organizer&funding=dedicated`);
    await p.getByText('Your own funded account').waitFor(); await p.getByText('Available now').waitFor(); await p.getByText('Held for open help').waitFor(); await s('dedicated');
    await p.goto(`${origin}/app/organizer?fixture=organizer&funding=unavailable`);
    await p.getByText('Balance temporarily unavailable').waitFor();
    if (await p.getByText('0 CKB').filter({has: p.locator('.funding')}).count()) throw Error('an unreadable balance must not display as zero'); await s('unavailable');
    await p.goto(`${origin}/app/organizer?fixture=organizer`);
    await p.getByText('Twillby testnet funding').waitFor(); await p.getByText('Shared', {exact: true}).waitFor(); await s('shared');
  },
  async 'invite-preview'(p, s) {
    await p.goto(`${origin}/app/join/${'a'.repeat(43)}?fixture=invite`);
    await p.getByRole('heading', {name: /Relay will pay an expert to help you/}).waitFor(); await s('preview');
  },
  async invite(p, s) {
    await p.goto(`${origin}/app/join/${'a'.repeat(43)}?fixture=invite`);
    await p.getByRole('heading', {name: /will pay an expert to help you/}).waitFor(); await s('preview');
    await p.getByRole('button', {name: 'Accept and describe my problem'}).click();
    await p.getByRole('heading', {name: 'What are you stuck on?'}).waitFor(); await s('arrived');
    await p.getByLabel('What is blocking you?').fill('Stock sync overwrites newer inventory. After the OAuth callback the app returns to the login page.');
    await p.getByLabel(/Ticket or reference/).fill('SUP-2001');
    await s('brief');
    await p.getByRole('button', {name: /Choose session length|Request help/}).click();
    if (!/activity/.test(p.url())) { await p.getByRole('button', {name: /Join session|Start/}).first().click(); await p.getByRole('button', {name: /Start session|Request help/}).click(); }
    await p.waitForURL(/activity/); await p.getByText('Stock sync overwrites newer inventory').first().waitFor();
    await p.getByText('SUP-2001').first().waitFor(); await s('session');
  },
  async expert(p, s, size) {
    await p.goto(`${origin}/app/provider?fixture=provider`);
    await p.getByRole('button', {name: /Live debugging session/}).first().waitFor();
    if (size === 'mobile') await p.getByRole('button', {name: /Live debugging session/}).first().click();
    await p.getByText('Their problem').first().waitFor(); await s('active-case');
    if (size === 'mobile') await p.keyboard.press('Escape');
    await p.getByRole('button', {name: /Live debugging session/}).nth(1).click();
    await p.getByText('Their problem').first().waitFor(); await s('requested-case');
    if (size === 'mobile') await p.keyboard.press('Escape');
    await p.getByRole('button', {name: /Live debugging session/}).nth(2).click();
    await p.getByText(/Payment shows delivered work/).first().waitFor(); await s('finished-case');
  },
  async resolution(p, s) {
    await p.goto(`${origin}/app?fixture=member`);
    await p.getByRole('heading', {name: 'Stock sync overwrites newer inventory'}).waitFor(); await s('task');
    await p.getByRole('button', {name: 'Did this solve it?'}).click();
    await p.getByLabel('What now works?').fill('The first request now returns 200.');
    await s('report-form');
    await p.getByRole('button', {name: 'Save my answer'}).click();
    await p.getByRole('button', {name: 'Did this solve it?'}).waitFor({state: 'detached', timeout: 6000});
    await p.getByText(/awaiting sponsor/).first().waitFor(); await s('answered');
  },
  async report(p, s) {
    await p.goto(`${origin}/app/organizer?fixture=organizer`);
    await p.getByRole('link', {name: 'Outcomes'}).click();
    await p.getByText('Verified results').first().waitFor();
    await p.getByText('Sponsor confirmed').first().waitFor();
    await p.getByText('Time to verified result').waitFor(); await p.getByText('Where the money went', {exact: true}).click(); await p.getByRole('region', {name: 'Where your budget went'}).waitFor(); await p.getByText('in sponsored service spend').waitFor(); await s('report');
    await p.getByRole('button', {name: 'To review', exact: true}).click();
    await p.getByRole('button', {name: /Deploy fails on build step/}).click();
    await p.getByText('Has not reported yet').or(p.getByText('Says it is resolved')).first().waitFor();
    await p.getByLabel('Evidence').first().fill('Reproduced the fix on a clean environment.');
    await s('review');
    await p.getByRole('button', {name: 'Record'}).first().click();
    await p.getByText(/You confirmed it is resolved/).waitFor({timeout: 6000}); await s('confirmed');
  },
  async external(p, s) {
    const ch = 'b'.repeat(43);
    await p.goto(`${origin}${prog}/services/${C}32?fixture=member&planner=${ch}&planner_request=signed`);
    await p.getByRole('heading', {name: /is asking to buy this/}).waitFor();
    await p.getByText(/Sponsored access/).waitFor(); await s('approve');
    await p.getByRole('button', {name: 'Approve purchase'}).click();
    await p.waitForURL(/returned=1/, {timeout: 15000});
    await s('returned');
  },
  async 'external-unverified'(p, s) {
    await p.goto(`${origin}${prog}/services/${C}32?fixture=member&planner=${'d'.repeat(43)}&planner_request=bad`);
    await p.getByText('We could not verify this request.').waitFor({timeout: 10000}); await s('unverified');
    if (!await p.getByRole('button', {name: 'Approve purchase'}).isDisabled()) throw Error('an unverified request must not be approvable');
  },
  async 'external-failure'(p, s) {
    const ch = 'c'.repeat(43);
    await p.goto(`${origin}${prog}/services/${C}32?fixture=member&failpay=1&planner=${ch}&planner_request=signed`);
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
  async sponsored(p, s) {
    // Arrival from the sponsor's product: no sign-up, no navigation to the rest of Twillby. Two interactions to a started request.
    await p.goto(`${origin}/app/sponsored?fixture=sponsored#handoff=abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG`);
    await p.getByRole('heading', {name: 'Stock sync overwrites newer inventory'}).waitFor();
    if (p.url().includes('handoff')) throw Error('handoff code left in the address bar');
    if (await p.getByRole('navigation').count()) throw Error('application navigation shown to a case-scoped customer');
    await p.getByText('You pay 0 CKB').waitFor(); await s('arrive');
    await p.getByRole('button', {name: 'Request'}).click();
    await p.getByLabel(/Paste the code/).fill('app.get("/callback",(req,res)=>{ res.cookie("sid",s); res.redirect("/login"); }) // returns to login');
    await s('material');
    await p.getByRole('button', {name: 'Send to the expert'}).click();
    await p.getByText('The expert is working on it.').waitFor(); await s('waiting');
  },
  async 'sponsored-check'(p, s) {
    await p.goto(`${origin}/app/sponsored?fixture=sponsored&state=check`);
    await p.getByRole('heading', {name: 'Your guide'}).waitFor();
    await p.getByRole('heading', {name: 'Your feedback (optional)'}).waitFor(); await s('delivered');
    await p.getByRole('heading', {name: /Apply it in/}).waitFor(); await p.getByRole('heading', {name: /What happened so far/}).waitFor();
    await p.getByLabel('Add a note (optional)').fill('The first request now returns 200');
    await p.getByRole('button', {name: 'Save my answer'}).click();
    await p.getByText('You said this is resolved').waitFor(); await s('answered');
  },
  async 'sponsored-receipt-outage'(p, s) {
    await p.goto(`${origin}/app/sponsored?fixture=sponsored&state=check-noreceipt`);
    await p.getByRole('heading', {name: 'Receipt unavailable'}).waitFor(); await s('receipt-unavailable');
    const t = await p.locator('body').innerText();
    if (/Not verified yet/.test(t) || /Resolved\. Here/.test(t)) throw Error('an unavailable receipt was shown as a verification result');
    if (/Unavailable/.test(t.replace('Receipt unavailable', '').replace('temporarily unavailable', ''))) throw Error('Unavailable amount shown');
  },
  async 'sponsored-ended'(p, s) {
    await p.goto(`${origin}/app/sponsored?fixture=sponsored&state=ended`);
    await p.getByRole('heading', {name: 'Your help session has ended'}).waitFor(); await s('session-ended');
  },
  async 'sponsored-link'(p, s) {
    await p.goto(`${origin}/app/sponsored?fixture=sponsored&state=link#handoff=abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG`);
    await p.getByRole('heading', {name: 'This link has been used or has expired'}).waitFor(); await s('link-used');
  },
  async 'sponsored-funds'(p, s) {
    await p.goto(`${origin}/app/sponsored?fixture=sponsored&state=funds`);
    await p.getByText(/Ask Relay for more/).first().waitFor(); await s('underfunded');
  },
  async 'sponsored-none'(p, s) {
    await p.goto(`${origin}/app/sponsored?fixture=sponsored&state=none`);
    await p.getByRole('heading', {name: 'No help is available right now'}).waitFor(); await s('none');
  },
  async 'benefit-redeem'(p, s) {
    await p.goto(`${origin}/app/sponsored?fixture=sponsored&state=reward`);
    await p.getByRole('heading', {name: /You unlocked help paid for by Relay/}).waitFor();
    await p.getByText('order completed').first().waitFor(); await s('benefit');
    await p.getByRole('button', {name: 'Use'}).first().waitFor();
  },
  async 'benefit-ended'(p, s) {
    await p.goto(`${origin}/app/sponsored?fixture=sponsored&state=reward-gone`);
    await p.getByRole('heading', {name: 'This benefit has ended'}).waitFor(); await s('ended');
    if (await p.getByRole('button', {name: 'Use'}).count()) throw new Error('an ended benefit must not offer services');
  },
  async 'benefit-founder'(p, s) {
    await p.goto(`${origin}/app/organizer?tab=benefits&fixture=organizer`);
    await p.getByRole('heading', {name: 'Benefits', exact: true}).waitFor();
    await p.getByRole('button', {name: 'Create the first benefit'}).click();
    await p.getByRole('button', {name: 'Come back and use the product'}).click();
    await p.getByLabel('How many times').fill('3');
    await p.getByLabel('Most each customer can use (CKB)').fill('0.002');
    await p.getByLabel('Customers who can unlock').fill('5');
    await p.getByText('set aside when you publish').waitFor(); await s('form');
    await p.getByRole('button', {name: 'Publish benefit'}).click();
    await p.getByText('Your benefit is live.').waitFor(); await p.getByRole('img', {name: 'Join Relay benefit'}).waitFor(); await s('share');
    await p.getByRole('button', {name: 'Done'}).click();
    await p.getByRole('button', {name: 'Confirm a visit'}).first().click();
    const pass = '11111111-2222-4333-8444-555555555555';
    await p.getByLabel('Customer’s pass').fill(pass);
    await p.getByRole('button', {name: 'Confirm', exact: true}).click();
    await p.getByText('is at 1 of 3').waitFor(); await s('confirmed');
    await p.getByLabel('Customer’s pass').fill(pass);
    await p.locator('summary', {hasText: 'Receipt or order number'}).click(); await p.getByLabel('Optional').fill('Receipt 77');
    await p.getByRole('button', {name: 'Confirm', exact: true}).click(); await p.getByText('is at 2 of 3').waitFor();
    await p.getByLabel('Customer’s pass').fill(pass); await p.getByLabel('Optional').fill('receipt 77');
    await p.getByRole('button', {name: 'Confirm', exact: true}).click(); await p.getByText('Already counted.').waitFor(); await s('duplicate');
    await p.getByLabel('Customer’s pass').fill('not a pass');
    if (!await p.getByRole('button', {name: 'Confirm', exact: true}).isDisabled()) throw new Error('an invalid pass must not be confirmable');
    await p.getByLabel('Customer’s pass').fill(pass); await p.getByLabel('Optional').fill('receipt 78');
    await p.getByRole('button', {name: 'Confirm', exact: true}).click(); await p.getByText('Unlocked.').waitFor(); await s('unlocked');
    await p.getByRole('button', {name: 'Done'}).click();
    await p.getByText('1 of 5').first().waitFor(); await s('programme');
    await p.getByRole('button', {name: /^Customers \(/}).first().click(); await p.getByText(/Pass ending/).first().waitFor(); await p.getByText('Unlocked', {exact: true}).first().waitFor(); await s('customers');
    await p.getByRole('button', {name: 'Done'}).click();
  },
  async 'benefit-automated'(p, s) {
    await p.goto(`${origin}/app/organizer?tab=benefits&fixture=organizer`);
    await p.getByRole('button', {name: 'Create the first benefit'}).click();
    await p.getByRole('button', {name: /My product reports it/}).click();
    await p.getByRole('button', {name: 'Complete a purchase'}).click();
    await p.getByLabel('Most each customer can use (CKB)').fill('0.002');
    await p.getByLabel('Customers who can unlock').fill('5');
    await p.getByRole('button', {name: 'Publish benefit'}).click();
    await p.getByText('Copy your key now. It is shown once.').waitFor(); await s('key');
  },
  async 'treasury-setup'(p, s) {
    // A route claimed by a verified account needs no code; a shared one does. The steps are said in plain words either way.
    await p.goto(`${origin}/app/organizer?fixture=organizer&routes=signer&asset=susd`);
    await p.getByText('Manage funding').first().click(); await p.getByText(/Funding account connected|Connect a funding account/).first().click(); await p.getByText('Prove the account is yours.').waitFor();
    await p.getByText(/No code needed/).waitFor(); if (await p.getByLabel('One-time enrollment code').count()) throw new Error('a signer-claimed route must not ask for a code');
    await p.getByLabel('Approved funding route').selectOption('route-code'); await p.getByLabel('One-time enrollment code').waitFor(); await s('routes');
    await p.goto(`${origin}/app/organizer?fixture=organizer`); await p.getByText('Manage funding').first().click(); await p.getByText(/Funding account connected|Connect a funding account/).first().click();
    await p.getByText('No approved route for your account yet.').waitFor(); await p.getByLabel('Route ID from Twillby').waitFor();
  },
  async 'resume-session'(p, s) {
    // A customer who reloads while a paid session is open is offered that session, not a fresh choice of services.
    await p.goto(`${origin}/app/benefit/${U(801)}?fixture=member&resume=1`);
    await p.getByText('Your live session is still open.').waitFor(); await p.getByRole('button', {name: 'Resume session'}).waitFor();
    if (await p.getByRole('button', {name: 'Choose a service'}).count()) throw new Error('an open session must replace the choose-a-service prompt'); await s('open');
    await p.goto(`${origin}/app/benefit/${U(801)}?fixture=member`); await p.getByRole('button', {name: 'Choose a service'}).waitFor();
  },
  async 'passes'(p, s) {
    await p.goto(`${origin}/app?fixture=member`);
    await p.getByRole('heading', {name: 'Your benefits'}).waitFor();
    await p.getByText('Renew your plan').first().waitFor(); await s('home');
    await p.getByRole('button', {name: /Get a haircut/}).click();
    await p.getByRole('img', {name: 'Your pass code'}).waitFor(); await p.getByText('3 more times to unlock').first().waitFor(); await s('pass');
    await p.goto(`${origin}/app/benefit/${U(801)}?fixture=member`);
    await p.getByRole('heading', {name: 'You unlocked a benefit'}).waitFor(); await s('unlocked');
    await p.getByRole('button', {name: 'Choose a service'}).click();
    await p.getByRole('heading', {name: /You unlocked help paid for by/}).waitFor({timeout: 10000}); await s('redeem');
    await p.goto(`${origin}/app/benefit/${U(802)}?fixture=member`);
    await p.getByRole('heading', {name: 'This programme has ended'}).waitFor(); await s('ended');
    if (await p.getByRole('button', {name: 'Choose a service'}).count()) throw new Error('an ended pass must not offer services');
    await p.goto(`${origin}/app/benefit/${U(999)}?fixture=member`);
    await p.getByRole('heading', {name: 'This programme is not open'}).waitFor(); await s('closed');
  },
  async operator(p, s) {
    await p.goto(`${origin}/app/operator?fixture=operator`);
    await p.getByRole('heading', {name: 'Platform overview'}).waitFor();
    await p.getByText('Payment 49ca0c1d is ambiguous').waitFor(); await p.getByText('Grain & Line has 1 published service').waitFor(); await s('overview');
    await p.getByRole('link', {name: 'Businesses'}).first().click(); await p.getByRole('heading', {name: 'Businesses'}).waitFor(); await p.getByText('Harbour Barbers').first().waitFor(); await s('businesses');
    await p.goto(`${origin}/app/operator?tab=providers&fixture=operator`); await p.getByText('Verified, not ready to receive').waitFor(); await s('providers');
    await p.goto(`${origin}/app/operator?tab=money&fixture=operator`); await p.getByRole('heading', {name: 'Payments to review'}).waitFor(); await s('money');
    await p.goto(`${origin}/app/operator?tab=health&fixture=operator`); await p.getByRole('heading', {name: 'Public trial capacity'}).waitFor(); await s('health');
    for (const b of ['Edit', 'Refund', 'Withdraw', 'Delete', 'Transfer']) if (await p.getByRole('button', {name: b}).count()) throw new Error('the operator console must stay read-only: found ' + b);
  },
  async 'operator-states'(p, s) {
    await p.goto(`${origin}/app/operator?fixture=operator-denied`);
    await p.getByRole('heading', {name: 'You do not have operator access'}).waitFor(); await s('denied');
    await p.goto(`${origin}/app/operator?fixture=operator-empty`);
    await p.getByText('Nothing needs attention').waitFor(); await s('empty');
    await p.goto(`${origin}/app/organizer?fixture=organizer`);
    if (await p.getByRole('link', {name: 'Operator'}).count()) throw new Error('only operators see the Operator workspace');
  },
  async 'provider-enroll'(p, s) {
    await p.goto(`${origin}/app/provider?fixture=new`);
    await p.locator('summary', {hasText: 'Add payout account'}).click();
    await p.getByText('Your account matches an approved service connection').waitFor(); await s('matched');
    await p.getByLabel('Provider name').fill('Fixture Studio'); await p.getByRole('button', {name: 'Verify and enroll'}).click();
    await p.getByText('Fixture Studio').first().waitFor(); await s('enrolled');
  },
  async 'channel-recovery'(p, s) {
    // The owner connector runs on the person's own machine, so the browser talks to it directly. Fixture: a stateful stand-in.
    let state = 'ChannelReady'; const id = '0x' + 'ab'.repeat(32), calls = [];
    await p.route('http://127.0.0.1:18416/**', async r => { const path = new URL(r.request().url()).pathname;
      const cors = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json'};
      if (r.request().method() === 'OPTIONS') return r.fulfill({status: 204, headers: cors});
      calls.push(path);
      if (path === '/channels') return r.fulfill({headers: cors, body: JSON.stringify({channels: [{id, state, localShannons: '2400000000', pendingCount: 0, closeTransactionHash: state === 'Closed' ? '0x' + 'cd'.repeat(32) : null}]})});
      if (path === '/close') { state = 'ShuttingDown'; setTimeout(() => { state = 'Closed'; }, 1500); return r.fulfill({status: 202, headers: cors, body: JSON.stringify({channelId: id, state: 'checking'})}); }
      return r.fulfill({status: 404, headers: cors, body: '{}'}); });
    await p.goto(`${origin}/app/wallet?fixture=member`);
    await p.evaluate(() => sessionStorage.setItem('twillby:external-wallet-session', 'fixture-token'));
    await p.getByRole('button', {name: 'Account', exact: true}).click();
    await p.locator('summary', {hasText: 'Close a payment channel and recover funds'}).click();
    await p.getByText('This is not how you receive earnings.').waitFor(); await s('explained');
    await p.getByRole('button', {name: 'Review my channels'}).click(); await p.getByText('Channel ending').waitFor(); await s('listed');
    await p.getByRole('button', {name: 'Close this channel…'}).click(); await p.getByText('This cannot be undone').waitFor(); await s('confirm');
    await p.getByRole('button', {name: 'Keep it open'}).click(); if (calls.includes('/close')) throw new Error('declining must not close anything');
    await p.getByRole('button', {name: 'Close this channel…'}).click(); await p.getByRole('button', {name: 'Close to my CKB key'}).click();
    await p.getByText('Closing', {exact: false}).first().waitFor(); await s('closing');
    await p.getByRole('button', {name: 'Verify returned funds on CKB'}).waitFor({timeout: 15000}).catch(async e => { throw new Error((await p.locator('details.more[open]').last().innerText()).slice(0, 600) + ' // ' + calls.join(',')); });
    await p.locator('.tag', {hasText: /^Closed$/}).waitFor({timeout: 15000}); // the page keeps checking while a close is in flight
    await p.getByRole('button', {name: 'Verify returned funds on CKB'}).click(); await p.getByText(/returned to your CKB key, verified independently/).waitFor({timeout: 15000}); await s('verified');
    if (calls.filter(c => c === '/close').length !== 1) throw new Error('closed more than once');
  },
  async 'asset-aware'(p, s) {
    // Business: a SUSD campaign. The amount field, commitments and notes use the programme asset; CKB is not mentioned.
    await p.goto(`${origin}/app/organizer?tab=benefits&fixture=organizer&asset=susd`);
    await p.getByText('Paid in').first().waitFor(); await p.getByText('SUSD is a test asset on a test network').last().waitFor();
    await p.getByRole('button', {name: /New benefit|Create the first benefit/}).first().click();
    await p.getByLabel('Most each customer can use (SUSD)').fill('2.5'); await p.getByText('SUSD', {exact: false}).first().waitFor();
    if (await p.getByText(/CKB/).count()) throw new Error('a SUSD campaign must not show CKB amounts or labels'); await s('business');
    // Customer: pass shows the denomination, not a crypto explanation.
    await p.goto(`${origin}/app/benefit/00000000-0000-4000-8000-000000000801?fixture=member&asset=susd`);
    await p.getByText(/You pay 0 SUSD/).waitFor(); await p.getByText('test currency with no real-world value').waitFor(); await s('customer');
    // A token service is never offered as "You pay": token programmes are sponsor-funded only.
    await p.goto(`${origin}/app?fixture=member&asset=susd`); await p.getByText(/Needs .* cover|pays/).first().waitFor();
    if (await p.getByText('You pay', {exact: true}).count() && await p.getByText(/SUSD/).count() && !(await p.getByText(/Needs .* cover/).count())) throw new Error('token service must not say You pay');
    // Operator: assets are reported separately, never summed.
    await p.goto(`${origin}/app/operator?fixture=operator&asset=susd`);
    await p.getByText('committed in SUSD').waitFor(); await p.getByText('committed in CKB').waitFor(); await p.getByText('settled to providers in SUSD').waitFor(); await s('operator');
    await p.goto(`${origin}/app/operator?fixture=operator&asset=susd&tab=providers`);
    await p.getByText('SUSD').first().waitFor(); await s('operator-providers');
    // Return to the CKB experience unchanged.
    await p.goto(`${origin}/app/organizer?tab=benefits&fixture=organizer&asset=ckb`);
    await p.getByText('Paid in').first().waitFor(); if (await p.getByText(/SUSD/).count()) throw new Error('CKB experience must not mention SUSD');
  },
  async 'asset-funding'(p, s) {
    // Funds: a token treasury reads in its own asset; collateral is a separate CKB figure and an unobserved one is never zero.
    await p.goto(`${origin}/app/organizer?fixture=organizer&asset=susd&funding=dedicated`);
    await p.getByText('Paid in SUSD').first().waitFor(); await p.getByText('7.65 SUSD').waitFor(); await p.getByText('Channel collateral').waitFor();
    await p.getByText('Not observed yet').first().waitFor(); await p.getByText('Who can be paid in SUSD').waitFor();
    await p.getByText(/Maya Okafor can receive it/).waitFor(); await p.getByText(/Not enabled yet: Grain & Line/).waitFor(); await s('funds-susd');
    // Mixed: a CKB campaign and a token campaign side by side keep their own denominations.
    await p.goto(`${origin}/app/organizer?fixture=organizer&asset=mixed&funding=dedicated`);
    await p.getByText('Funding').first().waitFor(); await s('funds-mixed');
    // CKB only: no asset chatter at all.
    await p.goto(`${origin}/app/organizer?fixture=organizer&asset=ckb&funding=dedicated`);
    await p.getByText('Available now').waitFor(); if (await p.getByText(/SUSD|Who can be paid/).count()) throw new Error('CKB funding must not mention another asset');
  },
  async 'asset-provider'(p, s) {
    // A provider approved for both assets sees each earning line in its own denomination, with the routing fee separate.
    await p.goto(`${origin}/app/provider?fixture=provider&asset=susd`);
    await p.getByText('Settled earnings').waitFor(); await p.getByText('1.2 SUSD').first().waitFor(); await p.getByText(/0.0045 CKB/).first().waitFor();
    await p.getByText(/routing fee, paid by the sponsor/).first().waitFor(); await s('earnings');
    await p.getByLabel('Receiving by asset').getByText('Ready to receive').first().waitFor();
    // Mixed: approved for CKB only, so the token asset is shown as not enabled and cannot be published into.
    await p.goto(`${origin}/app/provider?fixture=provider&asset=mixed`);
    await p.getByLabel('Receiving by asset').getByText('Not enabled').waitFor(); await s('not-enabled');
    // Approved but the route is down: said plainly, not hidden.
    await p.goto(`${origin}/app/provider?fixture=provider&asset=down`);
    await p.getByText('Approved, not reachable now').waitFor();
  },
  async 'asset-wizard'(p, s) {
    await p.goto(`${origin}/app/organizer?fixture=campaign&asset=susd`);
    await p.getByRole('button', {name: /Create a campaign/}).click();
    await p.getByLabel('Your company or project').fill('Harbour Barbers'); await p.getByLabel('Campaign name').fill('First visit');
    await p.getByRole('button', {name: 'First project deployed and live'}).click(); await p.getByRole('button', {name: 'Continue'}).click();
    await p.getByText(/A spending limit, in SUSD/).last().waitFor(); await p.getByText('SUSD is a test asset on a test network').last().waitFor();
    await p.getByLabel('Total budget').fill('0.5'); await p.getByLabel('Allowance per customer').fill('0.05');
    await p.getByText(/10 customers can be fully covered/).waitFor(); await s('budget-susd');
    await p.getByRole('button', {name: 'Continue'}).click();
    await p.getByText('0.5 SUSD').first().waitFor(); await p.getByText('0.05 SUSD').first().waitFor(); await s('review-susd');
    if (await p.getByText(/CKB/).count()) throw new Error('a SUSD campaign review must not show CKB');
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
