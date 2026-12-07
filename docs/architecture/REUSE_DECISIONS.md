# Reuse and compatibility decisions

**Checkpoint:** 2026-12-06; extended 7 December for owner-authorized commerce
**Product authority:** root `SPEC.md` v2.0
**Scope:** targeted review for the current sponsored-service milestone. This is not an exhaustive inventory of every hackathon submission.

## Adopted in the current milestone

| Capability | Source and version | Decision and benefit | Qualification |
| --- | --- | --- | --- |
| Web authentication | [Better Auth](https://github.com/better-auth/better-auth), npm `better-auth@1.7.29`, MIT; official [Express integration](https://better-auth.com/docs/integrations/express), [PostgreSQL adapter](https://better-auth.com/docs/adapters/postgresql) and [security](https://better-auth.com/docs/reference/security) docs checked 2026-12-06 | Use its Express 5 handler, PostgreSQL sessions/accounts, trusted-origin checks and durable rate-limit store. Map Better Auth users to Twillby's existing UUID identity table; add an explicit compatibility verifier for historical scrypt hashes. Replaces the hand-built sign-up/session issuance path while retaining old tables and bounded session compatibility. | **Implemented and tested on loopback disposable PostgreSQL only.** Build passed; migrations 006 and 008 applied; HTTP signup/session, legacy-account migration and login tests passed. Email verification/reset delivery, public deployment and production identity remain unconfigured. |
| Fiber route selection and payment | Fiber `v0.11.0-rc2`, commit `b6f722f5a5459f56bc253547a713de69e4443b02`; `build_router` / `send_payment_with_router` RPC contracts in `crates/fiber-json-types/src/payment.rs` | Use Fiber's explicit hop requirement with the approved provider pubkey and selected channel outpoint. This prevents the application payment from falling back to another treasury-node channel. Adapter remains in [native-treasury.ts](../../apps/twillby/src/native-treasury.ts). | Read-only route preview showed the designated one-hop route; the pinned `send_payment_with_router` path subsequently settled a real 100,000,000-shannon sponsored payment on isolated devnet. Sender `Success`, provider `Paid`, fee 0, provider delivery and programme reconciliation are in [the pinned receipt](../evidence/receipts/TW-WO-003-sponsored-devnet-pinned-2026-12-06.json). This is one devnet qualification, not public-network or production evidence. |
| PostgreSQL reservation and accounting state | Existing workspace PostgreSQL 16; current `apps/twillby/sql` migrations and [payment-engine.ts](../../apps/twillby/src/payment-engine.ts) | Keep reservations, order transitions, and programme/member expenditure in one Postgres transaction boundary. This is already the product's durable source of truth. Keep all amounts as integer shannons. | Product/provider migrations ran on a separate PostgreSQL 16.15 disposable cluster. Reservation/concurrency/idempotency passed 1/1; payment-engine ambiguous/failure/recovery tests passed 3/3. The live one-shot ledger reconciled 5 CKB allocation to 1 spent, 0 reserved, 4 unspent. This remains development infrastructure, not production custody. |
| Independent provider settlement and delivery | Twillby's reference provider in [provider.ts](../../apps/twillby/src/provider.ts) and [reference-provider.ts](../../apps/twillby/src/reference-provider.ts) | Keep settlement verification at the provider's own Fiber node and fulfillment in the provider's own service/database. Provider evidence is required before the application finalizes an entitlement. | The pinned-route receipt records sender `Success`, provider invoice `Paid`, fee 0, provider-owned settlement verification and delivery. The provider database retained one `paid` order. This is a local team-operated reference provider, not an external partner. |
| Funded contribution task ledger | Existing PostgreSQL `pg@8.23.1` adapter and transaction patterns; Twillby migration [007_tasks_and_member_rewards.sql](../../apps/twillby/sql/007_tasks_and_member_rewards.sql), no new dependency | Reserve a published task's maximum award budget in the same programme/treasury ledger as sponsored orders. Serialize submission review, award caps and task close; keep approved rewards in a distinct unpaid liability state. | Build, 21 unit tests, and the disposable PostgreSQL task-ledger suite passed. The task UI screenshot preview is marked simulated. Reward payout, receiving-account provisioning and actual member-owned settlement remain unimplemented. |
| Durable order reconciliation | [`pg-boss@12.41.0`](https://github.com/timgit/pg-boss), pinned exactly; package metadata declares MIT and Node.js 22.12+, with PostgreSQL 13+ support | Adopt pg-boss's durable PostgreSQL jobs, worker leases, backoff and queue serialization instead of maintaining a custom lease/retry scheduler. Enqueue via the order transaction's existing `pg` client, in a separate `twillby_jobs` schema. The pinned `SendOptions.db` API accepts the caller's `IDatabase`; source in `node_modules/pg-boss/dist/manager.js` executes the send statements through that supplied adapter without wrapping them in a separate queue transaction. `key_strict_fifo` allows concurrent independent orders while serializing a given order. Worker code only reconciles sender/provider status; it has no send/invoice operation. | Disposable PostgreSQL integration and queue-failure rollback tests passed; app startup created the separate `twillby_jobs` schema and reported the reconciliation worker ready. A real order dispatched on the pinned route and was reconciled to delivery, with the HTTP qualification explicitly invoking status reconciliation. Worker crash/restart recovery and automatic retry of an unresolved outcome remain unqualified. Product migrations are 001–008; 008 is the additive legacy Better Auth account-ID correction, not the removed queue draft. |

## Fiber issue and source comparison

### Issue #1695 — LSP external-signer preimage retrieval

The issue describes a payer stuck `Inflight` after the receiver is `Paid`, with a stored preimage unavailable to the external signer. The exact pinned RC2 checkout contains `crates/fiber-lib/src/lsp/tests/signer_isolation/payment_preimage.rs::test_hosted_payment_preimage_available_before_removal_signature`. That V2 test waits for `get_payment` to expose the tenant-observed preimage while a channel removal signature is still required, then authorizes fulfillment from that RPC evidence. The RC2 test does not use a local preimage shortcut.

The current Twillby browser attempt does not match that successful receiver path: the browser invoice is `Expired`, the matching receiver TLC is `LocalRemoved`, the payer is `Inflight`, and no receiver preimage was released. The cause remains unresolved; do not retry the hash. The issue's later maintainer comment says it was fixed in commit `3026c6f`, while the RC2 checkout also carries the regression test. The test's presence was confirmed from the tag; it was not rerun for this checkpoint.

Sources: [Fiber issue #1695](https://github.com/nervosnetwork/fiber/issues/1695), [RC2 release](https://github.com/nervosnetwork/fiber/releases/tag/v0.11.0-rc2).

### Issue #1720 — pending-hash lookup cost

This issue is a store-scan performance problem when Fiber checks whether a hash remains pending in another channel. RC2 contains `other_channel_has_pending_payment_hash` backed by the payment-hash/channel index, plus add/remove, namespace, migration and channel-move regression tests in `crates/fiber-lib/src/store/tests/payment_hash_index.rs`. This fixes the lookup cost in the pinned source. It does not say unrelated channel TLCs must block separate direct payment routes.

Sources: [Fiber issue #1720](https://github.com/nervosnetwork/fiber/issues/1720), [PR #1787](https://github.com/nervosnetwork/fiber/pull/1787).

## Assessed candidates not adopted as drop-ins

| Candidate | Source/version and license observed | Decision for this milestone |
| --- | --- | --- |
| Peersyst Fiber LSP SDK | [`Peersyst/fiber-lsp-sdk`](https://github.com/Peersyst/fiber-lsp-sdk), `main`; its `package.json` reports `0.0.0`. README says the public API is unsettled and the license is “to be decided.” It describes a TypeScript device signer, hold-invoice support, and preimage release only after the device's channels hold the payment. | Do not copy or add the package: there is no published license to authorize reuse, no immutable release pin, and no RC2 interop result. Its signing-policy and invoice-validation design are useful comparison material only. Keep the existing browser identity and signer state intact. |
| Clasp | [`Enoch208/Clasp`](https://github.com/Enoch208/Clasp), observed on `main`; repository identifies MIT license. README describes an allow-listed four-operation gateway (`new_invoice`, `parse_invoice`, `send_payment`, `get_payment`), a real testnet proof, and SQLite-backed wallet sessions. | Do not put the sponsored treasury through it as-is. Its owner-controlled wallet-session model differs from Twillby's server-held organizer treasury, and the observed gateway contract does not provide the exact channel-pinned dispatch now required. No RC2 compatibility or Twillby integration was run. Revisit the policy ideas if the product later delegates treasury capabilities to separate applications or agents. |
| Fiber Paid HTTP | [`a19q3/fiber-paid-http`](https://github.com/a19q3/fiber-paid-http), observed repository `main`; repository identifies MIT license. It has a Rust production verifier, TypeScript SDK, replay-safe challenge/redemption and provider-resource binding. Its documented flow has the client pay an invoice then retry the protected HTTP request. | Strong future reference for metered public provider APIs. It does not operate a Fiber node or authorize a wallet, and its client-paid retry flow is not the current Twillby treasury-paid member request. The existing reference provider already verifies its own invoice independently and binds idempotent delivery to the order. No code was vendored or compatibility claimed. |
| Fiber Test Lab | [`nhkhanq/fiber-test-lab`](https://github.com/nhkhanq/fiber-test-lab), observed `canary`; MIT. Published scenario documentation lists FNN `0.10.1` / package `1.3.0`, and `0.10.0-rc2` / package `1.3.0-rc.2`; it warns that results do not transfer to unlisted FNN/CCC versions without re-verification. | Excellent fit for future deterministic invoice-expiry, hold and reconnect qualification. Do not replace the already-running isolated RC2 devnet with it yet: the documented pinned matrix does not include FNN `0.11.0-rc2`, so compatibility must first be qualified. No dependency or Docker image was downloaded for this review. |

## Unqualified infrastructure decisions

- Keep the existing RC2 devnet as a separate qualification target from Pudge; do not merge, restore or migrate their state.
- The direct route can stay available during reconciliation of an unrelated channel only because the adapter verifies and pins the exact peer/outpoint and that selected channel is ready and clean. A matching payment hash on **any** treasury-node channel still blocks settlement until resolved.
- Better Auth signup/session, legacy-account migration/login, and the app/provider HTTP journeys now pass on the named loopback PostgreSQL test cluster; email verification and recovery delivery remain unconfigured. Product migrations are 001–008, with 008 correcting the preserved legacy account IDs. The one-shot pinned-route settlement passed, but restart recovery for pg-boss jobs and unresolved live payment outcomes remains unqualified. Member account provisioning/payout, third-party provider onboarding, metering and conditional settlement remain open.
- No candidate code was vendored by this checkpoint. Any later adoption must pin an immutable source version, review its license and trust boundary, verify RC2 compatibility where relevant, and retain actual Twillby qualification evidence.

## TW-WO-004 external-account checkpoint decisions

- Reuse the pinned official RC2 invoice signature parser for a fresh signed-description challenge. Source `crates/fiber-lib/src/rpc/invoice.rs::parse_invoice` calls `from_str_allowing_unsigned`; `crates/fiber-types/src/invoice.rs` verifies the signature. Twillby additionally requires a signed invoice, exact challenge/member/network/key/amount/time binding and single-use consumption. Official references: [invoice guide](https://www.fiber.world/docs/concept/payments/invoice-guide), [protocol](https://www.fiber.world/docs/res/invoice-protocol). Mere possession of an arbitrary invoice is never accepted as control proof.
- Retain Hosted LSP/browser work and add a distinct external native-account path. Separate native keys/channel state and actual receipt/spend/exit were verified on devnet. Do not present this as browser signer qualification or broad wallet interoperability. See [ADR-002](ADR-002-external-member-accounts.md).
- Reuse `NativeFiberTreasury` exact-route validation in the constrained external connector, and `ReferenceProvider` independent delivery verification for personal commerce. Reuse pg-boss and PostgreSQL rather than adding another durable scheduler or fake member balance ledger. No new npm dependency was adopted.
- Fresh native CKB keys use installed Python cryptography primitives with the exact RC2 version-0 encrypted-key layout and pinned scrypt parameters. Actual FNN startup/decryption, funding, channel operation and cooperative signature/exit qualify compatibility for these fresh fixtures. Existing keys/passwords were not reset or exported.
- Keep earlier Clasp, Peersyst, Fiber Test Lab and Paid HTTP compatibility/license decisions in force. The connector borrows no unlicensed SDK code and makes no interoperability claim for those projects. Revisit constrained-session and paid-HTTP reuse for generalized accounts and metering.

## Physical-authority checkpoint reuse

Adopt the official Eclipse Biscuit `@biscuit-auth/biscuit-wasm@0.6.0` (Apache-2.0),
locked exactly, alongside existing CLI/native verification. Standard Node WebAssembly
loads the unmodified official module; no signature, Datalog or token cryptography is
reimplemented. Fixed startup warming precedes bounded caller authorization. CLI/WASM/
RC2 compatibility and actual native scope/audience denial were qualified. Existing
root material was reused without export or rotation. References:
https://github.com/eclipse-biscuit/biscuit-wasm,
https://doc.biscuitsec.org/usage/nodejs,
https://www.fiber.world/docs/concept/security/biscuit-auth.

Reuse the pinned native adapters behind the canonical-ledger gateway. PostgreSQL
triggers/distinct roles enforce aggregate physical holds; pg-boss remains the durable
reconciler. No new distributed lease, queue, wallet or payment SDK was introduced.
Disposable SQL/HTTP recovery fixtures remain separate from actual native auth and
live settlement evidence. Earlier ecosystem decisions retain their original scope;
metered/conditional delivery is the next compatibility/reuse review described in
NEXT_COMMERCE_CHECKPOINT.md. Public-testnet preparation records real runtime/network
constraints rather than claiming deployment from a build.

## Sessions and Reviews checkpoint reuse — 6–7 December 2026

Adopted pinned LiveKit server 1.13.11, server SDK 2.20.1, client 2.20.1, React
components 2.9.26 and styles 1.2.0, all Apache-2.0. Native RC2 remains the payment
implementation; no Fiber Pay SDK was introduced. LiveKit is transport/observation,
not financial consent or billing truth. Official SDK webhook body/signature verification,
RoomService reconciliation, exact-room short-lived grants and actual room retirement
were used and qualified. UI components were reused; no media stack was rebuilt.

Adopted react-markdown 10.1.0 and remark-gfm 4.0.1 (MIT) for useful code/document
review output. Raw HTML is disabled, remote images do not automatically load and
downloadable Markdown is ordinary service delivery. Native Node AES-256-GCM protects
review preimages; no custom cryptographic primitive was implemented.

Current Node is 22.14.0. The initially inspected newer LiveKit client dependency
required a newer Node minor; compatible client 2.20.1 meets the installed component
peer requirement and avoids changing the existing runtime solely for that dependency.
The server binary archive was verified against its published SHA-256 before use.
Installed/pinned APIs were inspected directly, including token grants and the fact
that participant removal alone does not universally revoke a join token.

Reuse canonical PostgreSQL reservations, distinct roles and pg-boss for every new
commercial liability. Reuse pinned native create/inspect/settle/cancel operations and
independent Provider A. No claim of a new independent provider from port18888 is made.
Earlier ecosystem compatibility/license decisions remain in force; PM research was
not restarted. See [ADR-004](ADR-004-sessions-reviews.md) for exact trust/expiry boundaries.


## Personal commerce reuse — 7 December 2026

Extend the existing native RPC adapters and shared commerce/pg-boss/provider engine
for owner-authorized personal funding; no second billing, review or media subsystem.
Reuse canonical physical account guards and admission in the distinct owner ledger.
Use Node standard Ed25519, HKDF and HMAC for application grants/receipts rather than
a new CKB signing implementation. Native signing stays in the external node.
Existing LiveKit and Markdown delivery components remain unchanged.

No broad ecosystem search or earlier rejection decision was repeated. Endpoint
approval and route selection are configurable; arbitrary remote URLs remain barred
until authenticated private/public transport is qualified. This is still a trusted
first-party operator-permission UI, not an independently isolated wallet approval
surface. Mature wallet/account authorization integrations remain relevant to remove
that trust boundary. See ADR-005 for the exact limits.

Existing embedded CKB indexer was enabled against the retained chain rather than
introducing another indexer. Existing Pudge private relay was reloaded with its
already-reviewed allowlist; no new infrastructure, paid host or public RPC was used.
