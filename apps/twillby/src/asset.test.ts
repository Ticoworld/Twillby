import assert from 'node:assert/strict';
import test from 'node:test';
import {CKB, InvalidAmount, formatUnits, formatUnitsExact, parseUnits, totalsByAsset, units, type Asset} from './asset.js';

const susd: Asset = {id: 'udt:abc', symbol: 'SUSD', name: 'Sapa USD', decimals: 8, kind: 'token', testnet: true};
const six: Asset = {id: 'six', symbol: 'SIX', name: 'Six', decimals: 6, kind: 'token'};

test('CKB formatting is unchanged by the asset layer', () => {
  assert.equal(formatUnitsExact('150000000', CKB), '1.5 CKB');
  assert.equal(formatUnits('129999999960', CKB), '1,300 CKB');
  assert.equal(formatUnits('100000', CKB), '0.001 CKB');
});
test('token amounts use their own symbol and decimals', () => {
  assert.equal(formatUnitsExact('250000000', susd), '2.5 SUSD');
  assert.equal(formatUnitsExact('1500000', six), '1.5 SIX');
  assert.equal(formatUnits('50', six), '0.00005 SIX');
  assert.equal(formatUnitsExact('340282366920938463463374607431768211455', susd), '3,402,823,669,209,384,634,633,746,074,317.68211455 SUSD');
});
test('malformed amounts throw instead of becoming zero or being truncated', () => {
  for (const bad of ['', '1.5', '1020.00', '1e3', ' 1', '01', '+1', null, undefined, 5, '0x10', 'NaN']) assert.throws(() => formatUnits(bad, CKB), InvalidAmount);
  assert.throws(() => units('12.9'), InvalidAmount);
});
test('parsing is exact and bounded by the asset decimals', () => {
  assert.equal(parseUnits('2.5', susd), '250000000');
  assert.equal(parseUnits('0.000001', six), '1');
  assert.throws(() => parseUnits('0.0000001', six));
  assert.throws(() => parseUnits('0', susd));
  assert.throws(() => parseUnits('1e3', susd));
});
test('amounts in different assets are never summed', () => {
  assert.deepEqual(totalsByAsset([{amount: '5'}, {assetId: 'udt:abc', amount: '7'}, {assetId: 'CKB', amount: '3'}]), [{assetId: 'CKB', amount: '8'}, {assetId: 'udt:abc', amount: '7'}]);
});

test('averages round half up to whole units, never truncate', async () => {
  const {roundUnits} = await import('./asset.js');
  assert.equal(roundUnits('1020.49'), '1020'); assert.equal(roundUnits('1020.50'), '1021'); assert.equal(roundUnits('7'), '7');
  assert.throws(() => roundUnits('-1.5')); assert.throws(() => roundUnits('1e3'));
});

test('amounts above the ledger range are refused before sending', () => {
  assert.throws(() => parseUnits('92233720369', susd), /larger/);
  assert.equal(parseUnits('92233720368.54775807', susd), '9223372036854775807');
});
