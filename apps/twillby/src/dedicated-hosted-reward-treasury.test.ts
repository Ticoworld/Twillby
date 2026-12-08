import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DedicatedHostedRewardTreasury } from './dedicated-hosted-reward-treasury.js';
import type { TreasuryAdapter } from './treasury.js';

test('dedicated rewards refuse competing channels, openings, outstanding TLCs and a mismatched node', async () => {
 const hash = '0x' + '11'.repeat(32);
 const lsp = '03' + '22'.repeat(32);
 const payer = '02' + '33'.repeat(32);
 const destination = '02' + '44'.repeat(32);
 const genesis = '0x' + '55'.repeat(32);
 const channelId = '0x' + '66'.repeat(32);
 const expiresAt = new Date(Date.now() + 60_000).toISOString();
 const input = { reference: 'reward', invoice: 'fixture', paymentHash: hash, destination, asset: 'CKB' as const,
  amount: '10', maxFee: '4', expiresAt };
 const channel = { channel_id: channelId, pubkey: lsp, state: { state_name: 'ChannelReady' }, enabled: true,
  channel_outpoint: '0x' + '77'.repeat(32) + '00000000', local_balance: '0x64', pending_tlcs: [] };
 const base: TreasuryAdapter = {
  decodeInvoice: async () => ({ ...input }),
  reconcile: async () => ({ state: 'pending' }),
  capacity: async () => { throw Error('wrong capacity adapter'); },
  payAuthorized: async () => { throw Error('wrong dispatch adapter'); },
 };
 let listed: unknown[] = [channel];
 let opening: unknown[] = [];
 let node = payer;
 let sends = 0;
 const reward = new DedicatedHostedRewardTreasury(base, async (method, params) => {
  if (method === 'node_info') return { pubkey: node, chain_hash: genesis };
  if (method === 'list_channels') return { channels: (params[0] as { only_pending: boolean }).only_pending ? opening : listed };
  if (method === 'send_payment') {
   sends++;
   throw Error('lost acknowledgement');
  }
  throw Error('unexpected method');
 }, channelId, lsp, genesis, payer, async () => '7');

 for (const invalid of [[channel, { enabled: false }], [{ ...channel, pending_tlcs: [{ status: { Inbound: 'RemoteAnnounced' } }] }],
  [{ ...channel, local_balance: '0xd' }], [{ ...channel, channel_id: hash }]]) {
  listed = invalid;
  assert.equal((await reward.payAuthorized(input)).state, 'failed');
 }
 listed = [channel];
 opening = [{ channel_id: hash }];
 assert.equal((await reward.payAuthorized(input)).state, 'failed');
 opening = [];
 node = destination;
 assert.equal((await reward.payAuthorized(input)).state, 'failed');
 node = payer;
 assert.equal(sends, 0);
 assert.equal((await reward.capacity()).available, '100');
 assert.equal((await reward.capacity()).reserved, '7');
 assert.equal((await reward.payAuthorized(input)).state, 'ambiguous');
 assert.equal((await reward.reconcile(input.reference, hash)).state, 'pending');
 assert.equal(sends, 1);
});
