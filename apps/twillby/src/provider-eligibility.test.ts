import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isProviderCheckoutEnabled } from './provider-eligibility.js';

const route = {
  reference: 'treasury-testnet',
  providerUrl: 'http://127.0.0.1:18881',
  providerKey: '02' + '12'.repeat(32),
};
const listing = {
  settlementEndpoint: route.providerUrl,
  destination: route.providerKey,
  asset: 'CKB',
  price: '100000000',
};

test('provider checkout eligibility requires the configured provider and exact treasury route', () => {
  assert.equal(isProviderCheckoutEnabled(listing, route.reference, route), true);
  assert.equal(isProviderCheckoutEnabled({ ...listing, settlementEndpoint: route.providerUrl + '/' }, route.reference, route), true);
  assert.equal(isProviderCheckoutEnabled({ ...listing, destination: '0x' + route.providerKey }, route.reference, route), true);
  assert.equal(isProviderCheckoutEnabled(listing, 'another-treasury', route), false);
  assert.equal(isProviderCheckoutEnabled({ ...listing, settlementEndpoint: 'http://127.0.0.1:9999' }, route.reference, route), false);
  assert.equal(isProviderCheckoutEnabled({ ...listing, destination: '03' + '34'.repeat(32) }, route.reference, route), false);
  assert.equal(isProviderCheckoutEnabled({ ...listing, price: '100000001' }, route.reference, route), false);
  assert.equal(isProviderCheckoutEnabled({ ...listing, asset: 'UDT' }, route.reference, route), false);
  assert.equal(isProviderCheckoutEnabled(listing, route.reference, null), false);
});
