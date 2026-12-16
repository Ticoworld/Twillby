# Public product evidence (TW-WO-011B)

Registration-free page at `/?evidence` (also `/app/evidence` once the server lists it). Source: `apps/twillby/src/ui/evidence.tsx`, data in `evidence-data.ts`. It makes **no API request**: every fact is a dated record transcribed from the project's qualification documents, shown with its source document and section. Nothing is generated, measured or estimated by the page.

## Five classes, never mixed
Public transaction (public deployment, test network) · Isolated qualification (separate ledger and signers) · Operator-assisted native (hand-run Fiber experiment, explicitly not production commerce) · Sample data (the guided tour) · Human validation (independent people).

## What it shows
Settlements (hashes, amounts, fees, sender times), provider earnings against sponsor spend, verified outcomes with the originating product named (Relay, Workshop Planner, an integration report), payment timings with what each timing does and does not measure, the three-node fee-bearing routed payment in its own labelled section (including the failed first attempt and the unresolved natural-expiry payment), and an unresolved list (including two failed dispatch claims and an earlier in-flight transfer).

## Honest gaps shown on the page
- **No independent human validation is recorded** (operator-controlled browsers, synthetic microphones, fixture visits).
- Fiber payment hashes are off-chain and cannot be checked by a visitor; only channel funding transactions link to the Pudge explorer (explorer returned HTTP 429 when I tried to re-open one, so those links are unverified from here).
- Records are as of 2026-12-11 and are not live.

## Discoverability
Landing header and footer, a line under the landing tour section, the tour bar ("What is real? See the evidence"; leaving for the evidence also leaves sample mode) and Relay's entry page.

## Guardrails (tests)
`src/evidence-data.test.ts`: every payment has a source, a date and a full 64-hex hash or an 8-hex ending; no email, credential word or UUID in any record; routed payments never appear in the ordinary settlements list; human validation is never claimed. It also asserts every tour chapter path is a path the server serves (this caught `/app/passes`, which is not served; the real route is `/app/benefits`, now fixed in the tour). `test/evidence-check.mjs` checks the page in a browser: no API request, labels present, filters, axe 0 findings, links from landing and tour, Back returns to the tour.

## Backend or operations dependencies for Codex (none required for the page to work)
1. **Clean URL (optional):** add `evidence` to the `consumerPath` allowlist in `consumer-routes.ts` so `/app/evidence` is served; the frontend already supports it. `/?evidence` works today.
2. **Deploy:** the public site and Relay still run older builds, so the page, tour and Relay link are not public until released.
3. **Live data (optional, would replace dated records):** a read-only, sanitized public endpoint exposing per-programme settled totals and payment-session timings, and a way for third parties to confirm a Fiber payment hash, would let the page show current figures. Not built; not faked.
4. **Record discrepancy:** CURRENT_STATE refers to the original in-flight transfer as ending `49ca`, PUBLIC-SPONSORED-QUALIFICATION gives the full hash `0x1919…19ca`. The page quotes the full hash and says so; please reconcile the records.
5. **Sources are in a private repository.** If those documents are not to be public, the page's "Source:" lines are traceable only for reviewers with access.

# TW-WO-012B: customer completion experience
Changes to the sponsored case page (`sponsored.tsx`), frontend only:
- After delivery the page leads with one next step: "Apply it in <product>" with a single Back button, instead of three competing actions. The product's own check verifies the result.
- "Did this get you unstuck?" is optional; "Yes" is one tap with no note required (only "Not yet" asks what is wrong).
- New receipt built only from the case's payment records: problem, help received, result as confirmed by the sponsor's product, "You paid 0. <Sponsor> paid <amount> for the work delivered", per-service lines, and a link to the evidence page. Before/after: `docs/evidence/screenshots/product-12b/{before,after}`.
- A single offer reads "Your help from <sponsor>" rather than "Choose how you want help".
Verified: tsc clean, 76 fixture flows, axe 0 findings. NOT verified on the real stack: the live walk (`ui-real-sponsored.mjs`) returned 409 "Programme allocation exceeded" on the local founder-review stack, so session creation could not be exercised; the Relay arrival screen was not re-walked live.
Backend asks for Codex: (1) the local review programme's allocation is exhausted, so a live customer walk needs a reseed; (2) an optional customer-readable receipt field with the expert payout state per service would let the receipt state "paid" from server data rather than infer it from `state=finished` and `spent>0`; (3) Relay's "come back here" return-to-product copy is unchanged and needs Codex redeploy to show the evidence link.

## TW-WO-012B completion (merge of main aa1778f)
- Receipt now separates three facts: **Delivered**, **Charged to the sponsor** (the agreement's recorded spend, explicitly not provider payout) and **Verified result** (only the sponsor product's confirmation counts as resolved). Customer feedback is retitled "Your feedback (optional)" and states it is recorded separately and does not change the verified result. "Unstuck" and "Paid" wording removed.
- Relay's task-first entry, trial steps and JSON receipt came from Codex (1d87e30, 6734c79) and merged without conflict; not changed here.
- **Not done: the real journey walk.** `ui-real-sponsored.mjs` still returns 409 "Programme allocation exceeded" on the local founder-review stack, and the public Relay trial places are limited and were not consumed. So fresh visitor → paid help → return → verification → receipt has NOT been exercised end to end on real infrastructure by this work; only fixture flows (76 pass, axe 0, tsc clean).
- Needed from Codex: a funded review programme (or reseed) and an authoritative receipt field on the case API giving per-service provider payout state; once it exists, the receipt's "provider payout is not shown here" line should be replaced with that field.

## TW-WO-012B live qualification (funded review stack, handoff 2306f25)
UI built from this branch served by `test/frontend-proxy.mjs` in front of the review app (19027); cases created through the review launcher; `test/ui-real-journey.mjs m|d`.
- Receipt now reads the authoritative `GET /sponsored/receipt` (935737a contract): payout status, sponsor expenditure (principal + routing fee) and `productOutcome` are shown as three separate facts; the page polls while payment is pending. "Delivered" requires an actual delivered document.
- The "Resolved" step and heading now require product/sponsor verification; the customer's own answer is labelled feedback and never moves it.
- Live results (fresh case each run): desktop 10/10 and mobile 10/10 checks passed in the same fresh-case journey: fresh entry; reload before acting; paid guide delivery (0.01 SUSD, no network fee); receipt "payment settled" with "Not verified yet"; reload after payment; own answer saved separately; launcher's controlled product verification -> receipt "Resolved", verified. Screenshots: `docs/evidence/screenshots/product-12b/live/`.
- Defects found and fixed during the live walk: receipt claimed "Delivered"/"Next" while the guide was still confirming payment; step "Resolved" lit on customer's own answer; receipt said "Not verified" while loading.
- NOT qualified: after those fixes, the final resume step ("Resume this case" in a closed-and-reopened tab) was not re-passed. The last pre-fix run captured it mid-load; by then the review app at 19027 had become unreachable (connection refused; launcher /start returned 503 "fetch failed"), so the re-run could not complete. Needs the SSH forward/app restored, then `node test/ui-real-journey.mjs m` and `d`.
- Observed, not fixed: on resume, before the asset registry loads the allowance line briefly reads "covers up to Unavailable".
- Fixture flows: 76 PASS, 0 FAIL (run hit the 480 s wrapper timeout after completing); tsc clean.

## TW-WO-012B final qualification (from 3d2d0b3)
Fixes: the sponsored page waits for the asset registry before showing amounts (no "Unavailable" flash); a receipt outage shows "Receipt unavailable" (with retry) and makes no verification claim, distinct from the authoritative "Not verified yet"; the progress step "Resolved" lights only on product verification (`verifiedAt`), and a sponsor's manual resolution is shown in the receipt as "Sponsor's own note ... not a product verification".
Live (funded review stack, launcher 19028 / app 19027, fresh cases, UI from this branch via frontend-proxy): `test/ui-real-journey.mjs` passed 0 failures on desktop and mobile in each of four consecutive runs after the last edit, covering fresh entry, reload, paid delivery, receipt, forced receipt outage, own-answer feedback, controlled product verification, closed-tab Resume with guide, receipt and verified result intact, and no "Unavailable" text. A missing Resume or verification control now fails the test.
Test hygiene: earlier runs of this log's "0 findings, N incomplete scans" for the accessibility scan were scans that never connected (default origin 5199); the script correctly exits 1 on incomplete scans. The valid run (`UI_ORIGIN=http://127.0.0.1:5299`) is 0 findings, 0 incomplete scans over the full set. One scan run concurrently with the live walk reported a transient dark/mobile organizer contrast finding that did not reproduce alone or in the full run. Earlier a11y claims made in this log's history should be treated as unverified.
This earlier launcher run used a placeholder return host. The final private Relay run below supersedes that result. Live sponsor-manual resolution remains outside the qualified scope.

## TW-WO-012B final checkpoint: real Relay return and recovery (qualified)

Source frozen at 0df0d19 plus the Relay walk test `apps/twillby/test/ui-real-relay.mjs`. Fixture regression on that source: 78 flows pass; unit tests 90/90; accessibility 0 findings, 0 incomplete scans.

An earlier attempt did not qualify. The cause was Relay's private wrapper, whose form policy blocked the redirect to the real Twillby origin (Codex fixed it), and my script, which logged only responses and expected the public-trial receipt. Both are corrected.

Real journey against the private review Relay (private tester pass, funded review programme), mobile 390px and desktop 1280px, one pass each: unlock, request sponsored help (303 to Twillby), arrival with no "Unavailable" amount, reload, purchase of the review guide, receipt showing payment and not-yet-verified, Back to Relay, configure and replay (all checks pass, Relay verifies), close the tab, reopen Relay, Reopen Twillby, reload. Both runs: ALL PASS.

After reopening and again after reloading, the authoritative `GET /api/sponsored/receipt` returned exactly one settled payment, zero pending and zero failed, payout settled, 1,000,000 base units provider principal and sponsor expenditure, and a verified product outcome.

Limits: the UI under test ran through a local proxy in front of the review app, not the deployed origin. The few aborted asset requests in the traces occur when the page is re-pointed at that proxy and do not recur once it loads. Screenshots are in `docs/evidence/screenshots/product-12b/relay/`.

## TW-WO-013A deployed qualification

Public Relay `7de707e` served the unattended Practice Store. Chromium passed the inventory replay, returned to the benefit and redeemed the guide for 1,000,000 SUSD base units with zero fee. The dedicated routed resource checkout on public Twillby settled 1,001,000 SUSD base units, comprising 1,000,000 provider principal and a 1,000 forwarding fee. Fiber reported Success and Paid for both settlements. Twillby `1e14ed2` published the routed evidence and downloadable JSON. The private WO-012B desktop and mobile runs above used separate review cases and funding. [Public deployment and payment records](../operations/CURRENT_STATE_THROUGH_WO013A.md#wo-013a-commercial-independence)
