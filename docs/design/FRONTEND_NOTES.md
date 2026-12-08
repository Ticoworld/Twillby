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
