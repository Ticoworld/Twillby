import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { UnavailableTreasury } from './treasury.js';

test('unconfigured treasury refuses capacity, invoice, payment and reconciliation', async () => {
  const adapter = new UnavailableTreasury();
  for (const action of [() => adapter.capacity(), () => adapter.decodeInvoice(), () => adapter.payAuthorized(), () => adapter.reconcile()]) {
    await assert.rejects(action());
  }
});
