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
