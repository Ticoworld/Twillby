import assert from 'node:assert/strict';
import {existsSync, mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import AxeBuilder from '@axe-core/playwright';
import {createServer} from 'vite';

process.env.VITE_TWILLBY_FIXTURES = '1';
const server = await createServer({server: {host: '127.0.0.1', port: 5294, strictPort: true}});
const origin = 'http://127.0.0.1:5294';
const output = fileURLToPath(new URL('../../../docs/screenshots/journeys/', import.meta.url));
const id = '00000000-0000-4000-8000-0000000000';
const programme = '/app/communities/' + id + '10/programmes/' + id + '20';
const service = number => programme + '/services/' + id + number;
const sponsored = (state = '') => '/app/sponsored?fixture=sponsored' + state;
const planner = service(32) + '?fixture=member&planner=' + 'a'.repeat(43) + '&planner_request=';
const jargon = /\b(?:programmes?|allowances?|providers?|settle(?:d|ment|ments)?|reconcil\w*|authoriz\w*|blocks?|assets?|invoices?)\b/gi;
const screens = [
  ['business', 'overview', '/app/organizer?fixture=organizer', 'Relay'],
  ['business', 'new-campaign', '/app/organizer?fixture=organizer', 'Relay', async page => {
    await page.getByRole('button', {name: 'New campaign'}).click();
    await page.getByRole('heading', {name: 'What should this campaign achieve?'}).waitFor();
    await page.getByRole('textbox', {name: 'Campaign name'}).fill('Journey campaign');
    await page.getByRole('textbox', {name: /What should the customer achieve/}).fill('Verify that stock totals match after replay.');
    await page.getByRole('button', {name: 'Continue', exact: true}).click();
    await page.getByRole('heading', {name: 'Set the budget'}).waitFor();
  }],
  ['business', 'experts', '/app/organizer?fixture=organizer&tab=experts', 'Relay', async page => {
    const approve = page.getByRole('button', {name: 'Approve and publish'}).first();
    await approve.click();
    await page.getByRole('table', {name: 'Approved services'}).getByText('Pairing hour', {exact: true}).waitFor();
  }],
  ['business', 'product', '/app/organizer?fixture=organizer&tab=product', 'Relay', async page => {
    await page.getByRole('textbox', {name: 'Name', exact: true}).fill('Journey fixture');
    await page.getByRole('textbox', {name: /Most per customer/}).fill('0.001');
    await page.getByRole('button', {name: 'Create key', exact: true}).click();
    await page.getByRole('button', {name: 'I have stored it'}).click();
    await page.getByText('Journey fixture', {exact: true}).waitFor();
  }],
  ['business', 'customers', '/app/organizer?fixture=organizer&tab=customers', 'Relay'],
  ['business', 'results', '/app/organizer?fixture=organizer&tab=outcomes', 'Relay'],
  ['expert', 'desk', '/app/provider?fixture=provider', 'Expert desk'],
  ['expert', 'default-workspace', '/app?fixture=provider', 'Expert desk', async page => {
    await page.waitForURL('**/app/provider');
  }],
  ['business', 'invite-expert', '/app/organizer?fixture=organizer&tab=experts', 'Relay', async page => {
    await page.getByRole('button', {name: 'Create expert link'}).click();
    const link = await page.getByRole('textbox', {name: 'Expert invitation link'}).inputValue();
    assert.match(new URL(link).pathname, /^\/app\/join\/[A-Za-z0-9_-]+$/);
    assert.equal(new URL(link).searchParams.get('as'), 'expert');
  }],
  ['customer', 'choose-help', sponsored(), 'Stock sync overwrites newer inventory'],
  ['customer', 'guide', service(32) + '?fixture=member', 'Inventory webhook recovery guide'],
  ['customer', 'review', service(31) + '?fixture=member', 'Review of your replay fix'],
  ['customer', 'session', service(30) + '?fixture=member', 'Live debugging session'],
  ['customer', 'session-setup', service(30) + '?fixture=member', 'Live debugging session', async page => {
    await page.getByRole('button', {name: 'Join session', exact: true}).filter({visible: true}).first().click();
    await page.getByRole('dialog').getByText('Same problem as before?').waitFor();
    const choice = page.getByRole('dialog').getByRole('radiogroup', {name: 'Problem'});
    assert.notEqual(await choice.getByRole('radio', {checked:true}).getAttribute('aria-label'), 'Something new');
    assert.equal(await choice.getByRole('radio', {name: 'Something new'}).isChecked(), false);
    await page.getByRole('dialog').getByRole('button', {name:'Continue',exact:true}).click();
    assert.equal(await page.getByRole('dialog').getByRole('button', {name:'Lengthen session'}).isDisabled(), true);
  }],
  ['customer', 'expired-link', sponsored('&state=link#handoff=fixture'), 'This link has been used or has expired'],
  ['customer', 'budget-too-low', sponsored('&state=funds'), 'Stock sync overwrites newer inventory'],
  ['benefits', 'passes', '/app/benefits?fixture=member', 'Your passes'],
  ['benefits', 'redeem-pass', '/app/benefits?fixture=member', 'Your passes', async page => {
    await page.getByRole('button', {name: /Renew your plan/}).click();
    await page.getByRole('heading', {name: 'You unlocked a benefit'}).waitFor();
    await page.getByRole('button', {name: 'Choose a service'}).click();
    await page.getByRole('heading', {name: 'You unlocked help paid for by Relay'}).waitFor();
  }],
  ['benefits', 'unlocked', sponsored('&state=reward'), 'You unlocked help paid for by Relay'],
  ['benefits', 'expired', sponsored('&state=reward-gone'), 'This benefit has ended'],
  ['checkout', 'verified', planner + 'good', 'Workshop Planner is asking to buy this'],
  ['checkout', 'unverified', planner + 'bad', 'Another app is asking to buy this'],
  ['checkout', 'cancel', planner + 'good', 'Workshop Planner is asking to buy this', async page => {
    await page.route('https://planner.example.test/', route => route.fulfill({contentType: 'text/html', body: '<!doctype html><html lang="en"><title>Workshop Planner</title><main><h1>Workshop Planner</h1></main></html>'}));
    await page.getByRole('link', {name: 'Cancel and return to Workshop Planner'}).click();
    await page.getByRole('heading', {name: 'Workshop Planner'}).waitFor();
  }],
];

const executablePath = [
  process.env.TWILLBY_CHROME_EXECUTABLE,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/chromium',
].filter(Boolean).find(existsSync);
const failures = [];
const checks = [];

try {
  await server.listen();
  const browser = await chromium.launch({executablePath});
  try {
    for (const width of [1280, 375]) {
      const runScreen = async ([journey, step, path, heading, interact]) => {
        const label = journey + '/' + step + ' (' + width + ')';
        const context = await browser.newContext({viewport: {width, height: 900}, serviceWorkers: 'block'});
        const page = await context.newPage();
        page.setDefaultTimeout(8000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        try {
          await page.goto(origin + path, {waitUntil: 'domcontentloaded'});
          await page.getByRole('heading', {name: heading, exact: true}).first().waitFor();
          if (interact) await interact(page);
          const scope = page.getByRole('dialog').filter({visible: true}).last();
          const active = await scope.count() ? scope : page.locator('body');
          const primary = active.locator('button.primary:visible:not(:disabled), a.btn.primary:visible');
          const buttons = await primary.count();
          const text = await active.evaluate(element => {
            // Retain product copy. API examples and the fixture banner carry technical labels.
            const copy = element.innerText;
            return [...element.querySelectorAll('pre, .fixture-bar')].reduce((text, code) => text.replace(code.innerText, ''), copy);
          });
          const leftover = [...new Set(text.match(jargon) ?? [])].sort();
          const excess = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
          const directory = resolve(output, journey);
          mkdirSync(directory, {recursive: true});
          await page.screenshot({path: resolve(directory, step + '-' + width + '.png'), fullPage: true, animations: 'disabled'});
          checks.push(label);
          const audit = await new AxeBuilder({page}).analyze();
          for (const issue of audit.violations.filter(item => ['critical', 'serious'].includes(item.impact))) {
            failures.push(label + ' accessibility: ' + issue.id + ' [' + issue.nodes.map(node => node.target.join(' ')).join(', ') + ']');
          }
          if (width === 375) {
            const small = await primary.evaluateAll(nodes => nodes.filter(node => {
              const {width, height} = node.getBoundingClientRect();
              return width < 44 || height < 44;
            }).length);
            if (small) failures.push(label + ' primary actions smaller than 44px: ' + small);
          }
          if (errors.length) failures.push(label + ' console errors: ' + errors.join(' | '));
          if (width === 375 && excess > 0) failures.push(label + ' scrolls sideways by ' + excess + 'px');
          if (buttons !== 1) failures.push(label + ' primary actions: ' + buttons);
          if (leftover.length) failures.push(label + ' visible terms: ' + leftover.join(', '));
        } catch (error) {
          failures.push(label + ' ' + error.message.split('\n')[0]);
        } finally {
          await context.close();
        }
      };
      for (let index = 0; index < screens.length; index += 4) await Promise.all(screens.slice(index, index + 4).map(runScreen));
    }
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
console.log('Captured ' + checks.length + ' of ' + screens.length * 2 + ' screens in ' + output);
assert.equal(failures.length, 0, failures.sort().join('\n'));
