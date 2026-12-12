# WO-014A founder review

The founder deployment runs on the existing Twillby VM using its own Cloudflare tunnel, loopback listeners, product ledger, provider database and treasury admission database. It uses the dedicated Pudge SUSD qualification channel and the independent receiving node from the accepted native qualification. The founder deployment serves application code from `34faa78`. The public deployments and expiry experiment use their existing infrastructure.

## Access

- Customer. Open [Relay](https://twillby-founder-relay.getmatterkeep.com/), choose **Were you given an invitation code?**, enter the assigned code, and select **Use invitation**. Replay the starting configuration and request sponsored help. Use a separate browser profile for this role.
- Expert. Open [Expert Desk](https://twillby-founder.getmatterkeep.com/app/provider), sign in with the expert credentials, open the incoming case, and submit findings, the patch and concrete verification steps. Accept the displayed fee and outcome terms before publishing.
- Business. Open [Business Outcomes](https://twillby-founder.getmatterkeep.com/app/organizer?tab=outcomes) and sign in with the business credentials. The programme is **Warehouse cutover help** at **Ridge Outfitters**. Track product verification and payment separately.

The private access pack contains the founder customer code, five individual tester codes and the two staff credentials. Share one customer code per tester. Each code provides one scoped case with a 0.01 SUSD allowance and requires no email or wallet. The 0.07 SUSD initial allocation covers the founder, the five testers and the completed smoke test. The sponsor integration expires January 11, 2027 at 13:51 UTC. Each funded review has a five-minute delivery and verification window.

## Hosted qualification

Chromium used distinct customer, expert and business sessions through the HTTPS founder endpoints. The customer loaded a failing Relay replay and requested assistance. The expert signed in and submitted the rendered delivery form. Relay verified the repaired configuration and updated to settled without a manual refresh. The customer reopened the receipt. Both staff sign-ins succeeded.

The Pudge sender reported **Success**, and the receiving node reported **Paid**, for `0x9b1cbec69e9bea8159761c3b1417d3ed77b03930af2f20d92c517959711ed0ed`. The hosted receipt and ledger both showed 1,000,000 SUSD base units spent, one settled review, zero routing fee and zero remaining reservation. The programme had 6,000,000 SUSD base units remaining. The browser used a dedicated smoke invitation. The founder and five tester invitations were held back.

## Operations and rollback

On `twillby-runtime`, connect over the existing IAP path. The protected runtime lives under `~/twillby-private/wo014a-verifier-3d5aaff`. Six enabled user services have the `twillby-founder-` prefix. They use loopback ports 19251 through 19255 and a dedicated tunnel. Inspect those units with `systemctl --user list-units 'twillby-founder-*'` and `journalctl --user -u twillby-founder-app -u twillby-founder-gateway -u twillby-founder-provider`.

To suspend external access, stop `twillby-founder-tunnel.service` and keep the app, gateway and provider running while active holds reconcile. Check the original payment hashes and confirm that reservations, pending dispatch claims and unpaid reviews are accounted for before stopping the worker. To resume, start the tunnel and verify both HTTPS endpoints. Confirm that operator and platform-admin endpoints return 404 and unsigned access to `/api/me` returns 401.

Keep `verifier.key` at mode 0600 outside the release tree and retain a protected backup with the associated ledger identity and runtime configuration. Preserve the same key, provider vault, Relay cookie key and integration credential across restarts. Use protected database backups and preserve the original Fiber signer stores. Roll back the founder runtime separately. When reverting code, use a compatible verifier release against the current founder ledger and record the outstanding hashes before any service restart. Retain older provider-custody agreements on their original runtimes. Use the dedicated tunnel as the first rollback control so the public hosts stay available.

