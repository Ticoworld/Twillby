import assert from 'node:assert/strict';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ExternalProgress} from './ui/external-checkout.js';

test('a paid receipt waits for Workshop Planner to check access', () => {
  const markup = renderToStaticMarkup(createElement(ExternalProgress, {
    agreement: {state: 'finished', units: [{state: 'settled'}]},
    error: false,
    onRetry: () => {},
    onCheck: () => {},
  }));
  assert.match(markup, /Paid · Checking access/);
  assert.doesNotMatch(markup, /Access granted/);
});
