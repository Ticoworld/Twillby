# WO-014A founder review

The founder deployment runs on the existing Twillby VM using its own Cloudflare tunnel, loopback listeners, product ledger, provider database and treasury admission database. It uses the dedicated Pudge SUSD qualification channel and the independent receiving node from the accepted native qualification. The founder deployment serves the application backend from `34faa78` and the frontend from `c57a9f6`. The frontend sets `VITE_TWILLBY_RELAY_DEMO_URL` to Founder Relay for all demo links, including the sample tour. Historical evidence links reference the releases they document. The public deployments and expiry experiment use their existing infrastructure.

## Access

- Customer. Open [Relay](https://twillby-founder-relay.getmatterkeep.com/), choose **Were you given an invitation code?**, enter the assigned code, and select **Use invitation**. Replay the starting configuration and request sponsored help. Use a separate browser profile for this role.
- Expert. Open [Expert Desk](https://twillby-founder.getmatterkeep.com/app/provider), sign in with the expert credentials, open the incoming case, and submit findings, the patch and concrete verification steps. Accept the displayed fee and outcome terms before publishing.
- Business. Open [Business Outcomes](https://twillby-founder.getmatterkeep.com/app/organizer?tab=outcomes) and sign in with the business credentials. The programme is **Warehouse cutover help** at **Ridge Outfitters**. Track product verification and payment separately.

The private access pack contains the founder customer code, five individual tester codes and the two staff credentials. Share one customer code per tester. Each code provides one scoped case with a 0.01 SUSD allowance and requires no email or wallet. The 0.07 SUSD initial allocation covers the founder, the five testers and the completed smoke test. The sponsor integration expires January 11, 2027 at 13:51 UTC. Each funded review has a five-minute delivery and verification window.

## Timing the human walkthrough

Allow 15–20 minutes for a scheduled walkthrough. Before the paid request, both participants sign in where needed, open their browser profiles, and read the incident trace together. The customer can run the failing replay and inspect the diagnostics before starting the review. Give the expert time to investigate the trace and draft findings, a candidate patch and verification steps. Keep the customer at the keyboard for the live replay and invite both people to take notes on how much untimed preparation they needed.

Start the sponsored request when the expert is ready to pick up the case. The five-minute clock begins when the provider receives the Fiber hold. It covers delivery, applying the patch and Relay verification. Use the deadline shown on the agreement. For a timeout exercise, pick a separate qualification invitation, let the deadline pass and check the terminal receipt and zero reservation before starting another case. If an ordinary session needs more time, stop and agree on a fresh test slot after the current hold reconciles.

Five minutes is workable for the live part of this prepared, paired exercise. It is too short for first-time diagnosis and asynchronous expert review. The current release caps the application window at 300 seconds. It sets a 600-second invoice expiry and ends the review at least 60 seconds before the effective native expiry. Pudge RC2 requires a 9,600,000 ms minimum final TLC delta. A longer native hold does not extend the agreed review window. Verify terminal payer and receiver state before reusing the route. Use the first human sessions to measure preparation and live time separately.

## Claude qualification

Use [Qualification Relay](https://twillby-qualification-relay.getmatterkeep.com/) and the separate qualification access pack referenced in the private handoff. It contains a scoped organizer login and two customer codes. The **Warehouse cutover qualification** programme has a 0.02 SUSD allocation, capped at 0.01 SUSD per case. The integration expires December 19, 2026 at 15:18 UTC. The operator covers Expert Desk with the existing verified receiving account. Schedule each native review with the operator because the two programmes share the same pinned qualification channel, which admits one unresolved hold at a time. Use the first invite for a verified delivery and the second for timeout or cancellation.

The browser verified organizer sign-in, the 0.02 SUSD budget and entry to the Relay scenario. The founder frontend check used the first Claude invitation to open the five-minute quote and stopped before requesting a review. Claude can reopen that case with the same code. The six human codes remain available. The qualification Relay runs in the separate `twillby-claude-qualification-relay.service` and `twillby-claude-qualification-tunnel.service` units. Stop the qualification tunnel to close external access while the existing product worker reconciles any open holds.


## Hosted qualification

Chromium used distinct customer, expert and business sessions through the HTTPS founder endpoints. The customer loaded a failing Relay replay and requested assistance. The expert signed in and submitted the rendered delivery form. Relay verified the repaired configuration and updated to settled without a manual refresh. The customer reopened the receipt. Both staff sign-ins succeeded.

The Pudge sender reported **Success**, and the receiving node reported **Paid**, for `0x9b1cbec69e9bea8159761c3b1417d3ed77b03930af2f20d92c517959711ed0ed`. The hosted receipt and ledger both showed 1,000,000 SUSD base units spent, one settled review, zero routing fee and zero remaining reservation. The programme had 6,000,000 SUSD base units remaining. The browser used a dedicated smoke invitation. The founder and five tester invitations were held back.

## Operations and rollback

On `twillby-runtime`, connect over the existing IAP path. The protected runtime lives under `~/twillby-private/wo014a-verifier-3d5aaff`. Six enabled user services have the `twillby-founder-` prefix. They use loopback ports 19251 through 19255 and a dedicated tunnel. Inspect those units with `systemctl --user list-units 'twillby-founder-*'` and `journalctl --user -u twillby-founder-app -u twillby-founder-gateway -u twillby-founder-provider`.

To suspend external access, stop `twillby-founder-tunnel.service` and keep the app, gateway and provider running while active holds reconcile. Check the original payment hashes and confirm that reservations, pending dispatch claims and unpaid reviews are accounted for before stopping the worker. To resume, start the tunnel and verify both HTTPS endpoints. To roll back the founder frontend alone, restore `index.34faa78.html` as `index.html` in `release-823daeb/apps/twillby/dist`. Both sets of hashed assets remain available. Confirm that operator and platform-admin endpoints return 404 and unsigned access to `/api/me` returns 401.

Keep `verifier.key` at mode 0600 outside the release tree and retain a protected backup with the associated ledger identity and runtime configuration. Preserve the same key, provider vault, Relay cookie key and integration credential across restarts. Use protected database backups and preserve the original Fiber signer stores. Roll back the founder runtime separately. When reverting code, use a compatible verifier release against the current founder ledger and record the outstanding hashes before any service restart. Retain older provider-custody agreements on their original runtimes. Use the dedicated tunnel as the first rollback control so the public hosts stay available.


## Accepted WO-014 hosted candidate

The isolated founder and qualification environments serve `8c307b5`. This build includes the Relay redesign, the case recovery and SUSD receipt correction from `9827be9`, and the Business Outcomes fixes. Claude's [hosted walkthrough observations](../evidence/HOSTED_QUALIFICATION_FRONTEND.md) record the earlier behavior. The original settled case reopened successfully on this build.

### Business Outcomes verification

An authenticated Chromium session measured navigation to the visible Verified outcomes card. The cold run disabled the browser cache. The warm runs enabled it.

| Load | Before | After |
| --- | ---: | ---: |
| Cold | 7.27 s | 5.03 s |
| Warm | 7.29 s | 3.03 s |
| Second warm | 6.49 s | 3.40 s |

The baseline did not reproduce Claude's 25-second sample. Its network trace showed a serialized workspace bootstrap before Outcomes could fetch its own data. The updated route loads the organizer's campaign list and one report request. The critical path fell from 15 observed API responses to 5. The report request took 0.79–1.12 s after the change.

The case timeline records invitation issuance, the first linked sponsored assistance request, product verification, and the latest reconciled payment separately. The two verified cases took 20 and 21 whole seconds from the assistance request to product verification. Payment reconciliation followed verification by 1.91 and 2.80 seconds. The report showed two verified cases, 0.02 SUSD settled spend and 0.01 SUSD cost per activation. Both case rows showed Product verified, and the case detail no longer prompted for a manual decision. Manual confirmation forms remain available on cases that lack product verification.

The existing qualification codes reopened historical cases without creating a new payment. Human invitations and public deployments were preserved.

