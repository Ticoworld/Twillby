import {api} from '../api.js';
import type {MemberReward} from '../consumer-data.js';
import {useFetch} from './core.js';

export type Account = {
  state: 'provisioning' | 'ready' | 'suspended' | 'closed'; network: string; accountKind?: string; observedLocalShannons?: string;
  inboundCapacityShannons?: string; verifiedAt?: string | null; controlVerifiedAt?: string; closure?: {returnedShannons: string; outputs?: unknown[]};
};
export type Summary = {
  rewardPayoutEnabled?: boolean; accounts: Account[];
  rewards: {settled_lifetime_shannons: string; approved_unpaid_shannons: string; payout_pending_shannons: string; needs_reconciliation_shannons: string};
};

/** Member account + reward history. Unactivated accounts are a normal state, not an error. */
export function useEarnings() {
  const f = useFetch(async () => {
    const [summary, rewards] = await Promise.all([api<Summary>('/member/account'), api<MemberReward[]>('/member/rewards')]);
    return {summary, rewards};
  }, []);
  const summary = f.value?.summary;
  const ready = summary?.accounts.find(a => a.state === 'ready');
  return {summary, rewards: f.value?.rewards ?? [], ready, loading: f.loading, error: f.error, reload: f.reload};
}
export const networkName = (n: string) => n === 'pudge-testnet' ? 'Pudge testnet' : n === 'isolated-devnet' ? 'Isolated development network' : 'CKB mainnet';
