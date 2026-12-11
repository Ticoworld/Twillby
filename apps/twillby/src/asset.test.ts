import assert from 'node:assert/strict';
import test from 'node:test';
import {CKB, formatUnits, formatUnitsExact, parseUnits, totalsByAsset, type Asset} from './asset.js';

const susd: Asset = {id: 'susd', symbol: 'SUSD', name: 'Sapa USD', decimals: 8, kind: 'token', testnet: true};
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
});
test('parsing is exact and bounded by the asset decimals', () => {
  assert.equal(parseUnits('2.5', susd), '250000000');
  assert.equal(parseUnits('0.000001', six), '1');
  assert.throws(() => parseUnits('0.0000001', six));
  assert.throws(() => parseUnits('0', susd));
  assert.throws(() => parseUnits('1e3', susd));
});
test('amounts in different assets are never summed', () => {
  assert.deepEqual(totalsByAsset([{amount: '5'}, {assetId: 'susd', amount: '7'}, {assetId: 'ckb', amount: '3'}]), [{assetId: 'ckb', amount: '8'}, {assetId: 'susd', amount: '7'}]);
});
