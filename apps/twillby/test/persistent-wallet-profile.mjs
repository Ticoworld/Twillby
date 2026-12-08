import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const [profile, phase = 'verify'] = process.argv.slice(2);
assert.match(profile ?? '', /^[a-z0-9-]{4,48}$/);
const credential = process.env.TWILLBY_QUALIFICATION_CREDENTIAL;
delete process.env.TWILLBY_QUALIFICATION_CREDENTIAL;
assert.match(credential ?? '', /^[A-F0-9]{64}$/);
const derive = purpose => createHmac('sha256', Buffer.from(credential, 'hex')).update(purpose).digest('base64url');
const origin = 'https://twillby.getmatterkeep.com';
const walletOrigin = 'https://twillby-wallet.getmatterkeep.com';
const path = resolve('../../.runtime/state', 'qualification-' + profile);
const identityPath = resolve(path, 'qualification-identity.json');
const previous = existsSync(identityPath) ? JSON.parse(readFileSync(identityPath, 'utf8')) : undefined;
const email = `qualification-${profile}@pudge.test.invalid`;
const context = await chromium.launchPersistentContext(path, { channel: 'chrome', headless: true });
try {
  let me = await context.request.get(origin + '/api/me');
  if (!me.ok()) {
    const data = { email, password: derive('product-password') };
    const headers = { origin };
    let auth = await context.request.post(origin + '/api/auth/sign-in/email', { headers, data });
    if (!previous && auth.status() === 401) {
      auth = await context.request.post(origin + '/api/auth/sign-up/email', {
        headers, data: { ...data, name: 'Pudge qualification ' + profile },
      });
    }
    assert.equal(auth.status(), 200, 'Dedicated product account authentication failed');
    me = await context.request.get(origin + '/api/me');
  }
  assert.equal(me.status(), 200);
  const member = await me.json();
  if (previous) assert.equal(member.id, previous.memberId);

  const page = context.pages()[0];
  assert.equal((await page.goto(origin + '/app/wallet')).status(), 200);
  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Open my independent account' }).click();
  const wallet = await popup;
  await wallet.waitForURL(walletOrigin + '/account');
  await wallet.getByText('Pudge testnet · test funds only').waitFor();
  await wallet.locator('#phrase').fill(derive('wallet-unlock'));
  const create = await wallet.locator('#create').isEnabled();
  assert.ok(!create || !previous, 'Original wallet signer store is unavailable');
  await wallet.locator(create ? '#create' : '#unlock').click();
  await wallet.locator('#status').filter({ hasText: create ? 'Payment identity created locally' : 'Account unlocked' }).waitFor();
  const text = await wallet.locator('#identity').textContent();
  const publicIdentity = {
    memberId: member.id,
    root: text.match(/identity: ((?:02|03)[0-9a-f]{64})/)?.[1],
    tenant: text.match(/Tenant: ([0-9a-f]{64})/)?.[1],
  };
  assert.ok(publicIdentity.root && publicIdentity.tenant);
  if (previous) {
    assert.deepEqual(publicIdentity, previous);
  } else {
    await wallet.locator('#connect').click();
    await wallet.locator('#status').filter({ hasText: 'Identity connected.' }).waitFor();
    writeFileSync(identityPath, JSON.stringify(publicIdentity, null, 2), { flag: 'wx' });
  }
  if (phase !== 'verify') assert.ok(previous, 'Reopen the original profile before a financial phase');
  if (phase === 'opening') {
    const open = wallet.locator('#provisionMember');
    await wallet.locator('#refresh').click();
    await open.click();
    const approved = new Set();
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await wallet.locator('#downloadFunding').isEnabled() && await wallet.locator('#downloadFunding').isVisible()) break;
      if (await wallet.locator('#review').isVisible()) {
        const review = JSON.parse(await wallet.locator('#signatureReview').textContent());
        assert.ok(['CommitmentTransaction', 'Revocation'].includes(review.intent));
        assert.ok(!review.commitment?.has_outbound_changes);
        if (!approved.has(review.requestId)) {
          approved.add(review.requestId);
          await wallet.locator('#approveSignature').click();
        }
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    assert.ok(await wallet.locator('#downloadFunding').isEnabled());
    const download = wallet.waitForEvent('download');
    await wallet.locator('#downloadFunding').click();
    const artifact = await download;
    const unsignedPath = resolve(path, 'funding-unsigned.json');
    writeFileSync(unsignedPath, readFileSync(await artifact.path()), { flag: 'wx' });
  }
  if (phase === 'funding') {
    await wallet.locator('#signedFundingFile').setInputFiles(resolve(path, 'funding-signed.json'));
    const submitted = wallet.waitForResponse(response => response.url().endsWith('/submit') && response.request().method() === 'POST');
    await wallet.locator('#submitMemberFunding').click();
    assert.equal((await submitted).status(), 200);
    await wallet.locator('#channelState').filter({ hasText: 'Channel: ChannelReady' }).waitFor({ timeout: 180_000 });
    console.log(await wallet.locator('#channelState').textContent());
  }
  if (phase === 'receiving') {
    const { qualifyReceiving } = await import('./persistent-wallet-receiving.mjs');
    await qualifyReceiving(wallet, path);
  }
  if (phase === 'withdrawal') {
    await wallet.locator('#refresh').click();
    await wallet.getByText('Withdraw to your CKB address', { exact: true }).click();
    await wallet.locator('#withdraw').click();
    const review = wallet.locator('#signatureReview');
    await review.filter({ hasText: 'transactionHash' }).waitFor({ timeout: 30000 });
    const approval = JSON.parse(await review.textContent());
    assert.ok(approval.withdrawal);
    await wallet.locator('#approveSignature').click();
    await wallet.locator('#withdrawalState').filter({ hasText: 'Withdrawal confirmed:' }).waitFor({ timeout: 180000 });
    console.log(await wallet.locator('#withdrawalState').textContent());
  }
  if (phase === 'retire') {
    await wallet.getByText('Withdraw to your CKB address', { exact: true }).click();
    await wallet.locator('#replaceChannel').click();
    await wallet.locator('#provisionMember').waitFor();
  }
  console.log(JSON.stringify({ ...publicIdentity, reopened: Boolean(previous) }));
} finally {
  await context.close();
}
