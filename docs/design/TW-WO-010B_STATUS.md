# TW-WO-010B frontend checkpoint

## Regression (this checkpoint)
- `npx tsc --noEmit`: clean. `npm test`: 86 pass, 0 fail.
- `node test/ui-flows.mjs`: first full run 70 pass / 6 fail (campaign, funding-grant, asset-wizard, desktop+mobile). The failures coincided with source edits made during the run (dev-server reload). Re-run alone: all 6 pass. The remaining flows passed in the full run. A single clean full-suite run after the last edit was not completed.
- Accessibility (axe, settled + loading): **not completed on this build.** The final full scan produced no output and was stopped after ~25 minutes; treat it as unverified. The previous scan (before the SpendLedger / first-run / benefit-wording edits) had no outstanding settled-state findings.
- Real-stack scripts were not re-run after the last edits.

## Outstanding qualification gaps
- Public CKB recovery receipt and the launcher's public LiveKit handoff: need the protected public expert account; not attempted.
- Live-room permission-denied / reconnect on SUSD: blocked by the 503 below.
- Relay copy changes need a Codex redeploy.
- Settled desktop+mobile screenshots exist for business first run, provider desk, customer sponsored page, outcomes (CKB) in `docs/evidence/screenshots/product-10b/`; campaign-overview settled capture was not retaken after the final layout change.
- `a1b6bbc` (backend, outcome spend restricted to `funding='sponsored'`) is NOT merged here; Codex owns integration (now at c2d6f4e). The spend ledger already filters `funding==='sponsored'`.

## For Codex: SUSD agreement creation returns 503
- Review stack (app 18963, proxy 18967), customer with an unlocked Lumen Auth SUSD pass (cycle in `.runtime/combined-review-links.json`).
- Clicking Use on **SUSD live training** and on **SUSD training review** both give `POST /api/sponsored/commerce/agreements` -> `503 {"error":"Service temporarily unavailable. Your original request and receipt are preserved."}`. Not live-session specific, so not LiveKit.
- The 503 is the generic fallback in `commerce-routes.ts` (~line 30): any message outside the `safe` list is masked. The underlying error is not visible to the UI and I could not reach the stack's server log.
- Earlier on this stack a paired SUSD session settled; the provider desk still shows the SUSD route "Ready to receive" and 16 finished cases (several are lapsed unbilled test sessions from my retries).
- Ask: read the app log for the thrown message at that request; check SUSD provider route/signer/gateway reachability and treasury reservation for that programme.

## Frontend checkpoint 2 (branch feat/product-judge-experience, from c8eaac6)
- Accessibility: full bounded axe scan, settled + loading, desktop + mobile, 102 scans: **0 findings, 0 incomplete** (docs/evidence/a11y-c8eaac6-plus-frontend.txt). The five findings and the navigation timeout in CURRENT_STATE did not reproduce; the sponsored-page finding is consistent with sampling before the main landmark appeared, which the scan now waits for.
- Browser flows: 76 PASS, 0 FAIL against a fixture server on a separate port (`PORT=5299 node test/dev-fixtures.mjs`).
- Rejoin: the button said "Rejoin session" only while the server state was exactly `active`. After a reload the 5 s consent can lapse and the state differs, so the customer saw "Join session". It now reads "Rejoin session" whenever the session was ever entered (units, spend or active) and says nothing is charged while away. **Not verified on a paired live stack**; no backend change is needed unless the server drops an `active` agreement to a state that refuses `media-token`. Codex should confirm `media-token` + `start` are accepted for a lapsed-consent `authorized` session.
- Integration guide (`public/sponsor-integration.md`): tab names now match the app (Product, Customers), added what/why intro and prerequisites, where `TWILLBY_KEY` comes from, asset-aware amounts, and what the sponsor sees in Outcomes.

## TW-WO-011A: guided tour and usability sweep (branch feat/product-judge-experience)
- **Guided tour.** The existing public sample tour (real screens, made-up data, nothing reaches the server) is now four chapters: customer rescue (`/app/sponsored?tour=sponsored`), expert delivery and payment (`/app/provider?tour=provider`), returning customer pass (`/app/passes?tour=member`), sponsor outcomes (`/app/organizer?tab=outcomes&tour=organizer`). A guide bar on every tour screen shows the four steps, what the screen is, why it matters, and the **live version with its honest limits**: Relay is a real testnet rescue with limited trial places and needs an expert connected for live sessions; becoming an expert needs a Fiber test payout account you prove you control; customers sign up free and the business confirms visits; a campaign's Outcomes fill only from recorded payments and product reports. The explanation opens the first time a chapter is reached and then folds so the real screen is not pushed away.
- **Entry points.** Landing hero and a new "Walk the whole loop" section link into each chapter, next to the live equivalent. No new dashboard, no simulated numbers: sample screens carry the existing "Sample tour, made-up data" label.
- **Operator/live-expert honesty.** Nothing in the tour claims a live expert is online. Live sessions are labelled as needing an expert connected at that moment.
- **Usability sweep (12 pages, 390 px and 1280 px, `docs/evidence/screenshots/product-11a/`):** no horizontal overflow on any page. Fixed: expert "Settled earnings" row collapsed into a one-word-wide column on mobile; Home task card had no space under the benefits list; invitation step row wrapped unevenly on mobile; landing tour cards overflowed on mobile. Not changed: the organizer bottom bar has seven small labels on 390 px (legible, cramped).
- **Integration guide verified against the product.** Confirmed in code: key valid 30 days; customer link 30 minutes and single use; allowance 7 days; sign-up is email + password of 12+ characters with no email verification. Corrected: the "ten minutes" claim now holds only if an expert has already published a service to approve, because a new expert must first prove control of a Fiber test payout account. Added the sign-up requirements and what Outcomes shows. **For Codex:** the guide says cost per verified milestone includes actual fees; that depends on your routed-fee accounting landing as described.
- **Checks:** `tsc` clean; unit tests 86/86; browser flows 76/76; axe on the landing and all four tour screens, desktop and mobile: 0 findings (`test/tour-a11y.mjs`, run against a non-fixture Vite server because the tour is disabled in fixture builds). Not run: real-stack scripts, paired live-room recovery.
