# Twillby project state

**Latest: personal Sessions and Reviews checkpoint, 7 December 2026.**
Five real personal payments spent 0.006 CKB with zero routing fees; a sixth funded
hold cancelled with full payer capacity restoration. Shared commerce engine,
owner-specific admitted ledger, bounded grants, direct owner Stop during a product
connection failure, held-payment owner restart, independent receipts and live
programme allocation/activity are qualified on isolated devnet. Canonical economy
and owner ledgers are at migrations 001–023; historical qualification databases and
closed account identities remain intact. Community spending remains 5.008 CKB, with
zero reservations. [Evidence and exact limits](evidence/TW-WO-004-PERSONAL-COMMERCE.md),
[architecture](architecture/ADR-005-owner-authorized-commerce.md).

The fresh account is bootstrapped and operator-run, not browser-held or newly
receiving/withdrawal-qualified. Its first-party UI temporarily holds broad owner
permission; independent wallet approval remains work. Generic remote providers,
public deployment, natural funded-TLC expiry, actual lost-send-ack recovery, capital
scale and browser receiving/recovery remain incomplete. Pudge chain transport now
passes through the reloaded private relay; this does not qualify old account recovery.

Historical snapshots below retain their original dates. The continuity inventory
at the end of `docs/HANDOFF_2026-12-06.md` supersedes older process IDs. SPEC v2.0
remains authoritative; the complete work order is not finished.

## Current qualification snapshot (2026-12-05)

- Fiber v0.11.0-rc2 with the documented Type-ID prefix resolver patch remains the selected testnet runtime. Hosted LSP, sponsor FNN, native SDK agent, Provider B SDK agent, Pudge RPC relay and browser qualification helper are running on loopback ports 18227–18231, 18116 and 8766.
- Provider B is a separate Hosted LSP tenant with its own SDK signer and committed 400 CKB channel `0x76e19afa4255e390c9bba5aeae4c5277ae2f5e4f5eb485e9c679864d3959fbfa`, funded by `0xca80c38e3634655ef6b7bab14a2b542a6dbbeaa480bd01accb02c558a0b4c48b`; it is `ChannelReady`, with 100 CKB local and remote balances and no pending TLCs. No payment to this destination has occurred.
- The former native consumer channel is no longer active. It is `Closed` with `UNCOOPERATIVE_REMOTE|WAITING_ONCHAIN_SETTLEMENT`, and retains one uncommitted inbound 1 CKB TLC from payment hash `0x16f636c3048941aef63a7aada247102277e22a2e0814923e92c50681e85e6f0f`.
- Its force-close transaction `0x5c4bd2c23b67e1d62ece2609adc68f1a3de0cf9f3270cfe83c8375f7fb137268` is committed on Pudge in block `0xf61d908b4729ee6fa26e87f096f50bc374400d65230964e1d7790500209d4864`. Output 0, 39999999543 shannons, remains live under a Fiber lock; no settlement or recovery transaction has returned it to a spendable account. Treat the 400 CKB channel capital as locked pending settlement/recovery.
- The sponsor payment is now `Failed` with `TemporaryNodeFailure`; the invoice is `Cancelled`. Sponsor `get_payment` reports zero final fee, while the original route attempt requested 500000 shannons. The sponsor route channel still shows one outbound `RemoveAckConfirmed` TLC (100500000 shannons); the consumer channel shows its corresponding inbound TLC. The 1 CKB payment did not settle and must not be retried with that hash.
- The live browser interface and direct Hosted LSP RPC bridge are implemented and the WASM adapter build previously passed. No fresh browser account has yet been created, registered, funded or used to sign. The account creation step is waiting for the user to enter a local unlock phrase directly in the browser; no phrase is recorded in chat or repository.
- The separate Provider B tenant is funded and live but unused. Sponsor is a distinct ordinary Fiber node and currently serves as the candidate Provider A destination. The two receiving identities exist, but neither has received a successful payment.
- Direct Pudge RPC confirms Provider B funding transaction `0xca80c38e3634655ef6b7bab14a2b542a6dbbeaa480bd01accb02c558a0b4c48b` committed and its 400 CKB output remains live. Its reconciled contributor ledger is in `docs/evidence/receipts/EC-PRE-02-provider-b-funding.json`.
- The live CKB relay still blocks `get_header_by_number`, which works against the official RPC directly and is required by the RC2 watchtower. The source allowlist has been corrected, but the running relay was not reloaded; watchtower settlement remains unqualified. An automated relay restart attempt was rejected by execution policy.
- A read-only tenant isolation check passed for `list_channels` and cross-tenant `get_channel_signing_status`; an invalid token was denied. See `docs/evidence/receipts/EC-PRE-01-tenant-isolation.json`. Other tenant-scoped RPCs remain unqualified.
- EC-PRE-01 remains **PARTIAL** and EC-PRE-02 remains **PARTIAL**. No successful Fiber receive, Provider A/B spend, cooperative withdrawal or browser live-signature evidence exists. Provider B readiness is not payment evidence.
- Windows ACLs on `.runtime/state` now grant full access to the local user, SYSTEM and Administrators only. WSL DrvFs still presents Unix mode `0555` for active Fiber network-key files because the mount lacks `metadata`; the FNN permission warning is therefore not fully resolved at the Unix-mode layer. Do not expand the node fleet until the remaining mode warning is addressed without disrupting active channels.

## Product direction

SPEC.md v2.0 governs: communities run funded programmes, sponsor access to independently delivered services, and enable portable member-owned earnings. The restricted sponsored-access journey is implemented and completed on the isolated devnet; sponsored passes remain authorizations, not member balances. Funded tasks, owned payouts, commerce, metering, conditional settlement and production operations remain in progress.

## Version and implementation

- Selected runtime: Fiber v0.11.0-rc2, upstream commit b6f722f5a5459f56bc253547a713de69e4443b02, with local Pudge Type-ID prefix resolver adaptation. RC is restricted to test networks.
- Matching fiber-lsp-sdk 0.1.0 at the same source revision. Native SDK tests passed 82/82; SDK WASM compilation passed.
- Pudge ckb_testnet Hosted LSP process, separate sponsor FNN, local CKB node/allowlisted RPC relay, and native consumer signer agent are running in isolated Twillby state directories.
- Browser candidate at packages/fiber-browser implements IndexedDB signer storage, exclusive Web Locks, RootSigner create/reopen, and manual signing request review. The local Chrome proof did not connect to Fiber or CKB.

## Previously qualified; current channel state supersedes the historical open-channel snapshot below

- Authenticated loopback Hosted LSP serves a registered consumer tenant.
- Consumer channel 0xbc2b53824367efb404b4972c9bcfc79967fb1837f9d880a5392b0c2cd2583cbf was previously ChannelReady with a committed 400 CKB funding output. It has since entered uncooperative remote close and is awaiting on-chain settlement as documented above.
- The separate sponsor-to-LSP channel 0x1dd8f2fdc1062862f8117354373f3e6ad727ecd0b1d442e30c6d5c5356ef8225 was previously ChannelReady with 100 CKB local and remote balances. It now has the unresolved failed-payment TLC documented above.
- The historical 100 CKB directional capacities and per-side reserve inference were pre-payment snapshots only; they do not establish present spendability.
- Contributor reconciliation for the two 400 CKB channels is retained in docs/evidence/receipts/EC-PRE-02-channel-funding.json.

## Partial and incomplete

- EC-PRE-01 is PARTIAL: runtime startup, matching SDK, native tenant signer, browser adapter build and local signer persistence are established. Live browser signing and relevant payment interoperability remain unqualified. Public Pudge Fiber peers rejected RC2 channel traffic with CHANNEL_V2 is required.
- EC-PRE-02 is PARTIAL: fresh native tenant and real channel funding were established; the consumer channel is now awaiting uncooperative close settlement. The only attempted incoming payment failed and is unresolved at the TLC layer. No Provider A/B payment has settled and no cooperative exit has occurred. Sponsored zero-CKB onboarding remains partial because the initial consumer CKB balance was not measured and no purchase was completed.
- Provider A (the sponsor FNN) and Provider B (the separate Hosted tenant) are independently controlled receiving identities; neither has a successful payment receipt. A zero-value outgoing authorization was rejected without a payment. Insufficient capacity, lost acknowledgement, browser reload during a pending operation, broader tenant/data-plane isolation, watchtower operation, cooperative close, and unilateral recovery remain unqualified.
- Four earlier tenant opens ended FUNDING_ABORTED before a funding transaction was submitted. Their failure details and the corrected nested-response parser are retained in runtime notes/scripts. The original consumer, sponsor route and Provider B each have a 400 CKB funding output; the original consumer output is now committed to a live close-lock cell pending settlement.
- The CKB node remains in initial sync. The public RPC relay remains local test infrastructure. RC2 storage migration still has four isolated test-helper failures; production full-registry migration is unqualified.

## Current acceptance and security posture

Overall TW-WO-002 remains PARTIAL. Preserve the native consumer and sponsor signer stores, including their unresolved channel state. Browser live signing is not yet qualified. The LSP CKB key has a local encrypted backup but no off-device backup. The DrvFs Unix-mode warning, signer-state rollback/nonce risks, watchtower behavior and unilateral recovery remain open.

### Browser account creation triage (2026-12-05)

At the initial browser inspection, account creation stopped at the local minimum phrase length check (12 characters); browser console errors/warnings were empty. The qualification page was updated to explain the minimum beside the field and disable creation until it is met. No passphrase was read or logged. The later browser account creation is recorded in the follow-up below.

Follow-up browser observation: the user successfully created/opened the fresh browser signer after that initial attempt. The page displayed its tenant identity and IndexedDB-backed signer status; Hosted LSP registration was still required. The open page was still serving JS `v=1`, whose registration control was disabled by a source-level readiness-gate bug. Fixed the gate and bumped the asset URL to `v=3`. A page reload and user-entered unlock phrase are required before live browser registration can proceed.

The browser registration control then enabled correctly. The first click stopped locally because JavaScript passed `Date.now()` as Number to a WASM Rust `u64` parameter; no registration HTTP request was sent. Updated all four browser time arguments to `BigInt(Date.now())` and bumped the page asset to `v=4`. The saved browser account remains unregistered; reload and local unlock are needed before retrying.

## TW-WO-003 initial foundation checkpoint — 2026-12-05

PARTIAL: the specification is now `SPEC.md`. The first application foundation is in `apps/twillby`: an unapplied PostgreSQL schema, reservation transaction, and fail-closed treasury interface. It is not yet an authenticated product or a payment implementation. See `docs/evidence/TW-WO-003.md` for current channel and relay observations and the remaining qualification limits.

## TW-WO-003 devnet progress

A real sponsored service payment succeeded on the isolated local devnet, with independent provider verification and reconciled accounting. A separate direct native payment also succeeded. Neither result qualifies Pudge or browser live signing. Current receipts and outstanding recovery limits are in `docs/evidence/TW-WO-003.md`. The product is a loopback test implementation, not a production deployment.

## Current execution state — 2026-12-06

The first integrated sponsored-service milestone now passes on the isolated local RC2/CKB devnet: a fresh member joined without a Fiber channel, used a restricted 1 CKB pass, the dedicated organizer treasury settled to an independently operated reference provider, the provider verified `Paid` on its own node, delivered the debugging guide, and programme accounting reconciled to 5 CKB allocation / 1 spent / 0 reserved / 4 uncommitted. See `docs/evidence/receipts/TW-WO-003-sponsored-devnet.json`.

The live browser signer has separately registered and funded a 400 CKB channel on that isolated devnet. Its first 1 CKB inbound invoice expired while the payment was pending; the payer remains `Inflight` with one TLC and the LSP channel has marked the matching inbound TLC `LocalRemoved`. The browser did not release its preimage. Preserve the profile and channel; never resubmit hash `0xff4b5e6740b18fb1b01e05522a256b07301bdfd6ee060e42713806f15b92154c`. The app now scopes readiness and payments to a configured direct provider channel; the unresolved browser TLC remains retained and blocks only its own route.

The Pudge browser harness separately passed disposable account creation/reopening and registration HTTP 200; the latest disposable registration attempt instead timed out as HTTP 502 and must not be repeated without a safe server-side tenant reconciliation path. The original Pudge consumer close output remains live at 399.99999543 CKB as of the 2026-12-06 05:53 UTC on-chain read; peer-side channel/TLC state was not refreshed because its read-only RPC probe did not complete. Channel/TLC recovery, required signatures, fee funding and watchtower recovery remain unqualified. Provider B's last recorded Pudge status is `ChannelReady`, not payment evidence. Preserve Pudge signer and node state.

The application is a TypeScript/React/PostgreSQL development product with an authenticated organizer/member flow, restricted sponsored passes, server-only testnet treasury integration, durable reservations and idempotent independent provider delivery. The wider SPEC v2 scope remains incomplete. The live app is loopback-only and testnet-only; do not present allocations as Fiber balances or mocked tests as settlement.

### Disposable browser requalification — 2026-12-06

Three headless Playwright contexts created and reopened separate fresh browser signers. Two closed while registration HTTP was still pending; the third returned HTTP 502 with `TimeoutError` and no tenant token. Read-only `node_info`, `lsp_get_status` and `lsp_list_tenants` calls to the same loopback Hosted LSP RPC endpoint also timed out. It is unknown whether any server-side tenant record committed, so none of the discarded registration proofs may be replayed; no channel funding or payment occurred. No existing browser signer was opened, and no service was restarted. The harness now reports failed registration with a nonzero exit. Channel signing and payment automation are still absent.

### Route isolation refinement — 2026-12-06

The product adapter requires the configured provider peer and channel, builds an exact Fiber `build_router` route using the channel outpoint, checks the fee against the authorized shannon limit, and dispatches with `send_payment_with_router`. It does not let a different treasury-node channel provide fallback liquidity. A read-only live query confirmed the route is ready with 9,800,000,000 shannons available and 0 reserved while the separate browser receive remains unresolved. No payment was executed after this change. The app process was reloaded after confirming its database had no in-flight or ambiguous product orders; the Fiber, CKB, signer, LSP, provider and browser processes and state were left running.

The current browser failure remains `Expired`/`LocalRemoved` on the receiver with the sender still `Inflight`, one pending TLC and no preimage release. RC2 has a hosted-LSP preimage-before-removal regression test, so issue #1695 is not proven to explain this state. The matching-hash guard remains global during reconciliation. See `docs/evidence/TW-WO-003.md` and `docs/architecture/REUSE_DECISIONS.md`.

### Authentication subsystem — 2026-12-06

The app now integrates Better Auth 1.7.29 (MIT) with the existing PostgreSQL `users.id` UUIDs, added account/session/verification/rate-limit tables, database-backed rate limits and a compatibility verifier for the previous local scrypt hash format. The additive migration 006 was applied successfully to a disposable PostgreSQL database; the test confirmed the legacy user ID and password hash were copied without mutation. `npm run typecheck`, `npm run build`, and `npm test` pass (6/6 unit tests). HTTP registration/login/session qualification is not established: the first smoke run's probe did not receive the expected 401, and a subsequent run blocked before database setup because a WSL process waited on the `/mnt/c` Plan 9 file bridge. The running Twillby app was not restarted, and no live database migration was applied. Email verification and reset delivery are not configured.

### Funded task foundation — 2026-12-06

Migration 007, `task-engine.ts`, authenticated task/review routes, and the responsive Tasks & rewards view are implemented in the workspace. Publishing commits the maximum award budget only after a fresh live treasury-capacity check; the shared adapter and sponsored-order reservation queries now include task liabilities. Member submissions are idempotent, organizer review serializes award caps, and closing releases only the unused reserve while retaining approved unpaid rewards. The UI explicitly labels those rewards unpaid and not spendable.

`npm run build` passed after these changes; `npm test` passes 8/8 adapter and exact-shannon unit tests; integration harness files pass `node --check`. `npm run test:visual` passed in installed Chrome and captured [organizer](evidence/screenshots/TW-WO-003-task-organizer-preview.png) and [mobile member](evidence/screenshots/TW-WO-003-task-member-mobile-preview.png) screenshots. The harness intercepts the product API with sample data and stamps both images “SIMULATED VISUAL PREVIEW · NO REAL FUNDS OR SETTLEMENT”; this is layout evidence only. PostgreSQL concurrency and simulated HTTP task acceptance cases were added and guarded to require a named disposable test DB, but were not run because the local WSL client path was unavailable and no Windows test DB credentials were configured. No migration was applied to the live app database, and the running app was not restarted. Member account provisioning, reward payout, retry/reconciliation, and real member-owned balance remain unimplemented. No financial or signer state was changed and no payment was executed.

The React app is now installable as a PWA with a public-shell service worker. Its cache allowlist excludes all API/authenticated responses; the static build and service-worker syntax pass. The offline installation/update lifecycle has not yet been browser-qualified.

Service listings now include an explicit payment-eligibility flag derived from the configured testnet provider URL, destination, CKB amount and treasury adapter reference. The member purchase control stays disabled for unconnected listings. This backend eligibility calculation compiles but awaits an isolated HTTP/database integration run.

### Durable sponsored-order recovery — 2026-12-06

The initial custom queue draft and migration 008 were replaced in source by the pinned `pg-boss@12.41.0` (MIT) subsystem. The product schema chain remains migrations 001–007; when explicit live testnet payments are configured, pg-boss uses its own `twillby_jobs` PostgreSQL schema. `dispatchOnce` inserts a durable per-order status job through the same database transaction that claims the order for dispatch. The `key_strict_fifo` queue policy serializes each order while allowing other orders to reconcile concurrently. The worker calls status reconciliation only; it cannot create invoices or resend a payment. It uses indefinite bounded-backoff retries so unresolved payment reservations are retained. Sponsored checkout returns unavailable until the queue starts.

This source adoption is not runtime-qualified. The pg-boss schema was not initialized, no app process was restarted, and the live product database was not changed. New unit tests exercise terminal, pre-dispatch, missing, unresolved and settled job behavior; the guarded PostgreSQL integration source now covers transaction rollback if queue insertion fails, one-dispatch accounting and terminal failure. Build and test results for this exact revision are recorded in the latest evidence checkpoint. The settled devnet receipt still used the earlier generic dispatcher; the route-pinned adapter still has no post-change real-payment receipt. No signer, channel, database or payment state was changed.

Checkout readiness now combines selected-route capacity with reconciliation-worker availability. Service listings stay disabled when durable status recovery is unavailable, and the member-facing reason explains the dependency. The visual preview passed with simulated responses; this does not qualify the new API response or worker runtime.

Member activity now resumes reserved/invoice-bound work with the original idempotency key and offers cancellation only before dispatch. Dispatching/ambiguous states call the reconciliation endpoint, and UI labels describe these states without exposing Fiber internals. The simulated e2e harness now contains a duplicate request after initial dispatch and asserts that the order ID and one-send count are unchanged; its syntax check passes, but it skipped for lack of the explicitly configured disposable database. The refreshed visual preview passed with mocked data; it is not payment qualification.

## Payment qualification guard and route preflight — 2026-12-06

- The sponsored testnet qualification harness now requires explicit one-shot execution approval, a named test database, exact loopback origin, an exclusive private credential file, and matching read-only database fingerprints from the harness and app server. No app data is created until these checks pass.
- The guard's safe test-database predicate and fingerprint have dedicated unit tests. `npm test` passes 16/16 and `npm run build` passes after this change; the running server has not loaded the new endpoint.
- Current isolated devnet route preview: both treasury and provider nodes report the expected test chain; the direct 100000000-shannon route is one hop over the selected ready channel, with no pending TLCs and no route fee delta. This does not establish treasury capacity because programme reservations could not be read. No invoice was created and no payment was dispatched.
- Docker Desktop's engine is stopped, and WSL has no `psql` or PostgreSQL server binaries available; no test database or service was started. The existing WSL PostgreSQL listener requires SCRAM credentials unavailable to this runner, and the current app ports 8780 and 18880 return 404 for the test-database guard. Full sponsored-payment qualification and PostgreSQL transactional suites remain unqualified until a separate named test database is available and the app is started against it.

## Member account and earnings view — 2026-12-06

- Added an authenticated account summary derived from `member_payment_accounts` and `member_rewards`. It reports verified receiving capacity separately from settled lifetime rewards, approved unpaid claims, payouts pending, and items requiring reconciliation. It returns no Fiber public key or signing material.
- Added the member account and reward-history view under Tasks & rewards. It labels settled figures as history rather than live balance, and unpaid rewards as claims. No account provisioning or member payout route is exposed until ownership and receiving liquidity can be verified.
- `npm run build` passed; `npm test` passed 17/17. `npm run test:visual` passed using mocked API data and a visible simulated-data banner. See `evidence/screenshots/TW-WO-003-task-member-mobile-preview.png`; the image is layout evidence, not live ledger evidence.
- Financial qualification status is unchanged: the existing earlier sponsored devnet payment remains the only complete payment receipt; the updated pinned-route preflight has not created an invoice or dispatched a payment. The old Pudge close output remains live and unresolved.

Pudge close output recheck at 2026-12-06 06:51 UTC: output 0 remains live (39,999,999,543 shannons). The on-chain header epochs are recorded in the new receipt. Lock args suggest a one-relative-epoch delay and the observed epoch difference exceeds it; this interpretation is provisional because the local source snapshot has no verifiable commit ID. Peer-side TLC state and the required settlement witness/signer remain unknown. No recovery attempt was made.

## TW-HANDOFF-01 latest qualification checkpoint — 2026-12-06 08:35–08:50 UTC

- The disposable PostgreSQL 16.15 cluster is running independently on WSL loopback port 55433. Product migrations 001–008 and provider migration `provider_001` were applied to named test databases. The existing PostgreSQL on 55432 was not modified. Provisioning and test commands are documented in `docs/HANDOFF_2026-12-06.md`.
- The real PostgreSQL qualification suites passed: unit 21/21; reservation/concurrency/idempotency 1/1; authenticated HTTP/community/programme/member/pass and authorization 1/1; simulated e2e 1/1; provider idempotency/independent verification 1/1; funded task ledger 1/1; payment-engine ambiguity/rollback 3/3; Better Auth legacy migration/login 1/1. The product build passed before this final read-only handoff. Browser visual previews remain mock-data layout evidence.
- **Pinned treasury-route sponsored settlement qualified on isolated devnet.** Receipt [TW-WO-003-sponsored-devnet-pinned-2026-12-06.json](evidence/receipts/TW-WO-003-sponsored-devnet-pinned-2026-12-06.json): payment hash `0x72c56645788675699dcb00da7dd59a012d230a6e68d37df45c53c871a4ea72fd`, amount 100,000,000 shannons, sender `Success`, provider invoice `Paid`, independent reference-provider delivery, fee 0, elapsed 1,601 ms. The 5 CKB programme ended at 1 CKB spent, 0 reserved, 4 CKB unspent in treasury; the repeat idempotency key returned the same order. Over-cap spend was rejected with HTTP 409 and an unapproved offering with HTTP 400. The member did not need a Fiber channel.
- The live product database now contains retained qualification fixtures: 3 users, 2 communities, 2 programmes, 4 passes, 1 delivered order and 1 settled payment attempt. The second community is an empty record created by the failed pre-dispatch r3 attempt; it has no treasury allocation. Aggregate programme allocation is 10 CKB, spent 1 CKB, reserved 0. The separate provider database has one `paid` order. Nothing was reset. The failed r1/r2/r3 harness receipts are retained under `docs/evidence/receipts/` to document the receipt-fsync, HTTP 409 expectation, and single-live-treasury/community constraint.
- The same devnet treasury/provider channel `0xa92db8bb006596a880892be8e80b1e8d40a9005e048e032e0744bbc7bb0d019e` is `ChannelReady` with no pending TLCs after the transaction: 9,700,000,000 shannons local to treasury and 300,000,000 local to provider. One 100,000,000-shannon direct native payment and one earlier generic-adapter sponsored payment are separately recorded in their dated receipts; the three successful transfers total 300,000,000 shannons. This is testnet/devnet qualification, not production custody.
- Browser receive remains unresolved and separate from the paid treasury/provider channel. A sanitized read-only recheck at 08:44 UTC reports browser payment hash `0xff4b5e6740b18fb1b01e05522a256b07301bdfd6ee060e42713806f15b92154c` still `Inflight`, fee 500,000 shannons; payer channel lookup did not find the browser channel and the receiver RPC returned `-32999`. The last retained receiver observation is `Expired`/`LocalRemoved`, unpaid, one pending TLC. Do not retry the hash, restore signer state, or release a preimage. See [the recheck](evidence/receipts/TW-WO-003-browser-receive-readonly-recheck-2026-12-06.json).
- Pudge remains unqualified: original channel `0xbc2b53824367efb404b4972c9bcfc79967fb1837f9d880a5392b0c2cd2583cbf` is closed uncooperatively; its 39,999,999,543-shannon close output was freshly confirmed live at 08:50 UTC via the existing read-only relay; see [the latest cell check](evidence/receipts/TW-WO-003-pudge-close-readonly-recheck-2026-12-06.json). Settlement witness, required signer and fee source remain unknown. Provider B's Pudge channel was last recorded ready with no TLCs and no payment; that status was not refreshed in this checkpoint.
- **Overall TW-WO-003: PARTIAL.** The sponsored-service milestone now passes on the pinned route on isolated devnet, while Pudge recovery, browser receive, member-owned accounts/payouts, live metering, conditional settlement, broader provider commerce, production identity/delivery, and remaining SPEC v2 journeys remain incomplete. No external partnership is claimed.
## TW-WO-004 initial payout checkpoint — 2026-12-06

Build, 26 unit tests and full isolated PostgreSQL regression suite pass. Cross-member payout replay now rejects. Real pg-boss stop/restart recovery passed with mock payment status and no redispatch. Actual member ownership, receipt, spending and withdrawal remain unqualified. See [evidence](evidence/TW-WO-004.md). Financial services and retained qualification databases were preserved.

## TW-WO-004 integrated checkpoint — COMPLETE for external-account devnet path

On 6 December 2026 at 10:55–10:56 UTC, the actual product UI completed sponsorship (1 CKB), funded contribution approval, verified external-account connection, reward receipt (2 CKB), independent Provider B purchase/delivery (1 CKB), reload/reconciliation and cooperative account closure. All Fiber routing fees were zero. Programme accounting is 5 CKB allocation / 3 spent / 0 reserved / 0 task-reserved. Member channel funds moved 200 → 202 → 201 CKB before closing; 400.99998944 CKB including channel reserves returned in two independently verified live CKB outputs. Total member on-chain holdings are 500.99998234 CKB including the initial 500 CKB bootstrap funding.

This is the preprovisioned external native-account path, with separate keys/state and explicit native-operator custody. It is not built-in browser receiving, zero-capital provisioning, public testnet or production qualification. The financial audit confirms one reward attempt, one member payment, two close claims, both provider orders paid, and the retained fallback DB unchanged at migrations 001–008 / one delivered order. The original sponsored channel remains ready at 96/4 CKB after the additional sponsored payment; no old receipt was replayed. Old Pudge/browser unresolved state remains untouched.

Build and 30 unit tests pass; full PostgreSQL suites passed, including process-kill pg-boss recovery with mock status. Final targeted simulated HTTP commerce test passes. Actual financial evidence and screenshots are in [TW-WO-004](evidence/TW-WO-004.md). Original qualification databases were not migrated; the four new economy databases retain this checkpoint. New member channels are now intentionally closed. Do not replay the one-shot qualifier or reopen fixture identities to reconstruct evidence.

Remaining: built-in browser receive/recovery, general account/session onboarding, production RPC/auth isolation and unified treasury accounting, capital efficiency, metering, conditional services, public hosting/testnet and pilot evidence. Current assessment: NOT WINNER-COMPETITIVE yet. Preserve/report this completed integrated checkpoint before expanding scope.

## TW-WO-004 authority cutover in progress — 2026-12-06 12:33 UTC

PM amendment prioritizes physical treasury integrity before new live payment flows.
The accepted earn/spend/withdraw fallback remains `74ebb64`; its qualification was
not replayed. Both known Windows product writers sharing treasury node 18314 now
have operator-owned database financial fences: `twillby_test` (18882) and
`twillby_economy_test` (18884). Both had zero sponsored/task reservations and only
terminal orders when fenced. Existing spent totals remain 1 CKB and 3 CKB,
respectively. Authentication, browsing and receipt reads remain available. New
financial writes are intentionally suspended until the authoritative cutover is
qualified. Do not remove either fence to resume an old binary.

The additive operational guard is separate from historical migrations; no existing
migration checksum, balance or receipt was changed. See
`evidence/receipts/TW-WO-004-physical-treasury-fence-r1.json`. The WSL legacy app on
8780 uses the separate 55432 cluster and had no enabled payment adapter or treasury
RPC configuration at inspection. Provider writers do not hold treasury authority.

Migrations 012–016 and a scoped authority gateway are under development on the
integration database only. A real RC2 scoped-auth inspection passed on LSP 18316:
observer cannot pay/create invoices, payer cannot observe/manage invoices, invoice
manager cannot pay, and all are denied channel administration. This is auth
inspection, not payment or commerce qualification. Existing root signing material,
credentials, channels, financial state and historical pending hashes are preserved.
The private treasury RPC 18314 still has the localhost operator trust boundary;
public deployment requires native authorization and network isolation.

## Current authority checkpoint — 2026-12-06 13:50 UTC

COMPLETE for isolated-devnet sponsored commerce. This supersedes the in-progress
cutover notes above; overall SPEC/TW-WO-004 remain PARTIAL. Full results, hashes,
screenshots, limitations and next work: [TW-WO-004-AUTHORITY](evidence/TW-WO-004-AUTHORITY.md).

The active canonical ledger is `twillby_economy_test`, additively migrated through
016 after a verified protected backup. Database/schema and financial controls are
operator-owned; the original `twillby_test` writer remains fenced and readable.
Physical ID: `ae269cf1-59f0-409c-af46-bb418bb17e4a`. Native Biscuit scopes are enforced
on 18314/18315/18316; product credentials require the gateway audience and are rejected
by native RPC. The app cannot mutate physical authority/claims or access the registry.

Two fresh concurrent 1 CKB sponsored requests settled in 1,961 ms total, fee 0,
sender Success/provider Paid. Current clean-route liquidity is 94/6 CKB treasury/
provider; programme allocation/spent/reserved/task-reserved is 5/5/0/0 CKB. No accepted
earn/spend/withdraw qualification was replayed. The live funding output is 300 CKB,
versus 100 CKB payment balances; the 200 CKB difference is not subsidy. Actual 20/50
participant throughput remains unqualified.

Build, 34 unit tests, targeted PostgreSQL suites and guarded simulated end-to-end
commerce pass. Recovery fixtures cover gateway death before/after dispatch claiming,
ambiguity, eight duplicate requests, fencing, independent receipt gating and exact
finalization/release. Deliberate interruption of a real payment remains unqualified.
Consumer refinements include exact CKB entry, programme allocation status, receipt
access for used passes, closed-account spending prevention, expandable technical
controls and inspected 360px mobile layouts.

Original devnet CKB/FNN processes were found absent (graceful CKB shutdown at 12:48
UTC); current persisted state was reopened, not restored from an old copy. Only absent
services were started, and nodes1/2 received native auth using the unchanged root.
The old browser TLC remains retained and contributes no capacity. Pudge and separate
external signer state were preserved. The accepted external account stays closed;
its consumed connector cap was not reset and its closed payout route is no longer
advertised as enabled.

Current Windows services: economy18884 PID27624; gateway18887 PID38624; ProviderA18886
PID25104; original provider18883 PID36356; original fenced app18882 PID7404;
ProviderB18885 PID33456; connector18416 PID32152. Recovered WSL CKB/FNN PIDs:
4105416 / 4106003 / 4106004 / 4106005. Check listeners before any launch.

Next: useful metered/conditional commerce on this canonical ledger; generalized
member/provider connections; fresh disposable browser receiving; actual participant
capital workloads and compatible hosted testnet. See
[next commerce contract](architecture/NEXT_COMMERCE_CHECKPOINT.md) and
[deployment preparation](operations/PUBLIC_TESTNET_READINESS.md).

## Sponsored Sessions and Reviews — 7 December 2026 local checkpoint

Completed the next integrated checkpoint on isolated devnet, extending the canonical
authority baseline `63cd82d`. See [full qualification](evidence/TW-WO-004-COMMERCE.md)
and [financial receipt](evidence/receipts/TW-WO-004-commerce-devnet-r1.json).

Programme-integrated host publishing, organizer approval/sponsorship, member consent
and caps, LiveKit audio/video/chat, provider notes, structured reviews and downloadable
receipts are implemented. Native settlement: six metered payments (0.006 CKB total)
and one accepted hold review (0.002 CKB), all Success/Paid, routing fees zero. Four
actual held reviews cancelled with zero expense. Stop, disconnect, reload, hard cap,
live Inflight worker restart and role/database isolation passed. Unfunded Open-to-Expired
was inspected separately; this is not natural funded-TLC expiry qualification.

New programme `2418fa38-dd31-4097-a42f-e4fc2134bd4c`: allocation 1 CKB, spent 0.008,
reserved/task-reserved 0/0. Native clean-route balances: 93.992 CKB treasury / 6.008
provider; zero active offered/received TLC value. One retained acknowledged removal
is not an active hold under the pinned commitment implementation. The unrelated old
browser TLC remains unresolved and excluded. Existing Pudge, accepted closed member
account, consumed connector allowance and retained qualification databases were preserved.

Canonical economy ledger now has migrations 001–020. Operator-owned controls remain;
the separate commerce provider/vault database is `twillby_commerce_provider_test`,
with its own restricted role. DPAPI protected new service/vault credentials; no existing
credential was replaced. Backups before migration: economy 316,098 bytes; before terms
hardening: economy 405,832 bytes and provider 31,569 bytes, all verified custom-format
archives under the existing protected Linux backup root.

Native payment/observer/invoice capabilities remain separated. Product launch now
uses native observation-only credentials plus attenuated gateway capabilities.
Financial claims cover commercial units; full caps/fees reserve atomically through
the canonical physical account. Terminal gateway reconciliation refreshes liquidity
after held funds resolve. Published terms cannot revert to draft; authorization/input
identity and published provider bindings cannot change beneath a customer.

Build/typecheck, 39 unit tests, six PostgreSQL commerce tests and four authority/gateway
tests pass; existing financial/authentication regressions passed. No live qualifier
should be replayed to reconstruct output. Qualification used synthetic Chrome media,
not a real community pilot. Personal funding in new commerce is API/UI guarded off;
generic budget scaffolding is not personal sending authority. Browser receiving and
unilateral recovery remain unqualified. Current commerce route is Provider A, not a
claim of additional provider independence from a new port.

Current Windows listeners at checkpoint: app18884 PID15020, gateway18887 PID29496,
commercial provider18888 PID25484, LiveKit7880/RTC7881 PID30648. Check live listeners
before use. Native18314/18315/18316 and CKB were not restarted. LiveKit's Windows
build lacks CPU capacity monitoring; use separately qualified Linux infrastructure
for public service. No deployment, purchase, public RPC exposure or mainnet use occurred.

Next engineering: owner-authorized personal service broker and generalized member/
provider routes; browser receiving with fresh disposable identity and matching peer
source; independently isolated public-testnet/Linux media deployment; natural funded-
TLC/authority-outage recovery and true lost-dispatch-ack interruption; 20/50-participant
capital measurements and reduced whole-channel exclusion during known held payments.
Continue without reopening or resetting the accepted closed external account.
