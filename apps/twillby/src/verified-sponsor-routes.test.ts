import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dispatchSponsorRoute, verifiedSponsorRoutes, type SponsorRoute } from './verified-sponsor-routes.js';

test('an unresolved channel is excluded and an ambiguous dispatch stops route selection', async () => {
  const destination = '02' + 'aa'.repeat(32);
  const channel = (id: string, balance: string, overrides: Partial<SponsorRoute> = {}): SponsorRoute => ({
    pubkey: destination, channel_id: id, local_balance: balance, enabled: true,
    channel_outpoint: '0x' + 'ab'.repeat(32) + '00000000', state: { state_name: 'ChannelReady' },
    pending_tlcs: [], ...overrides,
  });
  const routes = verifiedSponsorRoutes([
    channel('blocked', '1000', { pending_tlcs: [{ status: { Inbound: 'RemoteAnnounced' } }] }),
    channel('other', '800', { pubkey: '03' + 'bb'.repeat(32) }),
    channel('small', '6'), channel('third', '20'), channel('first', '50'), channel('second', '25'),
  ], destination);
  assert.deepEqual(routes.map(route => route.channel_id), ['first', 'second', 'third', 'small']);
  const attempts: string[] = [];
  const result = await dispatchSponsorRoute(routes, 10n, async route => {
    attempts.push(route.channel_id);
    return route.channel_id === 'first' ? { state: 'failed', evidence: { notDispatched: true } } : { state: 'ambiguous' };
  });
  assert.deepEqual(attempts, ['first', 'second']);
  assert.equal(result.state, 'ambiguous');
});
