import assert from 'node:assert/strict';
import test from 'node:test';
import {installChunkRecovery} from './chunk-recovery.js';

test('a missing lazy chunk reloads once, and a new build gets its own attempt', () => {
  const saved = new Map<string, string>();
  const tab = () => ({getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => { saved.set(key, value); }});
  let reloads = 0;
  const load = (build: string) => {
    const page = new EventTarget();
    installChunkRecovery(page, build, tab, () => { reloads++; });
    return page.dispatchEvent(new Event('vite:preloadError', {cancelable: true}));
  };
  assert.equal(load('old.js'), false);
  assert.equal(load('old.js'), true);
  assert.equal(load('new.js'), false);
  assert.equal(reloads, 2);
});

test('a blocked session store leaves the error visible without reloading', () => {
  const page = new EventTarget();
  installChunkRecovery(page, 'build', () => { throw new Error('Storage denied'); }, () => assert.fail('reload without a guard'));
  assert.equal(page.dispatchEvent(new Event('vite:preloadError', {cancelable: true})), true);
});
