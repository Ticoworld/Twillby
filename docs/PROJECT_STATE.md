# Twillby project state

Updated 2026-12-05 from live Pudge RPC, channel snapshots, runtime logs and sanitized receipts. Twillby is a new independent consumer commerce product, formerly Ecoview. The Ecoview blueprint remains applicable. This work establishes the financial foundation, not the complete product.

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

SPEC.md v2.0 governs: communities run funded programmes, sponsor access to independently delivered services, and enable portable member-owned earnings. Sponsored passes authorize treasury spending; they are not member balances. These product capabilities remain direction, not completed application functionality.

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

## TW-WO-003 checkpoint

PARTIAL: the specification is now `SPEC.md`. The first application foundation is in `apps/twillby`: an unapplied PostgreSQL schema, reservation transaction, and fail-closed treasury interface. It is not yet an authenticated product or a payment implementation. See `docs/evidence/TW-WO-003.md` for current channel and relay observations and the remaining qualification limits.
