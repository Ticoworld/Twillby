// Run against the production bundle after npm run build.
import assert from 'node:assert/strict';
import test from 'node:test';
import {existsSync, statSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {preview} from 'vite';

test('a stale chunk reloads once and a persistent failure shows Reload', async () => {
  const executablePath = [
    process.env.TWILLBY_CHROME_EXECUTABLE,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/chromium',
  ].filter(Boolean).find(existsSync);
  const server = await preview({preview: {host: '127.0.0.1', port: 5293, strictPort: true}});
  try {
    const browser = await chromium.launch({executablePath});
    try {
      const sponsored = await browser.newContext({serviceWorkers: 'block'});
      try {
        const page = await sponsored.newPage();
        const scripts = new Set();
        page.on('response', response => {
          const path = new URL(response.url()).pathname;
          if (response.ok() && path.startsWith('/assets/') && path.endsWith('.js')) scripts.add(path);
        });
        await page.goto('http://127.0.0.1:5293/app/sponsored?tour=sponsored');
        await page.getByRole('heading', {name: 'Stock sync overwrites newer inventory'}).first().waitFor();
        const bytes = [...scripts].reduce((sum, path) => sum + statSync('dist' + path).size, 0);
        assert.ok(bytes < 400_000, 'initial sponsored JavaScript stayed below 400 kB: ' + bytes);
        assert.ok([...scripts].every(path => !path.startsWith('/assets/app-')));
      } finally {
        await sponsored.close();
      }
      for (const persistent of [false, true]) {
        const context = await browser.newContext({serviceWorkers: 'block'});
        try {
          const page = await context.newPage();
          let requests = 0;
          let documents = 0;
          page.on('request', request => { if (request.isNavigationRequest()) documents++; });
          await page.route(/\/assets\/evidence-[^/]+\.js$/, route => {
            requests++;
            return persistent || documents === 1 ? route.fulfill({status: 403, body: 'Old asset unavailable'}) : route.continue();
          });
          await page.goto('http://127.0.0.1:5293/?evidence', {waitUntil: 'commit'});
          if (persistent) await page.getByRole('button', {name: 'Reload', exact: true}).waitFor({timeout: 6000});
          else await page.getByRole('heading', {name: 'What is real, and what is not.', exact: true}).waitFor({timeout: 6000});
          assert.equal(documents, 2, 'one automatic reload');
          assert.ok(requests >= 2, 'the next document tried the blocked chunk again');
        } finally {
          await context.close();
        }
      }
    } finally {
      await browser.close();
    }
  } finally {
    await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
  }
});
