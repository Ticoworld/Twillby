import {useCallback, useEffect, useState} from 'react';

/**
 * A campaign is a programme plus the activation plan around it. The programme (budget, publish, invitations,
 * approved services) is real and uses today's API. The plan fields below have no server home yet, so they are
 * kept per device and clearly marked as such until the shared-allowance contract ships (feature `campaignPlan`).
 */
export type CampaignPlan = {
  objective: string;        // e.g. "Deploy the first project"
  milestone: string;        // sponsor-defined activation milestone
  perPerson: string;        // CKB per recipient, decimal string
  people: number;           // member cap
  days: number;             // access expiry after joining
  approvedOffers: string[]; // offer ids the sponsor approved for this campaign
  createdAt: string;
  syncedToServer: boolean;  // true once the backend stores the plan
};
const key = (programmeId: string) => 'twillby:campaign-plan:' + programmeId;
export const loadPlan = (programmeId: string): CampaignPlan | null => { try { return JSON.parse(localStorage.getItem(key(programmeId)) || 'null'); } catch { return null; } };
export const savePlan = (programmeId: string, plan: CampaignPlan) => { try { localStorage.setItem(key(programmeId), JSON.stringify(plan)); window.dispatchEvent(new Event('twillby:plan')); } catch { /* quota */ } };
export function usePlan(programmeId: string) {
  const [plan, set] = useState(() => loadPlan(programmeId));
  const sync = useCallback(() => set(loadPlan(programmeId)), [programmeId]);
  useEffect(() => { sync(); window.addEventListener('twillby:plan', sync); return () => window.removeEventListener('twillby:plan', sync); }, [sync]);
  return plan;
}
/** Objectives a software business actually runs. Free text stays possible. */
export const OBJECTIVES = [
  ['First deploy', 'Get a new user to a working first deploy'],
  ['Finish integration', 'Get an API integration live in production'],
  ['Fix authentication', 'Unblock sign-in, keys or permissions'],
  ['Pass the first workflow', 'Complete the first successful end-to-end workflow'],
] as const;
