import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { decodeSignedInvoice, initSync } from '../../../packages/fiber-browser/pkg/twillby_fiber_browser.js';

export async function qualifyReceiving(wallet, path) {
  initSync({ module: readFileSync('../../packages/fiber-browser/pkg/twillby_fiber_browser_bg.wasm') });
  const receipt = resolve(path, 'receiving-qualification.json');
  const record = existsSync(receipt) ? JSON.parse(readFileSync(receipt, 'utf8')) : {};
  if (record.outcome === 'Paid' || record.receiveMs) return;
  const resumed = Boolean(record.hash);
  if (!record.hash) {
    await wallet.locator('#receiveAmount').fill('0.02');
    await wallet.locator('#receiveDescription').fill('Twillby Pudge persisted profile qualification');
    await wallet.locator('#receiveInvoice').click();
    await wallet.locator('#receiveState').filter({ hasText: 'Invoice ready' }).waitFor();
    const invoice = await wallet.locator('#receivingInvoice').inputValue();
    const decoded = JSON.parse(decodeSignedInvoice(invoice, 'fibt', Date.now()));
    assert.equal(decoded.amountShannons, '2000000');
    Object.assign(record, { hash: decoded.paymentHash, start: Date.now() });
    writeFileSync(receipt, JSON.stringify(record), { flag: 'wx' });
    const key = readFileSync('//wsl.localhost/Ubuntu/home/timot/twillby-work/tw-wo005b-pudge/secrets/payer.biscuit', 'utf8').trim();
    const response = await fetch('http://127.0.0.1:18514', {
      method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0', id: 1, method: 'send_payment',
        params: [{ invoice, timeout: '0x258', max_fee_amount: '0x2710', tlc_expiry_limit: '0x1ee62800' }],
      }),
    });
    assert.ok(response.ok);
    assert.ok((await response.json()).result, 'Reconcile the original payment hash if dispatch was ambiguous');
  }
  const approvals = new Set();
  for (let attempt = 0; attempt < 180; attempt++) {
    const native = await wallet.evaluate(async hash => {
      const response = await window.twillbyRpc('fiber', 'get_invoice', JSON.stringify([{ payment_hash: hash }]), '');
      return JSON.parse(response).result?.status;
    }, record.hash).catch(() => undefined);
    if (native === 'Paid' && (await wallet.locator('#channelState').textContent()).includes('Pending transfers: 0')) {
      record.outcome = 'Paid';
      if (!resumed) record.receiveMs = Date.now() - record.start;
      writeFileSync(receipt, JSON.stringify(record));
      console.log(JSON.stringify(record));
      return;
    }
    if (await wallet.locator('#review').isVisible()) {
      const text = await wallet.locator('#signatureReview').textContent();
      if (!text) continue;
      const review = JSON.parse(text);
      assert.ok(['CommitmentTransaction', 'Revocation'].includes(review.intent) && !review.commitment?.has_outbound_changes);
      if (!approvals.has(review.requestId)) {
        approvals.add(review.requestId);
        await wallet.locator('#approveSignature').click();
      }
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  const status = await wallet.locator('#status').textContent();
  throw Error('Receiving did not reach Paid. Wallet status: ' + status);
}
