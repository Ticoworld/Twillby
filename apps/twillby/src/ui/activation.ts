import {api} from '../api.js';
import type {ProgrammeView} from '../consumer-data.js';
import {useEffect} from 'react';
import {useApp, useFetch} from './core.js';

/** Customer-activation contract (docs/architecture/CUSTOMER_ACTIVATION_API.md). Money is decimal-string shannons. */
export type OutcomeKind = 'customer_report' | 'resolution' | 'milestone';
export type OutcomeEvent = {id: string; blocker_id: string; actor_id: string; kind: OutcomeKind; status: string; evidence: string; created_at?: string};
export type Assist = {id: string; offer_id: string; title: string; kind: 'session' | 'review' | 'resource'; state: string; spent_shannons: string; reserved_shannons: string; has_delivery: boolean};
export type Blocker = {
  id: string; programme_id?: string; member_id?: string; member_display_name?: string | null; issue: string; ticket_reference: string | null;
  milestone_id?: string; milestone_version?: number; milestone_definition: string | null; created_at: string;
  outcomes: OutcomeEvent[]; assistance: Assist[];
  /** Written by the sponsor's own server when it verifies the task in its product. Separate from any manual note. */
  verified_milestone?: VerifiedMilestone | null;
};
export type VerifiedMilestone = {observed_at: string; evidence: string; invitation_issued_at?: string; assistance_requested_at?: string | null; payment_reconciled_at?: string | null; request_to_verification_seconds?: number | null};
export type SponsoredServiceSpend = {offerId: string; title: string; kind: string; host: string; runs: string; open: string; spentUnits: string};

export type Metrics = {
  settlementAssetId?: string; sponsoredSpendByService?: SponsoredServiceSpend[];
  programme_spent_shannons: string; sponsored_commerce_spent_shannons: string; blocker_linked_spent_shannons: string;
  verified_milestones?: string; verified_milestone_spend_shannons?: string; cost_per_verified_milestone_shannons?: string | null;
  confirmed_resolved_blockers: string; blockers_with_achieved_milestone: string; cost_per_confirmed_resolution_shannons: string | null;
};

export const ISSUE_MAX = 4000, TICKET_MAX = 500, EVIDENCE_MAX = 4000, MILESTONE_MAX = 2000;

const root = (programme: string) => '/commerce/programmes/' + programme + '/activation';
/** Tell every open view that a problem or answer changed, so they re-read it from the server. */
const changed = <T,>(v: T): T => { window.dispatchEvent(new Event('twillby:blockers')); return v; };
export const activationApi = {
  blockers: (programme: string) => api<Blocker[]>(root(programme) + '/blockers'),
  metrics: (programme: string) => api<Metrics>(root(programme) + '/metrics'),
  defineMilestone: (programme: string, definition: string) => api<{id: string; definition: string}>(root(programme) + '/milestone', 'POST', {definition}),
  createBlocker: (programme: string, issue: string, ticketReference?: string) => api<Blocker>(root(programme) + '/blockers', 'POST', {issue, ...(ticketReference ? {ticketReference} : {})}).then(changed),
  link: (blocker: string, agreementId: string) => api('/commerce/activation/blockers/' + blocker + '/agreements', 'POST', {agreementId}).then(changed),
  record: (blocker: string, kind: OutcomeKind, status: string, evidence: string) => api<OutcomeEvent>('/commerce/activation/blockers/' + blocker + '/outcomes', 'POST', {kind, status, evidence}).then(changed),
  invite: (programme: string, body: {spendingLimit: string; expiresAt: string; allowanceExpiresAt: string; recipientId?: string; offers: {offerId: string; spendingLimit?: string}[]}) =>
    api<{invitationId: string; token: string; expiresAt: string; allowanceExpiresAt: string}>(root(programme) + '/invitations', 'POST', body),
  revokeInvitation: (id: string) => api('/commerce/activation/invitations/' + id + '/revoke', 'POST', {}),
  revokeAllowance: (id: string) => api('/commerce/activation/allowances/' + id + '/revoke', 'POST', {}),
  /** Organizer: add budget to an active allowance, or renew an expired one. The key makes a retry safe. */
  addOffer: (id: string, offerId: string) => api<unknown>('/commerce/activation/allowances/' + id + '/offers', 'POST', {offerId}).then(changed),
  adjust: (id: string, body: {kind: 'top_up' | 'renew'; amount: string; key: string; expiresAt?: string}) => api<unknown>('/commerce/activation/allowances/' + id + '/adjustments', 'POST', body).then(changed),
  budget: (programme: string) => api<Budget>('/commerce/programmes/' + programme + '/budget'),
  createIntegration: (programme: string, body: {name: string; spendingLimit: string; returnUrl?: string; offers: {offerId: string; spendingLimit?: string}[]}) =>
    api<{id: string; name: string; expires_at: string; secret: string}>(root(programme) + '/integrations', 'POST', body),
  rotateIntegration: (programme: string, id: string) => api<{secret: string}>(root(programme) + '/integrations/' + id + '/rotate', 'POST', {}),
  revokeIntegration: (programme: string, id: string) => api(root(programme) + '/integrations/' + id + '/revoke', 'POST', {}),
};

/** Read-only preview of an invitation before accepting it (signed out is fine for an unbound link). Null when unavailable. */
export type InvitePreview = {settlementAssetId?: string; sponsor_name: string; programme_name: string; spending_limit: string; milestone_definition: string | null; expires_at: string; allowance_expires_at: string};
export const invitePreview = (token: string) => api<InvitePreview>('/invitations/' + token).catch(() => null);

/** Programme budget. Use the named fields; funded_liquidity is null unless freshly observed and the caller is the organizer. */
export type Budget = {allocated: string; reserved_total: string; settled: string; uncommitted_allocation: string; unreserved_permissions?: string | null; funded_liquidity: string | null; funded_liquidity_observed_at: string | null; allocation: string; reserved: string; task_reserved: string; spent: string};

/** Latest observation of one kind. Events are ordered oldest to newest; each kind has its own history. */
export function latest(b: Pick<Blocker, 'outcomes'>, kind: OutcomeKind) {
  const list = b.outcomes.filter(o => o.kind === kind);
  return list[list.length - 1] as OutcomeEvent | undefined;
}
/** Customer-reported and sponsor-confirmed resolution are separate facts; neither implies the other. */
export type Resolution = {customer: 'resolved' | 'unresolved' | null; sponsor: 'resolved' | 'unresolved' | null; milestone: 'achieved' | 'not_achieved' | null};
export function resolution(b: Pick<Blocker, 'outcomes'>): Resolution {
  return {customer: (latest(b, 'customer_report')?.status as Resolution['customer']) ?? null, sponsor: (latest(b, 'resolution')?.status as Resolution['sponsor']) ?? null, milestone: (latest(b, 'milestone')?.status as Resolution['milestone']) ?? null};
}
export const spentOn = (b: Pick<Blocker, 'assistance'>) => b.assistance.reduce((s, a) => s + BigInt(a.spent_shannons), 0n);
export const heldOn = (b: Pick<Blocker, 'assistance'>) => b.assistance.reduce((s, a) => s + BigInt(a.reserved_shannons), 0n);

/** Short single-line title for a case, from the issue text. */
/** Benefit redemptions are filed with a machine sentence ("... earned for visit.completed."). Say it the way a person would. */
const ACTIVITY_WORDS: Record<string, string> = {'visit.completed': 'a confirmed visit', 'purchase.completed': 'a confirmed purchase', 'order.completed': 'a confirmed order', 'renewal.completed': 'a renewal', 'referral.completed': 'a referral'};
/** The earned-benefit sentence the server files for a redemption, in the words of whoever is reading it; null for an ordinary written problem. */
export function benefitIssue(issue: string, theirs: boolean): {label: string; text: string} | null {
  const m = /^Redeem the sponsored benefit earned for ([\w-]+(?:\.[\w-]+)*)\.?$/.exec(issue.trim());
  if (!m) return null;
  const how = ACTIVITY_WORDS[m[1]] ?? m[1].replace(/[._-]+/g, ' ');
  return theirs ? {label: 'Their request', text: 'This customer earned a benefit through ' + how + ' and is using it with you. There is no written problem; deliver the service as described.'}
    : {label: 'Your benefit', text: 'You earned this benefit through ' + how + '. The business pays for the service you choose.'};
}
export function issueTitle(issue: string) {
  const benefit = /^Redeem the sponsored benefit earned for ([\w-]+(?:\.[\w-]+)*)\.?$/.exec(issue.trim());
  if (benefit) return 'Benefit used · earned by ' + (ACTIVITY_WORDS[benefit[1]] ?? benefit[1].replace(/[._-]+/g, ' '));
  const line = issue.trim().split(/\n/)[0] ?? '';
  return line.length > 72 ? line.slice(0, 70).trimEnd() + '…' : line;
}

/** A timestamp N days ahead, as the contract expects (ISO). The server enforces invite ≤ 7 days and allowance ≥ invite. */
export const inDays = (n: number) => new Date(Date.now() + n * 86400000 - 300000).toISOString();

export {explain} from './explain.js';

/** The signed-in customer's own problems, across campaigns where they hold a shared allowance. Re-read, never assumed. */
export function useMyBlockers(every = 20000) {
  const {data} = useApp();
  const ids = data ? Object.entries(data.activation).filter(([, a]) => a.allowances.length > 0).map(([id]) => id) : [];
  const key = ids.join(',');
  const res = useFetch(async () => {
    const lists = await Promise.all(ids.map(async id => (await activationApi.blockers(id).catch(() => [])).map(b => ({programmeId: id, blocker: b}))));
    return lists.flat().sort((a, b) => Date.parse(b.blocker.created_at) - Date.parse(a.blocker.created_at));
  }, [key], every);
  useEffect(() => { const f = () => void res.reload(); window.addEventListener('twillby:blockers', f); return () => window.removeEventListener('twillby:blockers', f); }, [res.reload]);
  return {...res, items: res.value ?? [], enabled: ids.length > 0};
}
export type MyBlocker = {programmeId: string; blocker: Blocker};
export const viewOf = (views: ProgrammeView[], programmeId: string) => views.find(v => v.programme.id === programmeId);

/** Plain duration for time-to-milestone, from whole seconds. */
export function duration(seconds: number | string) {
  const s = Math.max(0, Math.floor(Number(seconds)));
  if (s < 90) return s + ' seconds';
  if (s < 5400) return Math.round(s / 60) + ' minutes';
  if (s < 172800) return Math.round(s / 3600) + ' hours';
  return Math.round(s / 86400) + ' days';
}
export function medianSeconds(list: Pick<Blocker, 'verified_milestone'>[]) {
  const v = list.flatMap(b => {
    const elapsed = b.verified_milestone?.request_to_verification_seconds;
    return typeof elapsed === 'number' && Number.isFinite(elapsed) && elapsed >= 0 ? [elapsed] : [];
  }).sort((a, b) => a - b);
  return v.length ? (v[Math.floor((v.length - 1) / 2)] + v[Math.floor(v.length / 2)]) / 2 : null;
}
