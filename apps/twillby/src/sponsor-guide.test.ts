import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

test('sponsor guide distinguishes the scoped link lifetime from service start windows', () => {
  const guide = readFileSync(new URL('../public/sponsor-integration.md', import.meta.url), 'utf8');
  assert.match(guide, /\/api\/sponsor-integrations\/session/);
  assert.match(guide, /\/api\/sponsor-integrations\/handoff\/milestone/);
  assert.match(guide, /link, valid for up to five minutes/);
  assert.match(guide, /reviews and guides have 15 minutes to start/);
  assert.match(guide, /Live sessions have 2 minutes to start/);
});
