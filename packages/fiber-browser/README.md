# Twillby browser signer candidate

This crate is pinned to Fiber v0.11.0-rc2 commit `b6f722f5a5459f56bc253547a713de69e4443b02`. Its SDK dependency is the upstream MIT `fiber-lsp-sdk` 0.1.0 from the same commit.

The adapter implements a durable IndexedDB `SignerStore` with transaction-scoped insert-if-absent and compare-and-swap, strict write durability, and an exclusive Web Lock held for the lifetime of a signer session. It defaults to `SigningPolicy::Manual`; signature requests produce a locally verified review object, and only `confirmSigningRequest` signs the exact pending request. It has no approve-everything setting.

Root key backup bytes are returned once by `takeRootKeyBackupHex`; the caller must keep them outside the application database. A root backup alone cannot recover active channels if IndexedDB signer records are lost or rolled back. The harness keeps the backup only in page memory and never prints it.

## Local browser qualification

Build the wasm target and generate JS bindings with `wasm-bindgen` 0.2.130:

```sh
cargo build --release --target wasm32-unknown-unknown
wasm-bindgen --target web --out-dir pkg --out-name twillby_fiber_browser target/wasm32-unknown-unknown/release/twillby_fiber_browser.wasm
python -m http.server 8765 --bind 127.0.0.1
```

Open `http://127.0.0.1:8765/` and run the local signer check. The Chrome run passed fresh IndexedDB account creation, RootSigner generation, channel signer allocation, close/reopen, and matching public identity and channel material. During qualification, a Rust `Option::None` to JavaScript `undefined` versus IndexedDB `null` mismatch was fixed in compare-and-swap and the WASM bindings were rebuilt. The run completed in under 6 seconds. It does not contact an LSP or CKB node and does not qualify payments.

## Current limits

This remains a candidate adapter, not a production-qualified payment path. Funding construction and independent CKB transaction verification, live Hosted LSP transport/signing, tenant permission enforcement, invoice encoding/decoding, incoming claimability verification, exit/recovery, signing approval, and multi-browser rollback detection still need implementation and runtime qualification.
