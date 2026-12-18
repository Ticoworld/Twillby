# Twillby browser signer candidate

This WASM adapter is pinned to Fiber v0.11.0-rc2 commit `b6f722f5a5459f56bc253547a713de69e4443b02` and the matching upstream MIT `fiber-lsp-sdk` 0.1.0.

## Current status

- **Receive works on an isolated devnet (7 December 2026).** A fresh browser identity received 2,000,000 shannons from a zero balance, with Sender Success, receiver Paid and LSP delivery `succeeded` independently audited. Details are under [Receive check](#receive-check--7-december-2026).
- **Sending:** that check found two adapter defects. The corrected path is in the code; a successful send is not recorded here. Signing needs an explicit click for each request.
- **Not yet done:** public Pudge use, remote account onboarding, a supported exit path and broader recovery.

## Implemented candidate paths

- IndexedDB `SignerStore` uses transaction-scoped insert-if-absent and compare-and-swap with strict write durability. An exclusive Web Lock protects a live signer session in this browser profile.
- `RootSigner` create/reopen and channel signer allocation are implemented. A local Chrome persistence check passed once; it did not contact Fiber or CKB.
- `SigningPolicy::Manual` is selected. The UI prepares a locally verified request and requires an explicit click to sign that exact request. There is no approve-everything path.
- The qualification page contains tenant registration, channel opening/funding handoff, independent CKB checks, receive invoice/preimage handling, outgoing payment authorization, status reconciliation and a cooperative-close review candidate.
- Root key backup bytes are returned once. The local harness keeps them in page memory and never writes them to the application store or logs. A root key alone cannot recover active channels if signer state is lost or rolled back.

These paths were implementation candidates at the 5 December check. At that check, the loopback page and generated JS/WASM assets returned HTTP 200 from `127.0.0.1:8766`; no browser identity had registered with the live LSP or signed a live channel or payment request.

## Local use

For the live Pudge qualification, the existing loopback helper is `scripts/fiber-browser-qualification-server.py` at `http://127.0.0.1:8766/`. It exposes narrowly allowlisted CKB reads and registration/transaction handoff routes; Fiber tenant RPC remains direct from the browser to loopback and must stay private. Do not start a second helper while the existing runtime owns this port.

For an isolated signer-store check only, build the pinned WASM target and serve the page on a free port other than 8765:

```sh
cargo build --release --target wasm32-unknown-unknown
wasm-bindgen --target web --out-dir pkg --out-name twillby_fiber_browser target/wasm32-unknown-unknown/release/twillby_fiber_browser.wasm
python -m http.server 8767 --bind 127.0.0.1
```

That static server does not provide live RPC endpoints and cannot qualify payments.

## Limits and security (as of the 5 December check, except where noted)

- Live browser registration, tenant isolation, channel signer allocation against the LSP, manual signing submission, receiving, spending, reload reconciliation and exit remain unqualified.
- Cooperative-close review requires a `consumer_exit_lock_script`. The current helper exposes only the sponsor lock, so the UI disables cooperative exit and the request handler fails closed. Consumer lock ownership proof is not implemented; do not treat this candidate as an exit path.
- Browser storage rollback, crash recovery, concurrent-profile mutation, watchtower coverage and active-channel migration remain unqualified. Do not open the native consumer's active signer state in a browser.
- Incoming payment must keep its preimage local and independently verify claimability before release. At the 5 December check no receive had succeeded; a receive succeeded on 7 December (see Current status).
- Never put the unlock phrase, root key, Biscuit token, channel secret, preimage or recovery material in Git, page logs, or chat.

## Receive check — 7 December 2026

The historical limits above describe earlier checks. A fresh browser identity now
received 2000000 shannons on isolated devnet from zero off-chain balance, after the
unchanged pinned SDK independently authorized preimage release. Sender Success,
receiver Paid and native LSP delivery `succeeded` were independently audited. The
opening fee was 710 shannons and receive forwarding fee 10000. Root-only reopening
into an empty store failed, and exclusive signer handoff between tabs retained the
identity. See `docs/evidence/remote-accounts-check.md` at the repository root.

This is a native/browser candidate qualification, not a funded contribution or
public product journey. Outbound qualification exposed two adapter defects: a
missing explicit LSP trampoline and passing a fee ceiling where SDK authorization
requires an exact first-hop amount. The corrected path bounds an untrusted quote
against locally approved invoice/fee terms before exact SDK verification; signatures
still require explicit manual confirmation. The bad immutable authorization and its
in-flight hash are retained without replacement/replay. Public Pudge, remote account
onboarding, personal service grants, supported exit and broader recovery are pending.
