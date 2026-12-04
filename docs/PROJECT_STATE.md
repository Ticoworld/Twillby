# Twillby project state

Updated 2026-12-04 from the live Pudge runtime and retained transaction records. Twillby is a new independent consumer commerce product, formerly Ecoview. The Ecoview blueprint remains applicable. This work establishes the financial foundation, not the complete product.

## Product direction

Portable Fiber and CKB payment account for discovery, earning, spending, provider participation, recovery, and related capabilities described in TW-WO-001. These product capabilities remain direction, not completed application functionality.

## Version and implementation

- Selected runtime: Fiber v0.11.0-rc2, upstream commit b6f722f5a5459f56bc253547a713de69e4443b02, with local Pudge Type-ID prefix resolver adaptation. RC is restricted to test networks.
- Matching fiber-lsp-sdk 0.1.0 at the same source revision. Native SDK tests passed 82/82; SDK WASM compilation passed.
- Pudge ckb_testnet Hosted LSP process, separate sponsor FNN, local CKB node/allowlisted RPC relay, and native consumer signer agent are running in isolated Twillby state directories.
- Browser candidate at packages/fiber-browser implements IndexedDB signer storage, exclusive Web Locks, RootSigner create/reopen, and manual signing request review. The local Chrome proof did not connect to Fiber or CKB.

## Independently qualified

- Authenticated loopback Hosted LSP serves a registered consumer tenant.
- Consumer channel 0xbc2b53824367efb404b4972c9bcfc79967fb1837f9d880a5392b0c2cd2583cbf is ChannelReady, enabled, has no pending TLCs, and is backed by committed funding transaction 0x7d4b5be5b1292441c0c4234016924c9960e09f9ce5a300ac093d6ea95f5de945 with a live 400 CKB output.
- The separate sponsor-to-LSP channel 0x1dd8f2fdc1062862f8117354373f3e6ad727ecd0b1d442e30c6d5c5356ef8225 is ChannelReady; its recorded local and remote balances are 100 CKB each.
- Consumer channel balances are 100 CKB local and 100 CKB remote, with the 100 CKB per-side reserve inferred from total locked capacity less reported balances; pending TLCs are empty. This supports 100 CKB directional capacity each way, not completed purchasing.
- Contributor reconciliation for the two 400 CKB channels is retained in docs/evidence/receipts/EC-PRE-02-channel-funding.json.

## Partial and incomplete

- EC-PRE-01 is PARTIAL: runtime startup, matching SDK, native tenant signer, and the browser local persistence proof are established. Live browser signing and relevant payment interoperability remain unqualified. Public Pudge Fiber peers rejected RC2 channel traffic with CHANNEL_V2 is required.
- EC-PRE-02 is PARTIAL: fresh native tenant and real channel funding are established. No Fiber payment has been received, no Provider A/B payment has settled, and no channel exit has occurred. Sponsored zero-CKB onboarding is partial because the initial consumer CKB balance was not measured and no purchase was executed.
- There are no independent Provider A or Provider B nodes yet. Negative payment checks, invoice settlement, browser reload during a payment, tenant isolation, watchtower operation, cooperative close, and unilateral recovery are not qualified.
- Four earlier tenant opens ended FUNDING_ABORTED before a funding transaction was submitted. Their failure details and the corrected nested-response parser are retained in runtime notes/scripts; only the current channel is funded.
- The CKB node remains in initial sync. The public RPC relay remains local test infrastructure. RC2 storage migration still has four isolated test-helper failures; production full-registry migration is unqualified.

## Current acceptance and security posture

Overall TW-WO-001 remains PARTIAL. The funded channels and signer stores must be preserved. Browser RootSigner proof was ephemeral and is not the consumer signer for the funded native channel. The LSP CKB key has a local encrypted backup but no off-device backup. The sponsor Fiber network-key DrvFs permission warning and signer-state rollback/nonce risks remain open.
