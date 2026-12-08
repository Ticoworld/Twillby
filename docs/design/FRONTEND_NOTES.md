# Frontend rebuild notes — branch `feat/consumer-ui-craft`

Scope: frontend only. No change to the financial engine, server authorization, migrations, Fiber
adapters, signing, or runtime config. Every existing `/api` contract and URL path is preserved
(`/app`, `/app/explore`, `/app/communities/…`, `/app/wallet`, `/app/organizer`, `/app/provider`, `/app/join/:token`).

## Creative direction (v2, after review)
First pass was too saturated and badge-heavy. Reworked using three references:
- **Linear** — chrome recedes, structure is felt not seen: fewer borders, icons and fills.
- **Cash App / Buck** — a few rules applied rigorously; tangible objects instead of decorated UI.
- **Airbnb** — imagery carries the service; interface stays quiet around it.

Rules that now hold everywhere:
1. Ink + bone neutrals, one ultramarine accent (links, focus). Primary buttons are ink.
2. Colour is meaning, never decoration: **saffron = community-paid**, **jade = yours (settled)**,
   dashed saffron = promised but not yet yours. They appear as stitched lines and small markers.
3. Money is an object, not a labelled tile: the **woven pass** (community allowance) and the **ledger**
   (earnings). Amounts are explained in a sentence; no "LABEL over number" cards.
4. Pills are gone: listing type is an icon on the artwork plus a plain meta line; tags are quiet text.
5. Original woven artwork (SVG, deterministic from record id, grain, over/under strands) is the imagery.
See `DIRECTION.md` for the weave concept and motion principles.

## v3 — sponsored customer activation (Master Plan, 8 Dec 2026)
Product direction: software businesses fund expert help for users who are stuck; pay for delivery; see outcomes.
Same visual identity (weave, colour = meaning), new information architecture and copy. URLs and API calls unchanged.
- **Vocabulary** (plan §7): sponsor-facing "Activation campaigns" (was Organizer); recipient-facing "Sponsored access"
  ("Your sponsored access", "Get live help"); nav = Home · Find help · Sponsors · Funds; workspaces = Campaigns · Expert.
  Allowance is always phrased as permission to use a service, never as a balance. Personal funds/earnings are demoted
  (P2): shown in the side rail only when non-zero, never the primary story.
- **Recipient home**: "Talk to an expert" rows (identity, rate, block limit, who pays) → "Or get it done for you"
  (reviews, tools) → earn tickets last. Sponsored-access pass with a *Get live help* action sits in a sticky context rail.
- **Sponsor workspace**: tabs Campaign · Recipients · Experts & services · Rewards. New **Outcomes** panel: sessions
  finished and paid to experts come from real activity; *blockers resolved* and *cost per resolved blocker* show
  "Not yet recorded / Not yet available" (never $0) until the backend reports outcomes (plan §4).
- **Outcome confirmation**: after a finished session/review the recipient is asked "Did this get you unstuck?". It renders only
  if the agreement payload contains an `outcome` key, so nothing is invented against today's API. Copy states that
  settlement is not resolution.
- **Desktop space**: page cap raised to 1560 (1840 on ultra-wide); rail expands to a labelled 232 px sidebar ≥1180 px;
  Home is a two-pane layout with a sticky rail ≥1100 px (mobile order keeps the pass first, then help); featured cards span
  two tracks instead of the whole row; organizer overview is a 2–3 column bench; cockpit side panel scales with viewport.
- Landing: "Don't lose customers because they're stuck.", role switcher (Sponsors / Stuck users / Experts), four-step loop,
  testnet and "pricing is proposed, outcomes not guaranteed" disclosure. No traction or revenue claims anywhere.
- Not done in the UI (needs backend, see contracts 6–9): campaign editor fields (expiry, per-user cap, approved-provider list,
  milestone), funded-vs-allocated liquidity split, expert availability, external-tool checkout screen.

## v4 — complete activation journeys (from `2af05fa`)
Everything below is frontend-only. Journeys whose backend contract is still being built sit behind feature flags
(`src/ui/features.ts`): on automatically with fixtures, on in production only via `?features=a,b`, localStorage
`twillby:features`, or `VITE_TWILLBY_FEATURES`. Default OFF, so real users never meet a step that cannot be saved.

| Journey | Where | Uses today's API | Behind flag |
|---|---|---|---|
| Campaign creation (goal → budget → experts → review → activate) | `campaign-wizard.tsx` | create community, programme, publish, approve offers, invitation | per-person allowance, expiry, milestone (`campaignPlan`, saved per device) |
| Invitation onboarding | `invite.tsx` | `POST /invitations/:token/join`, sponsorships | none; shows an honest "access is being set up" state until an allowance exists |
| Blocker intake | `blocker.tsx` (Home sheet, checkout) | none | `blockerIntake`: sent as `blocker` on `POST /commerce/agreements` |
| Expert desk (case list, brief, trail, earnings) | `expert-desk.tsx` | activity, `GET /commerce/agreements/:id` | brief and outcome appear when the API returns them |
| Resolution confirmation + sponsor outcome report | `activity.tsx`, `outcome-report.tsx` | none | `outcomes` (or auto-on when the API returns an `outcome` key) |
| External checkout + progress stepper | `external-checkout.tsx` | agreements, `planner-return` (unchanged) | none |
| Failure and recovery | `resilience.tsx` | n/a | none |

State rules: nothing is marked paid/settled/resolved client-side. A failed payment never offers a return to the other app.
Reporting shows "Not yet available" rather than 0 when no outcomes exist. Per-device campaign plans are labelled as such.

### Contracts needed from Codex (frontend is ready to switch over)
10. **Campaign** object: `objective`, `milestone`, `per_member_allowance`, `member_cap`, `expires_after_days`, `approved_offer_ids`,
    and `POST /programmes/:id/plan`. The wizard then drops the device-only save (`campaign.ts` is the single adapter).
11. **Automatic authorization on invite join**: `POST /invitations/:token/join` response should include the granted
    `allowance`, `expires_at` and `sponsor_name`, so the arrival screen shows them without a second fetch.
    Optionally `GET /invitations/:token` (public preview: sponsor, objective, allowance) for the pre-accept screen.
12. **Blocker** on agreement create/read: `{area,title,detail,tried,urgency}`; visible only to the member, the expert and the sponsor.
    Activity rows should expose `blocker_title` and `outcome`.
13. **Outcome**: `POST /commerce/agreements/:id/outcome {outcome:'resolved'|'unresolved', note?}`, member-only, idempotent.
14. **Reporting**: per-campaign aggregate (requested, finished, resolved, unresolved, awaiting, paid by outcome) so the report need not
    derive from activity rows, plus recipient display names or stable pseudonyms for the case list.
15. **External checkout**: `external_app` (name/origin) on the agreement or planner challenge, so the page can name the requesting app
    instead of using the referrer. Return endpoint should reject unsettled agreements (the UI already refuses to offer it).

## Verification (v4)
`node test/ui-flows.mjs` drives nine workflows at desktop (1360) and mobile (390) with assertions and per-step screenshots in
`docs/evidence/screenshots/flows/`: campaign, invite→brief→expert→checkout→session, expert desk, resolution, sponsor report,
external checkout, external payment failure (no return), degraded API / offline recovery, invalid invitation.
Not verified: live API, real LiveKit media, wallet popups, keyboard/screen-reader audit.

## Experience changes
- Landing: one idea, role switcher driving the animated weave, public preview cards, sign-up in a sheet.
- Home: pass + ledger, "worth a look" (de-duplicated, sponsored first), tickets for ways to earn, communities rail.
- Explore: search + sliding filter, staggered results, test-like listings hidden behind a toggle.
- Service detail with shared-element transition from the card art; checkout is a sheet (who pays, block stepper, exact cap).
- Live Session cockpit: spend ring, left-to-spend, per-block marks, Join/Stop; persistent capsule with Stop on every screen;
  media stack lazy-loaded only on join (was in the main commerce chunk, 833 kB).
- Reviews: stepper timeline; resource delivery reader + download; receipts with expandable payment details.
- Money: unactivated account is a normal state ("No personal account yet"), reward lifecycle threads, payout sheet.
- Organizer / Provider: own sub-navigation, correct active states, accurate empty states, sheets for forms.
- Fixed defects: duplicate listings, "Welcome, Public" (generic names are dropped), misleading balance-unavailable,
  broken provider receipts (single receipt component), wrong active nav in workspaces, removed-tab instructions,
  misleading organizer empty states, repeated service/community text.

## Implementation
- `apps/twillby/src/ui/` — `ui.css` (tokens, components), `art.tsx` (mark, icons, artwork, spot art),
  `core.tsx` (router with View Transitions, data context, polling, toasts, sheet, helpers), pages, `panels.tsx`
  (ported account/treasury/provider/budget logic), `activity.tsx` (agreement logic ported unchanged).
- Tailwind v4 is installed as a **utilities layer only** (no preflight) with the design tokens mapped in
  `tailwind.css` (`bg-sun`, `text-ink`, `font-display`, …) for future work. Component styles stay in `ui.css`.
  Note: do not name custom classes like Tailwind utilities (`ring` collided once).
- Fonts: Bricolage Grotesque + Figtree, self-hosted via `@fontsource-variable`.
- State shown as paid/held/spent is always read back from the API (polling while anything is in flight);
  nothing is marked settled client-side. Idempotency-key logic is unchanged.
- Reduced motion: transitions/animations/view transitions disabled; state changes remain.
- Removed legacy frontend files (old `App`, `consumer.tsx`, tasks/commerce workspaces, panels, css). `consumer-data.ts` gained
  types and per-programme failure isolation (`degraded`).

## Fixtures (development only)
`src/ui/fixtures/mock-api.ts`, compiled in only with `VITE_TWILLBY_FIXTURES=1` (see `.env.development.local`, git-ignored).
Shows a permanent "FIXTURE DATA · NOT REAL FUNDS" bar. Scenarios: `?fixture=member|organizer|provider|new|public|signedout`.
Production build verified to contain no fixture chunk.

## Verification
- `tsc --noEmit` clean; `npm run build` OK; `npm test` 68/68.
- `node test/ui-screenshots.mjs` renders all journeys at 390 / 820 / 1360 px → `docs/evidence/screenshots/ui/`.
- Not verified here: live API behaviour, real LiveKit media, owner-wallet popups, external wallet connector, planner return
  (code paths ported verbatim but need local qualification against the live stack). Keyboard/screen-reader pass is partial
  (native `<dialog>`, labelled controls, focus-visible rings); a full audit remains.

## Backend contracts that would improve the UX (not implemented; for Codex)
1. `GET /api/commerce/agreements/:id` — include `offer_id`, `unit_seconds`, `next_charge_at` so the cockpit can show a true
   countdown instead of inferring from offer lookup.
2. `GET /api/commerce/sponsorships` — include `expires_at`, `revoked_at`, `community_id` so allowances can show expiry and group by community.
3. `GET /api/me` — optional `onboarding` flags (`hasJoined`, `hasPersonalAccount`) to avoid inferring first-run state.
4. `GET /api/preview` — include a stable `offerId` / `programmeId` so a public card can deep-link after sign-in.
5. Server-sent events (or a single `/api/activity/stream`) for agreement/unit state; the UI currently polls (1 s on an open
   agreement, 4 s while anything is in flight).
6. Agreement payload: `outcome` (`null | 'resolved' | 'unresolved'`) and `POST /api/commerce/agreements/:id/outcome {outcome}`
   (member only, idempotent). Activity rows should expose `outcome` so sponsors can count confirmed resolved blockers.
7. Programme/campaign: `expires_at`, `per_member_cap`, `milestone` (sponsor-defined text), approved-provider list, member cap.
8. Programme budget: split `allocated`, `funded_liquidity` (verified), `reserved`, `settled` so the UI can distinguish allocation from liquidity (plan §5 P0).
9. Provider profiles: optional `availability` / `accepting_requests`; external checkout: a scoped, short-lived purchase request
   status endpoint so a dedicated checkout screen can show service, exact charge, source of funds and receipt/retry state.
