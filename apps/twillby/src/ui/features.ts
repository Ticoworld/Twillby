/**
 * Frontend feature flags for journeys whose backend contracts are still being built (see docs/design/FRONTEND_NOTES.md).
 * A flag is on when fixtures are active, when `?features=a,b` / localStorage `twillby:features` names it, or when the
 * build sets VITE_TWILLBY_FEATURES. Production default is OFF, so real users never see a step that cannot be saved.
 *
 *  blockerIntake    problem brief collected before a session/review request (needs `blocker` on agreements)
 *  campaignPlan     per-person allowance, expiry, objective and approved list for a campaign (Codex: shared allowances)
 *  outcomes         resolved / not resolved confirmation and outcome reporting (also auto-on when the API returns `outcome`)
 *  externalCheckout dedicated checkout for purchases started in another application
 */
export type Feature = 'blockerIntake' | 'campaignPlan' | 'outcomes' | 'externalCheckout';
const fixtures = import.meta.env.VITE_TWILLBY_FIXTURES === '1';
const named = new Set<string>();
const add = (v: string | null | undefined) => (v ?? '').split(',').map(s => s.trim()).filter(Boolean).forEach(s => named.add(s));
add(import.meta.env.VITE_TWILLBY_FEATURES as string | undefined);
try { add(localStorage.getItem('twillby:features')); add(new URLSearchParams(location.search).get('features')); } catch { /* storage blocked */ }
export const feature = (name: Feature) => fixtures || named.has(name) || named.has('all');
