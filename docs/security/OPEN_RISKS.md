# Open risks

Updated 2026-12-04 after the live tenant/channel snapshot.

- The funded native tenant channel has not been exercised with an invoice payment or channel exit. Cooperative close, unilateral recovery, force-close monitoring, and remaining recovery windows are unqualified.
- The browser adapter's local create/reopen proof passed once, but it has not registered with the live LSP or approved/submitted live signing requests. Its root backup was ephemeral; root-key backup alone cannot recover active channels if IndexedDB state is lost or rolled back.
- Browser IndexedDB rollback resistance, concurrent-tab behavior under crash, account-lock recovery, and browser reload during a pending payment remain unqualified. Web Locks and strict writes are code paths, not adversarial guarantees.
- Incoming payment safety requires a locally held preimage, hold invoice, independent chain claimability verification, and durable approval before release. No such payment has been run.
- Tenant isolation and data-plane Biscuit scope have not been exercised across distinct tenants. Administrative RPC must remain private; current Fiber RPC/WebSocket endpoints bind to loopback.
- The Hosted LSP has one registered tenant and one funded tenant channel. Its separate sponsor channel is ready. Observed public peers reject CHANNEL_V2; isolated Pudge payment routes may work, but public-network compatibility is not qualified.
- The RC2 Type-ID resolver adaptation uses a two-byte prefix and caps candidates at 100, then compares the full type script. It prevents collision acceptance but can false-negative if the deployment is outside the result window.
- Local CKB sync remains incomplete; the runtime uses a local allowlisted relay to external Pudge RPC. CKB P2P listens on 0.0.0.0:18115; confirm intended host firewall scope before using this machine on untrusted networks.
- Four isolated RC2 store migration tests still fail due the test helper stamping the later global schema version. Production full-registry migration is not qualified.
- The sponsor FNN CKB key is encrypted; its separate Fiber network-key file generated a Unix-readable permission warning on the NTFS DrvFs mount. The containing state directory has restrictive Windows ACLs, but correct the file-level permission model before expanding the node fleet.
- The Hosted LSP CKB key has a local encrypted recovery copy with owner/SYSTEM-only ACLs, but no off-device backup. It is not a consumer signer or active-channel recovery record.
- The testnet consumer native signer/token state is local and must remain paired with its versioned store. Browser rollback, stale backups, or concurrent native/browser mutation could risk MuSig2 nonce reuse; do not attach the existing channel to a second signer.
- RC2 is a release candidate and remains testnet-only. v0.10.1 interoperability, public routing, watchtower operation, and active-channel migration remain unqualified.
