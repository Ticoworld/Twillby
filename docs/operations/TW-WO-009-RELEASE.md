# TW-WO-009 release procedure and evidence

## Retained database migration

1. Record the candidate SHA and the running fallback asset hashes. Preserve the `0491554` bundle, app, ingress, wallet and Planner configuration, original queue, and authority registry. Keep the external checkout origin and serving configuration paired with the selected app release.
2. Identify the canonical app ledger by database name and its existing ledger UUID and fingerprint. Verify the migration login owns the affected relations or can assume their owner role. Record active grants, reservations and in-flight claims, and verify the existing commerce and reward payer bindings. The restored ledger copy is a rehearsal target and has a different fingerprint.
3. With cutover authorized, pause new writes at ingress, drain active request transactions, and work from an owner-operated migration shell. Take a protected custom-format PostgreSQL dump and verify that it restores into a separate ledger. Keep worker ownership exclusive during the switchover. Preserve worker state and original payment hashes.
4. On the verified target, the existing guarded runner applies migrations one transaction at a time under its advisory lock. For the retained Pudge testnet deployment, use its explicit database name with `TWILLBY_TEST_DATABASE=1`, `NODE_ENV=test` and `npm run migrate:test` from `apps/twillby`. Use the release-runner connection only. Configure the application process separately with its existing production settings. Expected additions to the retained schema ledger are 031 through 036. An interrupted migration can resume from the committed prefix once the reported error is resolved.
5. Verify the pre-existing history entries and exact legacy financial rows, including all reservations and claims. Compare permission totals and queue states. Start the candidate privately against the original ledger, establish worker and provider readiness, and verify that the candidate points to the original enrolled treasury and configured Planner origin. Confirm the release asset hashes before moving ingress. Sponsored acceptance with a fresh real transfer requires separate authorization.
6. Recheck public TLS, private readiness, provider and LiveKit, original wallet origin, and independent Planner origin after an approved ingress switch. Keep `19ca` in reconciliation by its original hash. Its latest observed sender status was Inflight.

The historical 003 digest was reproduced exactly using LF between statements and CRLF at EOF. The runner recognizes that exact byte variant and the reviewed LF/CRLF variants for the other configured historical files. Applied rows are reused rather than edited. Altered SQL and unrecognized digests fail migration.

The rehearsal restored the retained application ledger into `twillby_wo009_release_test`. The regular runner appended 031–036. A second run applied zero migrations. Exact row digests matched across programmes, agreements, sponsorships, commerce units, physical dispatch claims and the original 30 migration rows. An isolated deploy and rollback on port 18972 served the candidate and `0491554` successively against the same migrated copy. Both app shells and their release bundles returned HTTP 200. This rehearsal started the apps with read-only SQL and financial transports disabled.

## Rollback and recovery

- Leave additive migrations in place when reverting code. If activation writes have begun, first suspend new activation purchases and preserve reconciliation under the candidate worker. The fallback worker predates shared allowance accounting. Switch the financial worker back to the fallback only after activation agreements are terminal and their reservations and claims are reconciled. If a worker cannot be handed back safely, keep the candidate worker and use a maintenance response for affected writes.
- Use the protected dump for disaster recovery or isolated diagnosis. Restoring it over a live ledger after any subsequent financial writes would discard newer state. Reconcile post-backup activity against native status and retain the authority registry, signer stores and funded channels.
- Check credential expiry before a restart. Renew only the existing required roles under the original signer and lifetime policy. Preserve each native permission and attenuated gateway audience, retain expired copies, verify each replacement, then restart only the consumers that cache those credentials. Verify a read-only node/payment probe, provider profile, treasury capacity and worker readiness. Compare the original claims before and after. Avoid creating a new dispatch for an ambiguous payment.
- Automated rehearsal verifies an expired credential is denied, the same issuer and scope work after renewal, and payment or new observation scope stays denied. The restart integration case recovers the same unit, fee and claim from its persisted reservation with one simulated send.

## Sponsored acceptance

Run the build and unit suite in an independent release directory. For PostgreSQL acceptance, provision the disposable `twillby_wo009_activation_test` and `twillby_wo009_provider_test` pair owned by the test application role. Apply app migrations and use the fixture's provider bootstrap. Set `TWILLBY_TEST_DATABASE=1` and `PGDATABASE=twillby_wo009_activation_test`. Generate a local certificate with SAN IP `127.0.0.1`, pass its paths through `TWILLBY_PLANNER_TEST_CERT` and `TWILLBY_PLANNER_TEST_KEY`, and trust that certificate in the test node process through `NODE_EXTRA_CA_CERTS`.

```powershell
npm run build
npm test
node --test --test-concurrency=1 test/commerce.integration.mjs test/customer-activation.integration.mjs test/sponsored-journey.integration.mjs
```

The suite covers walletless invitation redemption, replay and role isolation, concurrent cross-offer authorization, exhaustion, fee reconciliation, expiry, revocation, and restart recovery. The HTTPS test exercises the actual Planner redirect, secure cookie metadata, purchase grant, independent receipt validation, and delivery using a simulated provider. It attributes a Session and Planner purchase to the same blocker and checks that spend, confirmed resolution and milestone achievement change independently. The HTTP harness carries the test cookie explicitly. Browser cookie handling and real native settlement remain separate release checks.

## Allowance renewal and top-ups

The current schema keeps one allowance row per campaign and customer. Its cap covers cumulative spent plus outstanding reservations, and offer permissions have their own caps and expiry. A spent-free renewal or clearing the existing revocation timestamp would break those semantics and could let an old agreement use renewed authority before the worker stops it.

- **Active top-up.** Add a sponsor-only, idempotent, audited adjustment to the current live allowance under the programme and allowance locks. Charge the increase against unallocated programme headroom after active reservations, outstanding invitation promises, and other allowances. Respect campaign and treasury rules at the respective issuance and checkout boundaries. Keep historical spend, current reservations, and offer limits intact. Offer limit increases require explicit terms.
- **Renewal after expiry.** Preserve the same customer/campaign accounting identity but introduce versioned authorization terms with a new effective expiry and explicit offer policy. Bind new agreements to the new terms and keep earlier agreements bound to their original expiry, revocation and claims. Release expired unused permission only once. Decide explicitly whether the new term carries unused permission forward and count that amount once against campaign headroom.
- **Revocation.** Treat revocation as terminal for the authorization version. A sponsor can issue new authority through a distinct audited action. Existing holds remain tied to their original agreements and are reconciled under the original claims.
- Test renewal and top-up races against redemption, checkout, stop, and reconciliation. Include retry idempotency, expired agreements, failed fee checks and ambiguous payments. Implementation is deferred.
