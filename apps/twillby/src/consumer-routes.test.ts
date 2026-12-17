import test from 'node:test';
import assert from 'node:assert/strict';
import {consumerPath} from './consumer-routes.js';

test('every page the app links to is served, including the password reset page', () => {
  for (const p of ['/app', '/app/reset', '/app/sponsored', '/app/operator', '/app/provider']) assert.match(p, consumerPath, p);
  assert.doesNotMatch('/app/reset/extra', consumerPath);
});
