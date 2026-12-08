import { isUnresolvedFiberTlc } from './fiber-tlc-state.js';
import type { PaymentResult } from './treasury.js';

export type SponsorRoute = {
  pubkey: string; channel_id: string; channel_outpoint: string; local_balance: string;
  state?: { state_name: string }; enabled: boolean;
  pending_tlcs: unknown[]; udt_type_script?: unknown; funding_udt_type_script?: unknown;
};

export function verifiedSponsorRoutes(channels: SponsorRoute[], destination?: string) {
  if (!Array.isArray(channels)) throw Error('Channel observation unavailable');
  return channels.filter(channel =>
    (!destination || channel.pubkey?.replace(/^0x/, '').toLowerCase() === destination) &&
    channel.state?.state_name === 'ChannelReady' && channel.enabled &&
    /^0x[0-9a-f]{64}00000000$/i.test(channel.channel_outpoint) &&
    !channel.udt_type_script && !channel.funding_udt_type_script &&
    Array.isArray(channel.pending_tlcs) && !channel.pending_tlcs.some(tlc =>
      !tlc || typeof tlc !== 'object' || isUnresolvedFiberTlc(tlc as { status?: unknown })),
  ).sort((left, right) => {
    const difference = BigInt(right.local_balance) - BigInt(left.local_balance);
    return difference > 0n ? 1 : difference < 0n ? -1 : 0;
  });
}

export async function dispatchSponsorRoute(routes: SponsorRoute[], maximumDebit: bigint,
  attempt: (route: SponsorRoute) => Promise<PaymentResult>): Promise<PaymentResult> {
  for (const route of routes) {
    if (BigInt(route.local_balance) < maximumDebit) continue;
    const outcome = await attempt(route);
    const evidence = outcome.evidence as { notDispatched?: boolean } | undefined;
    if (outcome.state !== 'failed' || evidence?.notDispatched !== true) return outcome;
  }
  return { state: 'failed', evidence: { notDispatched: true, routeUnavailable: true } };
}
