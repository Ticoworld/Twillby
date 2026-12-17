# Infrastructure check infrastructure evidence

Result: **PARTIAL; acceptance criteria not met.** Updated 2026-12-04.

## Version and source

- RC2: `b6f722f5a5459f56bc253547a713de69e4443b02`; RC1: `7a61b748d8cc5e55959e41f38a72f1f84916beff`; stable v0.10.1: `d9b6bbd74faf5b168244e3ddea5b6762a04e0a71`.
- Exact source checkout: `/home/timot/twillby-work/fiber-git-http1`, at RC2.
- RC1-to-RC2 diff: 184 files, 14,658 insertions and 13,860 deletions. Most changes relocate inline tests into separate test modules. `Cargo.lock` external package versions and checksums are identical; workspace Fiber package versions move from rc1 to rc2.
- RC2 migration adds a `drop_v1_channels` operator path that may permanently delete orphan local V1 watchtower records without archiving them. Its dry-run inspects additional channel/funding evidence; applying an explicit abandonment is destructive. No such command has been run. All Twillby runtime paths are fresh and version-isolated.
- Upstream sources: [RC2 release](https://github.com/nervosnetwork/fiber/releases/tag/v0.11.0-rc2), [RC1 release](https://github.com/nervosnetwork/fiber/releases/tag/v0.11.0-rc1), [RC2 LSP documentation](https://github.com/nervosnetwork/fiber/blob/v0.11.0-rc2/docs/lsp.md), [RC2 SDK README](https://github.com/nervosnetwork/fiber/blob/v0.11.0-rc2/crates/fiber-lsp-sdk/README.md).

## Runtime and build attempts

- Downloaded the official RC2 Linux portable bundle into ignored `.runtime/toolchain/fiber-v0.11.0-rc2/fnn.tar.gz`; SHA-256: `5113a9174b7c92fcfb2bd4aaf36beb408954aa3e9266ab63592f5eb6bf98c7b3`. `fnn --version` reports `Fiber v0.11.0-rc2 (b6f722f 2026-12-02)`.
- Reproduction, from the RC2 checkout: `cargo build --locked -p fiber-bin --bin fnn` — passed in 15m 03s.
- Reproduction: `cargo test --locked --offline -p fiber-lsp-sdk --lib` — **82 passed, 0 failed**, 3.64s.
- Reproduction: `cargo build --locked --offline -p fiber-lsp-sdk --target wasm32-unknown-unknown` — passed; first build 2m 04s, cached verification 0.90s.
- RC2 `fiber-store` RocksDB migration suite: `cargo test --locked --offline -p fiber-store --features rocksdb --lib` — 37 passed, 4 failed. All four fail only at a second-run full-database snapshot assertion. The V2 migration test helper registers only migration `20261113000001`, while the compiled binary-wide latest version is `20261121000001` from the later payment-hash-index migration. `auto_migrate` therefore stamps the later version on the second call when no test-registered migration remains. This is a stale unit-test harness/version-stamping mismatch, not evidence of dropped channel records; production still needs a clean full-chain migration test before RC2 storage migration is qualified.
- A Twillby WASM browser adapter is a candidate under `packages/fiber-browser`, pinned to RC2 commit `b6f722f5a5459f56bc253547a713de69e4443b02`. It implements IndexedDB-backed `SignerStore` operations, strict-durability write transactions, Web Lock exclusion, root signer create/reopen, tenant proof/token persistence, channel signer allocation, payment authorization and explicit manual-signing confirmation. `cargo build --offline --release --target wasm32-unknown-unknown` and `wasm-bindgen` 0.2.130 pass. In Chrome, the local harness passed fresh `RootSigner` creation, durable channel-key allocation, close/reopen, and equality of public identity and channel material in under 6 seconds. The harness does not contact an LSP or CKB and holds the root backup only in page memory. This does not qualify live LSP signing, payment authorization, rollback resistance, or recovery.
- Browser debugging found and fixed a compare-and-swap liveness bug: Rust `Option::None` arrived in the JS bridge as `undefined`, while an absent IndexedDB value was normalized to `null`, causing the first signer-state CAS to retry forever. The adapter now treats both as the absent value; the updated source was rebuilt into WASM before the passing browser run.
- CKB resolver diagnosis: an external `get_cells` query using the RC2 resolver's exact 32-byte Type-ID args timed out at 10s and 15s. A prefix query using the first two bytes (`0x3cb7`) returned the live FundingLock type cell; full returned args were locally confirmed as `0x3cb7c0304fe53f75bb5727e2484d0beae4bd99d979813c6fc97c3cca569f10f6`. Cell outpoint: `0x12c569a258dd9c5bd99f632bb8314b1263b90921ba31496467580d6b79dd14a7:1`; block `0x125bae1`. This identified the failing layer as exact-argument indexer query latency, not a missing contract deployment.
- Adaptation: `patches/fiber-rc2-type-id-prefix-fallback.patch` changes RC2 TypeIDResolver to query a two-byte prefix with a 100-cell cap and accept only a result whose complete JSON type script equals the requested Type-ID script. Patched source build passed in 46.40s. SHA-256 of the resulting binary: `25018aeb4a83fd1757b818a2923955160ba8916fcca43e2e45d2a8cb46d6e5c6`. It reports `0.11.0-rc2 (b6f722f-dirty 2026-12-02)`.
- Docker Desktop's service remains unavailable to the current account. No Docker container was run.

## CKB/Pudge setup

- The packaged RC2 testnet config selects the `ckb_testnet` chain and uses testnet FundingLock and CommitmentLock script hashes, including the V2 commitment-lock Type-ID. An external `get_blockchain_info` call returned `chain=ckb_testnet` and `is_initial_block_download=false`.
- A CKB 0.209.0 executable reports `ckb 0.209.0 (d166e28 2026-07-29)`; SHA-256 `B5062B9EE25DB0427C991D868F3ED6CA67D3E0DA2CE237BD6B0D453021EBF036`. Its official README and MIT `COPYING` were checked. It is used only with the fresh Twillby state directory `.runtime/state/ckb-pudge-0209`; the prior recovery project's data was not reused. The exact upstream asset digest remains unverified.
- Local CKB RPC is `127.0.0.1:18114`; P2P listens on `0.0.0.0:18115`. The CKB `Indexer` module is enabled with a Type-ID-only output filter. Latest captured sync state: 8 peers, `tip_number=0x0`, `best_known_block_number=0x31ce0`, `ibd=true`; the local header target is still ahead and the node is catching up from genesis. Logs estimated about 26–28 hours to the assume-valid target; this is header sync, not completed chain/indexer readiness. Process working set was about 160 MB and CPU time 170s; 58.6 GB remained free on C:.
- A WSL outbound-network restriction prevented the FNN process from reaching public Pudge directly. `scripts/pudge-rpc-relay.mjs` forwards only an allowlist of CKB RPC methods from the WSL virtual adapter to the official HTTPS `https://testnet.ckbapp.dev/` endpoint through the Windows network stack. It does not expose Fiber RPC. FNN's configured CKB URL is the host-only relay `http://172.23.32.1:18116/`; the relay is local test infrastructure, not a production service.
- At initial startup, the LSP status was zero tenants/channels. That historical snapshot was superseded: current tenant-scoped channel RPCs show one registered consumer and one funded tenant channel. Public node_info reports two public peers; both have produced CHANNEL_V2 is required incompatibility errors. No public V2 payment route is qualified.
- Prefix queries through the relay independently found FundingLock deployment `0x12c569a258dd9c5bd99f632bb8314b1263b90921ba31496467580d6b79dd14a7:1` and CommitmentLock deployment `0x764260c9cdd1f154b3942143a0aae01e4221287f94fca8c6f8945967c115331d:0`; complete Type-ID args matched the configured scripts. Patched Hosted LSP startup passed contract resolution. Exact indexer queries remain too slow and the 100-cell prefix search can false-negative when a matching cell is not within the result cap; full-script equality prevents accepting a collision.
- The LSP's CKB funding lock encodes to `ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqtfrydy3rhpqcqwu4hp90vhdnh8896feksmlpk3m`. It was initially unfunded. After the first faucet claim, a public CKB RPC query returned the committed live output `0x81e2a271aef9f4007917e6d7779bf1de7742a3f2dae0b4db85ae0d3080802958:0`, capacity `0xe8d4a51000`, block `0x1632524`. Key custody and the local-only recovery limitation are recorded in [`TESTNET_KEY_CUSTODY.md`](../SECURITY.md).

## Current runtime qualification snapshot (2026-12-04)

- Hosted LSP: authenticated loopback service is live with the registered tenant. Consumer channel 0xbc2b53824367efb404b4972c9bcfc79967fb1837f9d880a5392b0c2cd2583cbf is ChannelReady, enabled, and has no pending TLCs. Sponsor channel 0x1dd8f2fdc1062862f8117354373f3e6ad727ecd0b1d442e30c6d5c5356ef8225 is also ChannelReady.
- Native signer: current channel signing status is NoSignatureRequired; older failed opens are closed FUNDING_ABORTED with no funding outpoint. The funding transaction is independently reported committed and its output live; see docs/evidence/receipts/payment-lifecycle-channel-funding.json.
- Browser: local Chrome RootSigner create/reopen and durable channel signer allocation passed once. It did not contact the LSP/CKB, approve a live signature request, or transact.
- Public peer compatibility: two public peers have produced CHANNEL_V2 is required errors. No payment interoperability matrix is qualified.
- Sponsor node now has an open RPC and one ready channel to the Hosted LSP; the earlier startup warning is historical and resolved. The local CKB process remains syncing; public Pudge RPC is used through the allowlisted local relay.

## Still unqualified

No Fiber invoice has been paid, no payment has been received or spent, and no exit transaction exists. Live browser registration/signing/payment, Provider A/B, tenant isolation, watchtower behavior, negative checks, cooperative close, unilateral recovery, and stable-version interoperability remain unqualified. Infrastructure check is PARTIAL and does not pass its acceptance criteria.

## Continuation update (2026-12-05)

- `packages/fiber-browser` now includes the live qualification interface, IndexedDB account store, direct tenant-authenticated Fiber RPC bridge, independent CKB RPC verification bridge, manual signing review, receive invoice creation, outgoing payment authorization and reconciliation controls. The adapter WASM and JS bridge were built/checked before this update; no live account action has been performed.
- The browser helper is listening on `127.0.0.1:8766`; CORS preflight and the read-only config route previously returned successfully. A fresh browser RootSigner identity, tenant registration, funded browser channel, live manual signature, receipt, spend and reload reconciliation remain unqualified. Account creation is awaiting the user to enter their unlock phrase directly in the page.
- Hosted LSP remains operational as a service. However, the original consumer channel is `Closed` with `UNCOOPERATIVE_REMOTE|WAITING_ONCHAIN_SETTLEMENT`; it is not an available payment channel. Provider B is a separate hosted tenant with one ready channel but has not received a payment.
- The Pudge public peer incompatibility and bounded two-byte Type-ID search limitation remain. Four store migration test failures remain diagnosed but not resolved or qualified. Windows ACL access for runtime state was restricted to the local account, SYSTEM and Administrators; DrvFs still reports permissive Unix modes, so the FNN network-key mode warning remains open pending a safe metadata-mode correction.

Current overall result: **PARTIAL**. The browser path has not met the live-signing criterion.

## Runtime recheck and code continuation (2026-12-05)

- Loopback checks returned HTTP 200 for the qualification page, public configuration, generated WASM bindings, WASM binary and `live-qualification.js` on `127.0.0.1:8766`. This proves the helper serves the build; it does not prove browser signer execution. No account has registered or signed live requests.
- The browser adapter now contains a cooperative-close request and SDK `CloseAuthorization` binding. Its close review checks the independent live funding cell, exact input, output arithmetic, empty output data, expected destination and a bounded fee before asking for manual approval. This remains candidate code only. The UI and request handler now fail closed because the helper supplies only the sponsor CKB lock and no consumer-owned exit script or ownership proof.
- A read-only tenant check passed: the consumer token listed only its channel, could not access Provider B's `get_channel_signing_status`, and an invalid token was denied. Reproduce with `scripts/verify-tenant-isolation.py`; sanitized results are in `receipts/infrastructure-tenant-isolation.json`. This does not qualify every tenant-scoped RPC or data-plane method.
- Independent direct Pudge RPC returns the force-close block header by number. Reproduce the current direct-versus-relay check with `scripts/verify-pudge-watchtower-rpc.ps1`; `receipts/infrastructure-watchtower-relay.json` records the sampled result. The active relay returns HTTP 403 for `get_header_by_number`; the allowlist omitted this RC2 watchtower method. The relay source allowlist now includes the method, but an automated restart of the isolated relay process was rejected by execution policy, so the running process and watchtower behavior were not requalified. Recent LSP logs still show CKB header decoding errors.
- Relay calls for `get_block_median_time` are now passing through to the official Pudge endpoint. The CKB node remains in initial sync; Fiber administrative RPC/WebSocket remain loopback-only. This does not qualify watchtower settlement.

### Acceptance breakdown

- Compatible operational runtime: **PARTIAL**. Hosted LSP and tenant channels run on Pudge, but watchtower RPC is blocked by the active relay and public RC2 peer interoperability is not established.
- Native client signer: **PARTIAL**. SDK-backed tenant registration and funded channel opening have worked; no successful payment path is proven.
- Live browser client signing: **PARTIAL**. RootSigner/IndexedDB create-reopen passed locally, the live assets are served, but registration, live signing, payment, reload reconciliation and exit have not run.
- Basic channel-list/signing-status tenant isolation: **PASS for the tested methods only**. Broader tenant/data-plane isolation remains unqualified.
- Measured relevant payment interoperability: **FAIL / NOT RUN**.

Infrastructure check remains **PARTIAL; acceptance criteria not met**.

### Browser account creation triage (2026-12-05)

- In the open qualification page, clicking “Create fresh browser account” reached the JavaScript click handler and produced its local validation message: `choose a local unlock phrase of at least 12 characters`. Browser console error/warning logs were empty.
- `createAccount()` checks the phrase length before calling the generated WASM `init()`, `BrowserSigner.createFresh()`, or any IndexedDB method. Therefore this attempt did not initialize WASM, touch IndexedDB, create a RootSigner, or persist an account. Those layers are not implicated by this observation and remain untested in this attempt.
- The page previously left the create button enabled and showed the validation only in the general runtime panel. The local UI fix adds visible phrase guidance, disables creation until the minimum is met, and reports creation errors in the account panel. The script query version was bumped to avoid a stale JS module after reload.
- At the initial inspection, the open tab was not refreshed to preserve the phrase already entered there. The user later created/opened the account, as recorded below. The current source UI fixes still require a reload before they are active; the user must unlock the saved account directly in the page. No phrase was read, logged, or saved by this investigation.

### Browser signer follow-up (2026-12-05)

- The user subsequently created/opened a fresh browser signer. The live page displayed a tenant ID and browser identity, reported registration as required, and reported signer state in IndexedDB with an AES-GCM-encrypted local unlock vault. This is browser UI evidence of local account creation; registration and reload/reopen of this identity remain unqualified.
- The inspected tab still loaded `live-qualification.js?v=1`; its register button was disabled despite registration being required. Console error/warning logs were empty. Source review found `setAccountButtons(false)` disabled the register button after `showAccount()` tried to enable it. The fix excludes registration from the general tenant-ready gate; registration remains disabled only after a tenant token is present.
- Bumped the page script URL to `v=3` so a reload fetches both browser UI fixes. After reload, the user must unlock the saved browser account directly in the page; no phrase was read or handled during this inspection.

### Browser registration attempt (2026-12-05)

- After the user unlocked the saved browser signer, the fixed registration button became available. Clicking it reached the page handler but stopped with `Cannot convert 1796455358028 to a BigInt`. The failure occurred while `registrationProof` was marshaling `Date.now()` into a Rust `u64`; because this is before `/api/register`, no registration request was sent to Hosted LSP.
- Rust/WASM exposes the timestamp arguments for registration proof, signing-status reconciliation, signature confirmation and preimage-release authorization as `u64`. Added one explicit `BigInt(Date.now())` helper and used it at all four call sites. The latest JS asset URL is now `v=4`.
- Browser signer remains locally saved and unregistered. The currently open tab has the prior module loaded; it must reload and the saved signer must be unlocked before retrying registration. No phrase was read, logged, or retained by this work.

