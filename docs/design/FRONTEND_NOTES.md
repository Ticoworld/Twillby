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

## v5 — integrated with the real activation API (`origin/codex/reward-payer` @ `3d3fb0f`)
The assumed contracts 10–14 of v4 are replaced by `docs/architecture/CUSTOMER_ACTIVATION_API.md`. Frontend-only; no backend file was touched.

| Journey | Endpoint(s) used | Where |
|---|---|---|
| Activation goal | `POST /commerce/programmes/:id/activation/milestone` | wizard (opens campaign), Campaign tab `GoalPanel` |
| Funded invitation | `POST …/activation/invitations` (limit, ≤7-day link, allowance expiry ≥ link, offers + optional per-expert cap, optional `recipientId`) | `invitations.tsx` `InviteSheet`; token shown once |
| Shared allowance (canonical) | `GET …/activation` → `allowances[].remaining/offers[].eligible` | `consumer-data.ts` loads it per programme; `allowanceFor`/`sponsoredTotal` in `core.tsx` use it. Per-service grants are only a fallback when no shared allowance exists, and are never summed on top of it |
| Join | `POST /invitations/:token/join` → `allowanceId` | `invite.tsx` reads the canonical allowance and goal after joining |
| Customers (organizer) | `GET …/activation` (`allowances`, `invitations`), revoke invitation / allowance | `Recipients` tab |
| Problem intake | `POST …/activation/blockers {issue, ticketReference?}`, then `POST /commerce/agreements {blockerId}` | `blocker.tsx`, `Checkout`; blocker is filed once per programme and reused on retry |
| Assistance history | `GET …/activation/blockers` (own rows for customers) | Home "Your problems", `ProblemSheet` |
| Customer report | `POST …/blockers/:id/outcomes {kind:'customer_report'}` (evidence required) | `ReportForm`, agreement page, Home nudge |
| Sponsor confirmation | same endpoint, `kind:'resolution'` and `'milestone'` | `outcome-report.tsx` case sheet |
| Metrics | `GET …/activation/metrics` | Outcomes tab and Campaign tab; `cost_per_confirmed_resolution_shannons: null` → "Not yet available" |
| Expert | `GET /commerce/agreements/:id` → `blocker {issue, ticket_reference}` | `expert-desk.tsx`; experts never see resolution |

Rules kept: customer-reported and sponsor-confirmed resolution are two separate facts (`Verdicts`), neither copies the other; payment,
delivered help, resolution and the activation goal are shown separately; nothing is marked resolved client-side; every number is re-read
after a write (`twillby:blockers` event + refresh). Server errors are translated in `explain.ts`.
Removed: feature flags (`features.ts`), device-only campaign plan (`campaign.ts`), the invented `/agreements/:id/outcome` call.
One device-only convenience remains: the wizard's allowance/expiry defaults pre-fill the first invitation (`twillby:invite-defaults:<programme>`);
the server never reads it.

Wizard order changed because the API requires it: offers belong to a programme, so a brand-new campaign cannot have approved experts yet.
The wizard therefore opens the campaign (budget → publish → goal) and the first funded invitation is created from the Campaign tab once
an expert has published into it.

### Still wanted from Codex (small, non-blocking)
1. Recipient display names (or stable pseudonyms) on `activation.allowances`/`blockers` for organizers; the UI labels "Customer A/B" and uses the community member list where it can.
2. Public invitation preview `GET /invitations/:token` (sponsor name, allowance, goal, expiry) so the pre-accept screen can show real terms instead of "ready for you".
3. `external_app` (name/origin) on the planner challenge so the external checkout page can name the requesting app.
4. Provider availability and a documented list of treasury/binding preconditions for `…/activation/invitations` (the error text is shown verbatim when not mapped).
5. Programme budget split (allocated / funded liquidity / reserved / settled) and an assistance-row `agreement_id` field if `assistance[].id` is not the agreement id (the UI links receipts with it).
6. `milestone_version` is read if present; expose `created_at` on outcome events (the UI orders by array order, which the API guarantees).

## Verification (v5)
`npm test` 69/69, `tsc`, `npm run build` (no fixture module in the production bundle). `node test/ui-flows.mjs` drives ten workflows at desktop
(1360) and mobile (390): campaign, invite-customer (funded invitation), invite → problem → expert → checkout → session, expert desk, customer
report, sponsor confirmation, external checkout, external payment failure, degraded API / offline, invalid invitation. Fixtures now mirror the
real response shapes and error codes (409 exhausted allowance, 403 outcome authority, 400 invalid input).
Not verified: the real server (the activation integration tests need a Postgres test database), real LiveKit media, wallet popups, keyboard/screen-reader audit.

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

## v5.1 — qualification against the real PostgreSQL-backed API

Journeys run with fixtures disabled (`apps/twillby/test/ui-real.mjs`, `ui-real-edge.mjs`; stack launched by `test/real-api-restart.sh`, isolated loopback Postgres + simulated provider). Desktop 1360 and mobile 390 both PASS:
sponsor goal → funded invitation → customer sign-up/join → problem + ticket → authorised review linked by `blockerId` → brief → expert delivers → customer reports resolved → sponsor confirms → metrics persist after reload. Edge: single-use link reuse, external checkout approval, sponsor withdrawal (customer sees "Withdrawn by your sponsor", help blocked).

Frontend change from this pass: the allowance is now read for every published programme, so withdrawn/expired allowances stay visible and never count as spendable.

### Requests for Codex
1. Recipient display names for organizers (invitations/allowances only expose ids).
2. Public invitation preview (sponsor, amount, goal) before sign-in.
3. `external_app` on the planner challenge so external-checkout return can be labelled.
4. Confirm `assistance[].id` is the agreement id.
5. Revoked allowances: keep returning them to the member via `GET …/activation` (the UI now relies on it).
6. `.gitattributes` `*.sql eol=lf` — the retained-fee checksum test fails on Windows with autocrlf.
7. Test fixture hard-codes provider port 19999; make it configurable.
8. Auth rate limit is DB-backed, so restarts do not reset it; `TWILLBY_TEST_DISABLE_AUTH_RATE_LIMIT=1` is used by the launcher.
9. Document invitation preconditions (programme allocation, approved offers).

## v5.2 — adoption of backend d035784 (invitation preview, identities, budget, adjustments, integrations)

Adopted in the frontend (all verified on the real PostgreSQL stack, desktop and mobile: `test/ui-real-integration.mjs`):
- `GET /api/invitations/:token` — the signed-out landing page and the signed-in accept screen show sponsor, amount, goal and dates before anyone creates an account. The sign-up sheet no longer opens on its own.
- `member_display_name` — Recipients and Outcomes name the customer.
- `POST …/allowances/:id/adjustments` — "Add budget" and "Renew" on each customer, with an idempotency key per attempt.
- `GET …/budget` — "Promised to customers" and "Free to promise" (organizer), and a warning when `funded_liquidity` is below the budget left.
- `provider_availability` — "Not reachable right now" on session experts, with booking blocked.
- `POST /commerce/external-checkout/context` — external checkout names the app only when the signed request verifies; otherwise says it could not verify.
- Sponsor integrations — organizer tab **Your product**: create a key (shown once), copy-ready curl/Node/Python, rules and errors, revoke, and an interactive customer-path preview that uses Workshop Planner as the example product.
- Mobile: a Me / Campaigns / Expert desk switch lives in the header on every screen below 1180px.

### Requests for Codex
1. **Embedded rescue in Workshop Planner.** `examples/workshop-planner/rescue.js` is the drop-in browser side (a "Get funded help" button that POSTs `{requestKey}` to the Planner's own `/api/rescue` and redirects to the returned `url`). Needed on the Planner server: `POST /api/rescue` that calls `/api/sponsor-integrations/handoff` with `TWILLBY_KEY` (bearer, no cookies, no Origin) and returns `{url}` only; plus `<div id="rescue"></div>` and the script tag in the Planner pages. `examples/workshop-planner/index.html` currently has duplicated markup (two checkout links, a stray `</form>`), which I left alone.
2. **List integrations.** There is no read endpoint, so "Your keys" is remembered in this browser only. Please return `integrations: [{id, name, expires_at, revoked_at}]` in the organizer view of `GET …/activation`; the secret stays one-time.
3. **Migrations 037/038 need explicit grants** for the app role (`sponsor_integrations`, `customer_allowance_adjustments`); I granted them by hand in my local database.
4. Handoff for a customer who already holds an allowance returns an invitation that cannot be redeemed (`Customer already has a campaign allowance`). A clear 409 at handoff time, or top-up of the existing allowance, would let the product show the right message.
5. Final main integration and the deployment are Codex's, as agreed. The branch is `feat/consumer-ui-craft`.

## v5.3 — founder first-run, three distinct outcome facts, accessibility, Relay return

Merged Codex `4ecb191` (Relay, `return_url`, handoff status). Verified on the real PostgreSQL stack (desktop + mobile): `ui-real`, `ui-real-edge`, `ui-real-integration` all PASS; 15 fixture workflows PASS; `test/a11y.mjs` (axe-core, light + dark, desktop + mobile, 10 screens) reports no serious findings after fixing real contrast failures (`--ink-3`, dark links, error red), landmark labels and heading order.

- **Outcome facts are separate.** Customer report, sponsor confirmation and activation goal each have their own row and source label, worded for the viewer (customer vs sponsor). The goal row reads "not recorded yet" until a goal observation exists.
- **Founder onboarding.** Campaign wizard ends in four concrete next steps. Experts & services now starts with "Choose who helps your customers" and an "Invite an expert" panel (plain programme invitation, `?as=expert`): the expert sees an expert-specific invitation and arrival, then the expert desk. "Your product" has a pre-flight checklist, optional return URL, and curl pre-filled with the new key.
- **Return to product.** `return_url` shows as "Back to {host}" on the receipt and the arrival screen. Verified in the browser with a placeholder HTTPS URL.
- **Allowance states.** Home says "Allowance withdrawn / ended" and who to ask, instead of "No access yet".
- **Legacy distractions removed from the main path:** "Start a community" and "Join community" replaced by "Start a campaign" and "Accept invitation"; empty Earnings panel hidden; "Community-paid pass" now "Sponsor-paid pass".

### Requests for Codex (Relay flagship)
1. **Server-verified milestone.** The UI has a "Goal" fact but only the sponsor can record it today. Please expose a verified observation (for example `kind: 'milestone'` with `verified_by: 'sponsor_server'` and the integration id, written when the sponsor's server posts a signed completion), so the UI can label "Verified by your product" differently from a sponsor's manual note. The UI will render it as soon as the field exists.
2. **Handoff status in the dashboard.** `POST …/handoff/status` is bearer-only. An organizer-authenticated read (per integration: requests, accepted, paid, confirmed) would let "Your product" show live funnel numbers.
3. **List integrations** (still needed) and return `return_url` on them.
4. **Relay in-product rescue:** Relay's page needs only `examples/workshop-planner/rescue.js`'s pattern; Relay already implements the server side. Please confirm the Relay UI shows the Twillby sponsor name and amount before redirecting.
5. Deployment and main integration stay with Codex. Local databases need migrations 037–039 plus grants on `sponsor_integrations` and `customer_allowance_adjustments` for the app role.


## Released product integration

Relay is the deployed embedded rescue reference. The public contract for case handoff, status, milestone reporting and repeat assistance is in [the sponsor integration guide](https://twillby.getmatterkeep.com/sponsor-integration.md). The organizer's activation response includes persistent integration metadata. The organizer can rotate or revoke a key and set an HTTPS return address when creating one. The verified milestone count and reconciled cost appear independently from organizer-recorded outcomes. Migration 040 grants the public runtime only the access it needs to the observation and case tables.

## v5.4 — merged main e4e7d2e: verified milestones, integration management, repeat cases

Earlier requests now implemented by Codex and adopted: integrations list/rotate/revoke (server-side), `return_url`, handoff status, server-verified milestones (`verified_milestone` on cases; `verified_milestones`, `cost_per_verified_milestone_shannons` in metrics), cases with `issue`, repeat assistance via `previousRequestKey`. The earlier `rescue.js` Planner drop-in is removed; Relay is the reference embedded journey.

- Outcomes tab: **Verified by your product**, **Time to milestone** (median across verified cases) and **Cost per verified milestone**, separate from customer-reported and sponsor-confirmed resolution. A case shows the product's evidence and how long it took. The sponsor's manual "goal reached" control is hidden once the product has verified.
- Your product tab: step 4 documents milestone reporting and returning customers; snippets send `issue`.
- Customer arrival from a product shows their problem, the sponsor's allowance, sponsored services and a way back.
- Exhausted allowance: service page says the allowance does not cover it and how much is left.

Verified against the real stack: `ui-real-integration` (handoff, retry, verified milestone, repeat case, join, top-up, expert invite, revoke), `ui-real-edge` (reused link, external checkout, withdrawn, exhausted, expired + renew).

### Genuine remaining blockers
1. **Live sessions** cannot be run against the real backend here: the local stack has no LiveKit media, and public Pudge marks sessions unavailable in preview. Session UI is only fixture-tested.
2. **Relay itself** requires HTTPS origins, so it cannot run against the local HTTP stack; I exercised its server-side calls (handoff, milestone, repeat) directly and the customer and sponsor screens in the browser. A walk through the deployed Relay by a human is still needed.
3. **No real human sessions yet.** Usability is judged from scripted journeys and automated accessibility checks only; no screen-reader pass.
4. External-checkout return from a separate planner origin needs the deployed Planner.

## v5.5 First impression, metadata and expert earnings

- **Positioning:** HTML title, description, Open Graph and Twitter cards, manifest name and description, README title and the landing hero now describe sponsored customer activation. A 1200x630 `og.png` was added. Each section sets its own `document.title`. `package.json` still has the legacy package name `twillby-community-economy` (Codex's area; renaming it touches the lockfile).
- **Landing:** hero reads problem, funded expert, verified result. The four-step strip is "A customer gets stuck, You fund an expert, Expert is paid on delivery, Your product verifies it worked". Secondary action is "See it live" (Relay). A one-line testnet note replaces implied production claims.
- **Relay and Planner encoding:** the "Relay · Developer sandbox" header, the result separators and the Planner "…" status had been saved as single-byte Latin-1 (invalid UTF-8), which rendered as the replacement character. Re-encoded as UTF-8. `test/utf8-check.mjs` now fails on any tracked text file that is not valid UTF-8. Needs a Relay redeploy to show on the live URL.
- **Expert desk:** cases list the sponsor, finished cases read "Paid by {sponsor}", a "Paid by" breakdown appears when an expert has been paid by more than one sponsor, and a case verified by the sponsor's product shows that with time to milestone. Payment is still described as delivered work, separate from resolution.
- **Integration doc:** `sponsor-integration.md` gained a Quickstart and Troubleshooting section.
- **Keyboard:** `test/keyboard.mjs` (tab order, focus rings, modal focus containment, Escape and focus return, headings, names, landmarks) passes at 1360 and 390. No real screen reader (NVDA, VoiceOver) was available; this is an accessibility-tree check only.

## v5.6 Public inspection (anonymous, pre-redeploy)

- Live app, Relay and Planner were still on `9ce7ccb` (old title, Relay replacement-character header). Only anonymous surfaces were inspected; no accounts were created on the live service.
- **Relay result:** was one line of raw numbers ("Inventory A: 5, Writes: 8 ...") with the target hidden in a collapsed section. It now states pass or not yet, and lists each of the six checks with what was expected. The verifier (`verifyInventory`) is untouched; the page reads its `passed` flag.
- **Relay help section:** now says why to use it (a sponsor pays an expert, no wallet) and, for visitors without a code, that access is by private tester code. Previously a judge hit an unexplained password box.
- **Planner:** "Workshop Commons members ... community sponsorship" replaced with sponsored-pass wording; removed a duplicate checkout link and stray `</form>` from the root `index.html`.
- **Multi-sponsor provider view:** the frontend is ready (Paid by breakdown), but the backend has one enrolled commerce treasury, so it cannot be exercised on Pudge until a second funded sponsor route exists.

## v5.7 Public release `fe7514d` inspected; first-run for strangers

Deployed and confirmed: new title, UTF-8 Relay header, social image. Not yet deployed (commits after `793aea3`): Relay result and help copy, Planner wording.

Real-stack walk of a brand-new founder and a brand-new expert (no seeded data), which found:
- **Visual defect:** every empty state with a button rendered a huge stretched pill and giant icon (`.empty svg` sized the button's icon to 160px). Fixed (`.empty>svg`).
- **Landing:** the hero visual was a budget card and a session control that did not tell the story. It is now one readable example (stuck customer, who pays, verified result), labelled as an example from Relay, no invented amounts. Signed-out `/app/organizer` and `/app/provider` now show founder and expert headlines and sign-up actions instead of the generic page.
- **Expert first run:** zeros, an empty case list, a disabled button and a payout form saying "must never be paid" gave no path. Now a three-step start (payout account, service, sponsor approval) with a link to Funds that opens the account setup and says sponsors pay there. The Funds line no longer says "Optional" for an expert.
- **Founder first run:** the budget step was a dead end of "Admitted route ID / Enrollment code" under "infrastructure operator". The wording now says what the two values are and who issues them.

### Blocker for Codex (independent sponsor onboarding)
A stranger cannot fund a campaign without an operator-issued route ID and one-time code, so self-serve sponsor onboarding is not possible on Pudge today. The frontend is honest about this but cannot remove it. A sponsor-facing way to obtain funding (an operator-issued code with a request form, or a demo treasury attached to new campaigns with a low cap) would complete the independent path. The multi-sponsor "Paid by" earnings view also still needs a second sponsor treasury to qualify.

## v5.8 Funding

No new funding capability exists on `origin/main` (`dc84783`), only Relay judging passes. Merged it (kept Relay's tester-code explanation next to the judge-pass line); real-stack integration and edge suites pass at both sizes on the merged build. The contract the founder path needs is in `docs/design/FUNDING_CONTRACT.md`. It is deliberately the smallest backend change: a grant that appears as an ordinary treasury, so the existing wizard completes without further UI work.

## v6 Funding, balances and hands-on testing

Merged `b75aa25` (self-service grants, dedicated funding, funding endpoint).

- **Founder funding:** the budget step is a choice of two sources. "Twillby testnet funding" (shared) claims the grant in one action and carries the grant amount into the budget field. "Your own funded account" (dedicated) keeps the operator route and code behind a disclosure.
- **Campaign Funding panel** (`src/ui/funding.tsx`): per treasury, the source is classified by the funding endpoint, not guessed. 404 means shared grant, 200 means dedicated (Available now, Held for open help, live reading time, deposit address with Copy and the capacity caveat), 503 means "Balance temporarily unavailable", explicitly not zero, with Check again. Campaign budget (Budget panel) and treasury balance (Funding panel) are kept apart.
- **api errors** now carry `status`.
- **Bug found against the real backend:** the server returns some metric averages as decimals ("0.00"); `money()` threw on BigInt and crashed founder Recipients and Outcomes. `money()` now drops the fraction. Cost per verified milestone uses it.
- **Bug:** the Activation goal panel showed an empty edit form for a goal that existed, because it initialised before the goal loaded. It now syncs unless the founder has started typing.
- **Founder Home:** a founder landing on Home saw only the customer view of their own campaign. A "Your campaign workspace" link now leads the page. Allowance amounts fit their card at any length. Invitation and expert-invitation arrival pages show their own next steps instead of the Relay example.
- **Local testing:** `npm run try` starts the real server on a seeded campaign with friendly accounts, a customer invitation and a suggested run; `npm run dev:fixtures` serves the sample scenarios. See `docs/design/TRY-LOCALLY.md`. It applies migrations itself (migration 041 was missing from my local database and surfaced as a 503).
- **Not verifiable locally:** the grant and dedicated funding paths need a registered treasury route, which the local stack does not have. They are covered by fixtures (`funding-grant`, `funding-states` flows) and by Codex's public qualification.

## v7 — founder-first product pass (hands-on review feedback)

Driven by the first human walkthrough. Frontend only; no backend change is required.

- **Role-aware shell.** The rail follows the workspace: *Campaigns* (Overview, Outcomes, Customers, Experts, Product, Rewards), *Expert desk* (Cases, Payouts) or the customer view. A founder who signs in with no help of their own lands on `/app/organizer`; choosing "Customer view" is remembered for the session. Campaign sections are `?tab=` on `/app/organizer` because the server whitelists `/app` paths. `go()` and the link handler now keep the query string.
- **One vocabulary.** Customers (not recipients), Campaigns (not Activation campaigns), Sponsored access/invitation, Assigned to customers, Available to assign, Reserved for ongoing work, Verified outcomes, Time to activation, Cost per activation, Product integration, Manage funding. API field names are unchanged.
- **Overview leads with four numbers** (available to assign, customers, spent, verified activations), then a "next step" card that follows the founder's setup (activate, approve an expert, set the goal, invite). Goal, integration and funding follow. The duplicated Outcomes panel is gone.
- **Outcomes puts product-verified first**, then a three-line "how each outcome is known" strip (customer says / sponsor confirmed / product-verified). The empty state offers "Invite a customer".
- **Customers**: invitations show status, allowance and expiry; the empty state no longer pushes them down. Single-service access is a collapsed advanced option.
- **Landing** is a full product site for visitors: problem, how it works, who it is for, verified results, controls, FAQ, final call to action. Invited customers and experts keep the focused page.
- **Local sample data**: `npm run try` renames the seeded sponsor, people and services (Northwind API, Maya Okafor, Daniel Reyes...). Amounts stay tiny because the simulated treasury holds 0.00001 CKB; that is the backend fixture, not a display choice.

## v8 — whole-product pass (invited customer journey, money language, founder clarity)

Integrated Codex `45ee9c7`. Frontend only. Findings that need Codex are at the end.

- **Invited customer: one journey.** Accept once, before sign-up. The consent is remembered for the session, so after the account exists the join happens automatically (no second invitation page). The next screen is the problem form with the service choice and one line saying the sponsor pays. A review or guide is requested from that screen directly; only a live session goes on to the service page to pick a length. A signed-in person opening a link sees one compact card and one button.
- **Services.** A sponsored guide (resource) the invitation covers is now offered in the immediate flow. Earlier code excluded resources unless the customer came from a product handoff.
- **Navigation.** A customer with no activity and no personal funds sees Home and Find help only. Sponsors and Funds appear once they matter.
- **Checkout wording.** Sponsored requests say "You pay 0 CKB" and "{sponsor} covers up to (fees included)". The button names the action (Request help, Start session, Get resource); "Authorize payment" is only for personal funds. Service page has no hero illustration and shows "What you get" open.
- **Money display.** `money()` rounds ordinary summaries to two decimals (130 CKB, not 129.99999996). `moneyExact()` keeps full precision for receipts. Amounts under 0.01 CKB stay exact.
- **Claims.** Landing and expert pages no longer say "pay only when your product confirms" or "Twillby never holds funds". Verification of the customer's result is described as separate from payment, and shared testnet grants are described as operator-held.
- **Founder.** KPI order leads with "Customers activated", then customers, spent, "Open for new customers". "Activation goal" is "What counts as success". The invite sheet leads with services, suggests the allowance from the selected services' prices (no more 0.02 CKB), folds per-service caps away, and labels link validity ("valid for N days to accept") separately from allowance lifetime ("N days after accepting"). After creating, the sheet states what was granted.
- **Campaign wizard.** If the only treasury is a used shared grant and the community already has a campaign, the budget step says so up front and offers dedicated funding instead of failing at the end. Server errors go through `explain()`. Realistic placeholders (500 / 20 CKB).
- **Expert.** Onboarding and the publish form use plain words (Paid to, Campaign, Time to deliver, The customer / The sponsor).

### Needs Codex
1. **Grant eligibility up front.** `GET /communities/:id/funding-options` marks `already_used`. A field such as `blocks_new_campaign` (or campaign count against the grant) would let the wizard stop a second campaign without inferring it from the programme list.
2. **Invitation resend/replace.** There is no endpoint to reissue an unused invitation. Founders must revoke and create a new one. A `reissue` that revokes and returns a fresh token atomically would let the UI offer "Send a new link".
3. **Provider availability and response time.** The API does not expose typical response time or availability for non-session services, so the expert picker cannot show them. No credentials, reviews or ratings are invented in the UI.
4. **Verified amounts.** Receipts mix price and maximum network fee. A `paid_to_expert` and `fee` split on the agreement receipt would remove the need to infer which is which.

## v9 — task-first experience and sponsored case page

Merged Codex's `codex/reward-payer` (sponsored sessions backend and contract). Frontend only, except one additive field: `GET /api/sponsored/case` now also returns `maxFeeShannons` (the page needs it to set a spending cap that covers price plus fee).

- **Customer Home leads with the task.** The newest open problem is the hero: what the customer is doing, who covers it, the sponsor's goal, a four-step progress line (Described, Get help, Check the result, Resolved), the one next action, and the help already on that task. With no task it asks "What do you need to get done?". Other services are labelled "Other help available". Older problems become "Earlier tasks".
- **Case page** names the task in its breadcrumb, explains waiting, delivered, accepted, cancelled, past-deadline and failed states in plain words, and ends with "Back to your task" (or "Choose other help" after a failure).
- **Sponsored page** `/app/sponsored` (`src/ui/sponsored.tsx`): a separate, navigation-free shell for a customer who arrived from a sponsor product. Reads the handoff fragment, clears it from the address bar, exchanges it, then loads the case. No sign-up, password or wallet. Shows the task, goal, progress, "You pay 0 CKB" and what the sponsor still covers; one tap starts a covered service (session, review or guide); review material is one field; delivery, accept or cancel, past-deadline, and the customer's own answer are inline. Per-service exhaustion, withdrawn or expired allowance, no available services, an expired session (401) and a used or expired link (404) each have their own explanation. The tool's external purchase handoff (`offerId`, `planner`, `planner_request`) is verified before the app's name is shown, and returns through `planner-return` after settlement.
- **Founder overview** states the campaign goal and how many customers have reached it above the numbers.
- **Accessibility:** axe finds no serious issue in light or dark at desktop and mobile across Home, Find help, Funds, invite, founder tabs, expert desk, a service page and the four sponsored states. Keyboard: Tab order reaches Start, Request, Back and End session; Enter on Request opens the form with focus in the field.

Measured on fixtures (not the real backend): from the sponsor handoff, a guide is one click; a live session is two (Start, Join); a review is three interactions and one typed field (Request, paste material, Send).

### Not yet validated
- The real-backend sponsored journey and genuine LiveKit/Pudge runs. The frontend review database `twillby_frontend_review_test` holds migration `042_sponsored_sessions.sql` with a checksum that does not match the committed file (applied before the commit), so `try-local --frontend` stops at migration. Needs Codex to reconcile or recreate that database.

## v10 — expert desk, host room, invitation arrival

Merged Codex's `b6aa334` (sponsored frontend integrated, backend qualified). Frontend only.

- **Expert desk leads with what needs the expert**: "Waiting for your review", "Customer is in the room", or a calm "Nothing needs you right now" / "N requests are waiting for customers to start", before any totals.
- **Host view of a session or case** is no longer shown as the customer's: breadcrumb is Expert desk, the workspace rail stays on Expert, and the wording speaks to the expert (Earned, Most you can earn, Earning per block, "{sponsor} pays you for each block that runs while you are both connected").
- **Invitation arrival** shows the three steps (describe, pick help, get unstuck), says accepting charges nothing, hides the Home/Find help dock while the visitor is deciding, and the "Invitation" tag is centred. "Ticket or reference (optional)" no longer wraps onto two lines.
- **Dark mode** was reviewed on Home (task hero), expert onboarding, invitation arrival, expert desk, host case, organizer, sponsored and funds at mobile and desktop (`docs/evidence/screenshots/dark/`). No contrast or layout defects found beyond those fixed above; axe passes in both schemes.
- **Real backend (port 18963)** with the review stack's seeded accounts: expert desk and customer Home render against real data with my build served from `dist` (`docs/evidence/screenshots/real-frontend/`). The seeded stack has only two finished guide purchases and no open problem, so the task hero, review delivery and live room were not exercised against it.

## v11 — real-backend walkthrough

Run against the isolated frontend review stack (port 18963, simulated payments) with this checkout's `dist` served through `apps/twillby/test/frontend-proxy.mjs` (port 18967, forwards `/api`), because the stack serves its own build. Scenarios are seeded by `apps/twillby/test/seed-frontend-scenarios.mjs <runtime.json>`: a founder, a customer with an open problem, a configuration review waiting for delivery, a live-session request and a guide.

Walked end to end as real accounts: customer Home with the task hero; expert desk with the review; the expert delivering a review through the form; the customer reading it, accepting (15 CKB paid by the sponsor), reporting resolved; Home showing Resolved. Screenshots: `docs/evidence/screenshots/real-frontend/`.

Defects found against real data and fixed:
- A review in progress showed a Stop control and a floating "live session" capsule; the capsule is now for sessions only.
- Home showed the same unfinished help three times (resume bar, task, capsule). The resume bar is hidden when a task exists.
- A delivered review still read "in progress" on Home; it now says it is ready and offers "Read and decide".
- The expert desk's "Waiting for your review" banner used the wrong state for reviews.
- The host page repeated the customer's problem as the review input, and used session wording ("each block that runs") for reviews. Fixed.
- A session that ended with nothing used said "All done" and asked "Did this get you unstuck?". It now says the session never started, nothing was charged, and offers other help.
- If the video room cannot open, the session card kept saying "running, charging per block" with only a generic toast. It now explains nothing is charged until both are connected.
- The payout drawer for an expert with no account offered "Withdraw or close an account" and kept the connect form collapsed. The connect form is now open and withdraw appears only once an account exists.

Not exercised: LiveKit media (the stack returns 503 for the media token, so the room itself and a paid live session were not run), payout verification against a real Fiber account, and a sponsor handoff to `/app/sponsored` on the real backend.

## v12 — one product for attract, activate, retain

- Positioning: landing page, hero, meta and FAQ now say Twillby helps organizations fund what customers need to succeed. A new "One budget for the whole customer journey" section names the three moments (attract with a funded start, activate when a customer stalls, retain with benefits). The FAQ states that it started with software teams and that benefits work for any activity the business can verify. The payment claims are unchanged: customers pay nothing, providers are paid for delivered work, results are reported by the product.
- Founder navigation: Benefits (retention) sits beside Product (connect); the old "Rewards" tab, which pays members for contributions, is now "Contributions" so the two are not confused.
- One Benefits implementation. Codex's parallel `Incentives` screen was folded into `incentives.tsx` on the one-call create (key returned once), cycle listing with unlock counts and the `incentive` metadata on the sponsored case.
- Real backend, 18963 via `test/frontend-proxy.mjs`: published a benefit from the founder form; reported two verified events, the second unlocked it; handoff opened the sponsored page on a phone viewport; redeemed a guide; the founder list shows 1 of 5 unlocked. Found and fixed: copy-paste examples used subject and event IDs shorter than the 16 character minimum (400 on first use), and the form allowed an amount below the cheapest selected service, which would leave a customer with a benefit they could not spend.
- Not validated: live room (the stack still returns 503 for the media token), payout verification for a new expert (needs a Fiber account), the review of a benefit by a returning customer after expiry.

## v13 — returning, ended and ordinary sponsored journeys on the real backend

- `test/ui-real-sponsored.mjs` (real stack): a customer arrives from a sponsor with no sign-up, takes a covered guide, the sponsor reports the milestone, the page shows it confirmed, the used link shows the "used or expired" screen, a fresh link for the same request key opens the same case with the earlier guide, and ending the session shows the ended screen. All passed.
- `test/ui-real-benefit.mjs` (real stack): founder publishes in the UI, two verified events unlock, the customer redeems, and a second handoff reopens the same case with history intact. Passed.
- Ended benefit: the page no longer lists disabled services. It says the benefit ended, when, what it was earned for, and keeps what was used. A fully used benefit says so. The ordinary page also collapses to one card when the sponsor stops covering help, instead of repeating a warning on every service.
- Social preview image, manifest and app wording now follow the attract, activate and retain positioning. "Stuck" remains only where it describes the activation moment.
- Still waiting on Codex: LiveKit media for the live room, payout verification for a brand-new expert, and an expired benefit on the real stack (needs a cycle whose redemption date has passed).

## v14 — expired benefit on the real backend, new-expert walk, fail-closed checkout

- **Expired benefit, real backend** (`test/ui-real-expired.mjs`): the founder API accepts a benefit whose redemption window is seconds long. After it passes, the sponsor status call returns `expired`, the customer's session is gone, and the customer page now reads "This benefit has ended" (it remembers in the tab that the case was a benefit) instead of the generic eight-hour wording. A new handoff is refused with 409 "Incentive award required", which is the sponsor product's to explain.
- **External checkout fails closed.** An unverified request (no or invalid `planner_request`) now shows "We could not verify this request" and the Approve button stays disabled. Flows: `external-unverified`; `external` and `external-failure` now carry a signed request.
- **New expert, real backend** (`test/ui-real-expert.mjs`, desktop and `SIZE=mobile`): sponsor creates the link, a new person joins, lands on the expert desk with payout as step 1, opens the payout drawer. The connect button is now a visible primary button, and an unreachable connector shows an inline explanation instead of a bare "Failed to fetch". Payout verification itself needs a running Fiber connector and was not completed.
- The expert join page heading now says "help customers succeed" (it still said "get unstuck").
- **Not verified:** the LiveKit room. The launcher's "Open customer room" button returns 503 because its call to the public Pudge session endpoint is refused (403 from this machine), so no room was opened.

## v15 — merchant benefits, customer passes, sample tour

- **Business journey (Benefits tab):** a list of programmes with live numbers (customers started, unlocked of places, used, spent, budget free), past programmes collapsed. "New benefit" is one screen: who confirms (**I confirm it** default, or **My product reports it**), what customers do (templates + plain label), what they unlock, dates, and a commitment summary (set aside now, budget free after, most per customer). Merchant mode needs no key. After publishing: invite panel with QR, link and a printable poster.
- **Confirm a visit:** paste a pass code or link, or scan with the camera (BarcodeDetector where present, `jsqr` otherwise). Receipt number is optional; an empty one generates a new visit, the same number counts once. Success, "Already counted" and "Unlocked" are distinct. The pass QR encodes a confirm link, so a phone camera opens the merchant's confirm screen filled in.
- **Customer passes:** `/app/benefit/:cycle` joins (idempotent) and shows a progress ring, what is left, a QR to show the business, and "Choose a service" once unlocked (handoff into the existing scoped sponsored page). It polls every 5 s so a confirmation appears live. Home shows "Your benefits" across businesses, unlocked first; ended and full programmes read plainly. Signed-out visitors to a pass link see a join page and return to it after sign-up.
- **Truthfulness:** merchant passes need a Twillby account and the page says so. Sponsored help links stay account-free.
- **Public sample tour:** `/app?tour=organizer|member|provider` runs the real screens on built-in sample data, with a permanent "Sample tour · made-up data" bar and an exit link. Nothing reaches the server and no trial places are used.
- **Payouts:** the connect drawer opens only when no account exists; earnings sit under the account on one column.
- **Requests for Codex:** (1) a business name on `GET /merchant-benefits` rows (the UI currently reads the part of the integration name before " · "); (2) a per-programme list of passes with progress so the business can see individual customers; (3) a confirm response that says whether the reference was already counted, instead of the UI inferring it; (4) the 18966 launcher could include a merchant-confirmed programme and a passholder.
- **Verified on the real stack (18963 via 18967):** `test/ui-real-merchant.mjs` — publish in the UI, customer joins on a 390px viewport, confirms by pasted link, customer sees progress live, unlock, redeem a guide, programme numbers update. Camera scanning and printing were not exercised in a browser with a real camera.

## v16 — operator console, camera verification, live room

- **Operator console** (`/app/operator`, tabs Overview, Businesses, Providers, Money, Health). Platform-wide and strictly read-only: no write controls exist, and a flow asserts that. A "Needs attention" list is derived from the same data as the tables: ambiguous or failed payments, degraded checks, providers with published services who cannot be paid, businesses past 90% of budget, trial capacity, open agreements. The Operator workspace appears only when `GET /api/operator/access` succeeds; anyone else sees "You do not have operator access". Contract for Codex: `docs/architecture/OPERATOR_CONSOLE_CONTRACT.md`. Runs on fixtures (`?fixture=operator`, `operator-empty`, `operator-denied`) until the routes exist. **Not connected to a real backend.**
- **Camera scan verified** with Chrome's fake camera streaming a video of the pass QR (`test/camera-scan.mjs`): the Scan button fills the pass field. Real hardware cameras, other browsers and phones remain untested.
- **Live room, customer side, on the public Pudge/LiveKit deployment** (via the launcher's live handoff and a local proxy serving this build): join with a fake microphone, see "Waiting for the expert to join. Nothing is billed until they do.", chat, end the session with 0 CKB used and the reservation released. The room is now audio-first with clear status, people with a speaking indicator, mic/camera/share/chat controls that fit a phone, and themed to the app instead of LiveKit's black panel. **Not tested:** the expert side (needs the protected host account), two-party audio, and a billed block.
- `test/frontend-proxy.mjs` can now forward to an https backend.

## v17 — real operator API, authoritative merchant fields, recovery, provider enrollment

**Merged** `284ad12` and then `02af273`. Codex integrated the operator console against the backend he built for it (`GET /api/operator/access`, `GET /api/operator/overview`, documented in `PLATFORM_ADMIN.md`), so the console keeps that rich snapshot (businesses, providers, programmes, reconciliation, trial, health). I briefly rewrote it onto the four lower-level `/api/platform-admin/*` endpoints; on seeing his integration I dropped that rewrite and kept his, because it carries the provider and programme views the paged endpoints do not. The console is read-only, shows freshness, and 403 shows "You do not have operator access". Still only exercised on fixtures from my side: **Request:** one allowlisted operator login in the 18966 launcher so I can run it against real data and look at real freshness and audit behaviour.

**Merchant/customer.** Uses `businessName`, `eventStatus` (`counted|duplicate|closed|complete`), `alreadyCounted` and the organizer pass list. Removed the name-splitting and the localStorage duplicate inference. New "Customers (n)" panel per programme (opaque pass ending, joined date, progress, one-tap confirm). Verified on the review stack with the seeded Lumen Auth passes: names, pass list, a counted confirmation and an exact replay reported as "Already counted." (`test/ui-real-passlist.mjs`). That check found and fixed a real bug: opening a scanned confirm link before the programme list had loaded left Confirm permanently disabled. **Note:** the founder's budget on this stack is too small to publish a new benefit (cheapest service is 1 CKB against a ~0.003 CKB free budget), so `ui-real-merchant.mjs` could not run its full publish-to-redeem path here. **Request:** give the founder scenario a few CKB of programme budget.
- The pass list response carries `threshold` at the top level, not per item; the UI follows that.

**Provider.** Enrollment now omits `transportId` when exactly one admitted service connection matches the verified account, explains plainly when none matches ("ask the team to admit it"), and only asks when several match. Recovery of channel funds is a separate, clearly labelled section ("Close a payment channel and recover funds") that says it is not how earnings arrive, shows each channel from the owner connector, asks for explicit confirmation, treats HTTP 202 as "checking", keeps polling while closing (the connector's claim prevents a second close), and verifies returned funds per channel through `verify-channel-closure`. Tested against a stateful stand-in for the connector (fixture flow `channel-recovery`), **not** the real connector: that needs a bounded environment with the connector running on 18416 and an allowlisted channel. **Request:** a launcher scenario with a connector and a closable test channel.

**Live room.** The room now says "Not connected yet" (not "Charging per block") until the media room is open. On the review stack (18963) a customer can authorize and start a session, the expert sees it, and both see "We could not open the video room" because this stack has no LiveKit, so the two-party walkthrough, metered settlement, interruption and reconnect remain **unverified** on a live room. The public Pudge expert needs the protected host account, which I do not hold. **Request:** a scoped expert handoff in the launcher (like the customer's) or LiveKit on the review stack, so both sides can join with fake microphones.

## v19: asset-aware screens
Superseded the earlier assumed field names. See ASSET_FRONTEND_CONTRACT.md for the rules the UI follows (registry from /api/settlement-assets, `settlementAssetId`, `*Units`, strict money, scoped context, per-asset totals, unobserved is never zero).

## v20: qualified against the combined stack (999cc86)
Walked on the real CKB and SUSD review stack (founder, returning customer, SUSD provider, operator):
- Funding shows only the treasury in the campaign's own asset; repeated provider names collapse to one with a count; "who can be paid in SUSD" reads from the server.
- A token service never says "You pay". With no sponsor cover it reads "Needs <sponsor> cover" (token programmes are sponsor-funded only).
- A benefit link (`?cycle=`) opens the campaign that owns the cycle, so a SUSD benefit confirms in the SUSD campaign.
- Operator figure tiles size to their tile; long figures such as "50,500 CKB" no longer clip.
- A running session with an unconfirmed block says "plus a block being confirmed" instead of implying nothing is owed.
- Paired SUSD live session verified with synthetic media on the local stack: both sides see each other, block 1 shows "Payment pending" until Pudge confirms it.
Not done by the frontend: the public CKB recovery receipt walkthrough (needs the protected public expert login) and the public-site LiveKit handoff (uses the protected public host account).

## v21: TW-WO-010B product experience
- **Where the budget went.** Outcomes now opens with a spend ledger built only from the programme's own payment records: each service, who delivered it, how many times it ran and what it cost, in the campaign's asset. Benefit redemptions read "Benefit used · earned by a confirmed visit" instead of the raw activity code, and providers see "This customer earned a benefit through … and is using it with you".
- **First run says what you can sponsor.** A new business sees the three workflows (funded start, help when stuck, repeat-customer benefit), what experts are paid for, and what they will see afterwards, with the create button above the explainers on mobile.
- **Readiness is not claimed falsely.** The overview no longer treats a campaign as ready when no published service can be used; it says why. Once money has been spent it points to Outcomes.
- **Resume.** An unlocked pass with `activeAgreement` offers "Resume session" and says what is open (Codex's contract).
- **Treasury setup in plain words.** Ownership, route, funding and receiving readiness are four steps; a route claimed by a verified account asks for no code.
- **Relay trial.** Explains the three steps and who pays, shows places left, says test CKB has no monetary value, tucks private tester passes into a disclosure, and replaces plain-text 409/410 dead ends with a page that says what happened and links back.
- **Accessibility.** The scan waits for settled state, retries across reloads, and also scans loading placeholders; the loading skeleton now has a role and a heading.
