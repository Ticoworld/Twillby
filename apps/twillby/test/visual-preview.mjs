import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright-core';

const origin = 'http://127.0.0.1:4187';
const screenshots = join(process.cwd(), '..', '..', 'docs', 'evidence', 'screenshots');
const candidates = [
  process.env.TWILLBY_CHROME_EXECUTABLE,
  process.env.PROGRAMFILES && join(process.env.PROGRAMFILES, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['PROGRAMFILES(X86)'] && join(process.env['PROGRAMFILES(X86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
].filter(Boolean);
const executablePath = candidates.find((candidate) => existsSync(candidate));
assert.ok(executablePath, 'Set TWILLBY_CHROME_EXECUTABLE to an installed Chrome or Edge executable');

const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4187', '--strictPort'], {
  cwd: process.cwd(),
  stdio: 'ignore',
});

async function waitForPreview() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (preview.exitCode !== null) throw new Error('Vite preview exited before it became ready');
    try {
      const response = await fetch(origin, { signal: AbortSignal.timeout(500) });
      if (response.ok) return;
    } catch {}
    await delay(100);
  }
  throw new Error('Vite preview did not become ready');
}

function responseFor(path, role) {
  if (path === '/api/me') return { id: 'preview-user', display_name: role === 'organizer' ? 'Organizer sample' : 'Member sample' };
  if (path === '/api/communities') return [{ id: 'preview-community', name: 'Builders Guild', role }];
  if (path === '/api/activity') return [];
  if (path === '/api/communities/preview-community/programmes') return [{
    id: 'preview-programme', name: 'Learning fund', status: 'published', allocation: '500000000', reserved: '0', spent: '0', task_reserved: '0', custody_description: 'Preview only; no treasury connected',
  }];
  if (path === '/api/payment-readiness') return { ready: false, treasuryReady: false, reconciliationReady: false, reason: 'Payment reconciliation is unavailable', network: 'simulated development route', availableShannons: '0', programmeCommittedShannons: '0', observedAt: new Date().toISOString() };
  if (path.endsWith('/services') || path.endsWith('/passes')) return [];
  if (path === '/api/communities/preview-community/members') return [];
  if (path === '/api/programmes/preview-programme/tasks' && role === 'organizer') return [{
    id: 'preview-draft', programme_id: 'preview-programme', title: 'Write a practical guide', description: 'Create a tested learning resource for new community members.', reward_each: '50000000', reward_budget: '100000000', reserved_shannons: '0', max_awards: 2, approved_awards: 0, released_shannons: '0', state: 'draft', closes_at: null, submission_count: '0', my_submission_id: null, my_submission_state: null, my_reward_state: null, my_reward_amount: null,
  }];
  if (path === '/api/programmes/preview-programme/tasks' && role === 'member') return [{
    id: 'preview-open-task', programme_id: 'preview-programme', title: 'Review a learning lesson', description: 'Try the lesson, report unclear steps and suggest one concrete improvement.', reward_each: '25000000', reward_budget: '50000000', reserved_shannons: '0', max_awards: 2, approved_awards: 0, released_shannons: '0', state: 'published', closes_at: null, submission_count: '0', my_submission_id: null, my_submission_state: null, my_reward_state: null, my_reward_amount: null,
  }, {
    id: 'preview-closed-task', programme_id: 'preview-programme', title: 'Create a quickstart guide', description: 'A prior sample contribution.', reward_each: '25000000', reward_budget: '25000000', reserved_shannons: '25000000', max_awards: 1, approved_awards: 1, released_shannons: '0', state: 'closed', closes_at: null, submission_count: '1', my_submission_id: 'preview-submission', my_submission_state: 'approved', my_reward_state: 'approved_unpaid', my_reward_amount: '25000000',
  }];
  if (path === '/api/member/rewards') return role === 'member' ? [{ id: 'preview-reward', task_id: 'preview-closed-task', title: 'Create a quickstart guide', programme_id: 'preview-programme', amount_shannons: '25000000', state: 'approved_unpaid' }] : [];
  if (path === '/api/member/account') return role === 'member' ? {
    accounts: [],
    rewards: { settled_lifetime_shannons: '0', approved_unpaid_shannons: '25000000', payout_pending_shannons: '0', needs_reconciliation_shannons: '0' },
  } : { accounts: [], rewards: { settled_lifetime_shannons: '0', approved_unpaid_shannons: '0', payout_pending_shannons: '0', needs_reconciliation_shannons: '0' } };
  return { error: 'No simulated response is configured for this visual preview.' };
}

async function showTaskScreen(role, viewport, filename) {
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1, serviceWorkers: 'block' });
    await page.route('https://**/*', (route) => route.abort());
    await page.route('**/api/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      const body = responseFor(path, role);
      const status = body?.error ? 404 : 200;
      await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    });

    await page.goto(origin, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /Builders Guild/ }).click();
    await page.getByRole('button', { name: /Learning fund/ }).click();
    await page.getByRole('button', { name: 'Tasks & rewards' }).click();
    await page.getByRole('heading', { name: 'Community tasks' }).waitFor();
    const ribbon = await page.evaluate(() => {
      const node = document.createElement('div');
      node.textContent = 'SIMULATED VISUAL PREVIEW · NO REAL FUNDS OR SETTLEMENT';
      node.style.cssText = 'position:fixed;z-index:10000;inset:0 0 auto;background:#8b3d2e;color:white;text-align:center;padding:8px;font:700 11px sans-serif;letter-spacing:.08em';
      document.body.prepend(node);
      return true;
    });
    assert.equal(ribbon, true);
    if (role === 'organizer') {
      await page.getByRole('button', { name: 'Treasury capacity required' }).waitFor();
      assert.equal(await page.getByRole('button', { name: 'Treasury capacity required' }).isDisabled(), true);
    } else {
      await page.getByText('approved; not yet paid').first().waitFor();
      await page.getByText('No member-owned receiving account has been verified.').waitFor();
      await page.getByRole('textbox', { name: /Your contribution/ }).waitFor();
    }
    mkdirSync(screenshots, { recursive: true });
    await page.screenshot({ path: join(screenshots, filename), fullPage: true });
  } finally {
    await browser.close();
  }
}

try {
  await waitForPreview();
  await showTaskScreen('organizer', { width: 1440, height: 1000 }, 'TW-WO-003-task-organizer-preview.png');
  await showTaskScreen('member', { width: 390, height: 844 }, 'TW-WO-003-task-member-mobile-preview.png');
} finally {
  preview.kill('SIGTERM');
  await Promise.race([new Promise((resolve) => preview.once('exit', resolve)), delay(2000)]);
}
