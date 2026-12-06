import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isDisposableTestDatabaseName,testDatabaseFingerprint} from './test-database-guard.js';

test('database guard accepts explicit test segments and rejects substring lookalikes',()=>{
  for(const name of ['twillby_test','test-twillby','twillby-test-2026','TWILLBY_TEST'])assert.equal(isDisposableTestDatabaseName(name),true);
  for(const name of ['production','latest','contest','testdb',''])assert.equal(isDisposableTestDatabaseName(name),false);
  assert.equal(isDisposableTestDatabaseName(undefined),false);
});

test('database fingerprint is stable and separates databases, servers, and ports',()=>{
  const fingerprint=testDatabaseFingerprint('twillby_test','127.0.0.1',55432);
  assert.equal(testDatabaseFingerprint('twillby_test','127.0.0.1','55432'),fingerprint);
  assert.notEqual(testDatabaseFingerprint('twillby_live','127.0.0.1',55432),fingerprint);
  assert.notEqual(testDatabaseFingerprint('twillby_test','127.0.0.2',55432),fingerprint);
  assert.notEqual(testDatabaseFingerprint('twillby_test','127.0.0.1',55433),fingerprint);
});
