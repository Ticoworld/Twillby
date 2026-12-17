import assert from 'node:assert/strict';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {maxSessionIntervals} from './ui/terms.js';
import {customerAnswerEvidence} from './ui/customer-feedback.js';
import {latestSessionNotes, RejoinNotice, SessionSummary} from './ui/session-summary.js';

test('session setup uses all affordable intervals up to the offer maximum', () => {
  assert.equal(maxSessionIntervals(12, 1_251n, 100n), 12);
  assert.equal(maxSessionIntervals(12, 299n, 100n), 2);
  assert.equal(maxSessionIntervals(12, 99n, 100n), 0);
});

test('session summary folds payments into paid time and keeps earlier notes readable', () => {
  const legacy = '## Session checkpoint 1\n\nRecheck the stock totals.\n\n### Receipt\nThe provider independently observed the service interval and verified its payment.';
  assert.equal(latestSessionNotes([{delivery: {markdown: legacy}}]), 'Recheck the stock totals.');
  assert.equal(latestSessionNotes([{delivery: {markdown: legacy}}, {delivery: {notes: 'Next step'}}]), 'Next step');
  assert.match(renderToStaticMarkup(createElement(SessionSummary, {seconds: 60, payments: 2, total: '0.0002 CKB'})), /1 minute of paid time · 2 payments · 0.0002 CKB/);
  assert.match(renderToStaticMarkup(createElement(RejoinNotice)), /within 90 seconds/);
});

test('either answer supplies valid evidence with an optional note', () => {
  assert.equal(customerAnswerEvidence('resolved', '  It works.  '), 'It works.');
  assert.equal(customerAnswerEvidence('resolved', ''), 'Customer answered yes.');
  assert.equal(customerAnswerEvidence('unresolved', ' '), 'Customer answered not yet.');
});
