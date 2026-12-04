# Twillby Pudge testnet key custody

Updated 2026-12-04.

## Account identity

- Role: Fiber Hosted LSP node CKB funding lock, for Pudge testnet only.
- Network: ckb_testnet; genesis hash 0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606.
- Address: ckt1qzda0cr08m85hc8jlnfp3zer7xulejywt49kt2rr0vthywaa50xwsqtfrydy3rhpqcqwu4hp90vhdnh8896feksmlpk3m.
- Address source: FNN node_info returned the default funding lock script; scripts/ckb-address-from-lock.py encoded it and matched the official CKB full-address example.
- Initial balance: zero live cells before faucet provisioning.
- Initial faucet balance: output 0 of transaction 0x81e2a271aef9f4007917e6d7779bf1de7742a3f2dae0b4db85ae0d3080802958, capacity 0xe8d4a51000 shannons (10,000 CKB), committed in block 0x1632524.
- After funding the sponsor and consumer channels, the LSP consumer-channel change output 0x7d4b5be5b1292441c0c4234016924c9960e09f9ce5a300ac093d6ea95f5de945:2 was independently confirmed live at 0xdf84757e14 shannons (9,599.99999508 CKB). This is the known remaining change cell, not a full wallet-indexer enumeration. See docs/evidence/receipts/EC-PRE-02-channel-funding.json.

## Protected local storage

The key file is stored by FNN in its encrypted CKB key format. The node has already reopened it successfully using FIBER_SECRET_KEY_PASSWORD.

- Working encrypted key: .runtime/state/rc2-testnet-prefix-fallback-hosted/ckb/key.
- Working password file: .runtime/secrets/rc2-testnet-node-password.txt.
- Local recovery copy: %LOCALAPPDATA%/Twillby/keys/pudge-hosted-lsp/ckb-key.enc and ckb-key-password.txt.
- Public address and restore notes: %LOCALAPPDATA%/Twillby/keys/pudge-hosted-lsp/address.txt and README.txt.
- The local recovery directory and its files have protected NTFS ACLs granting Full Control only to the current Windows user and SYSTEM. The working secret files use the same ACL restriction.
- .runtime/ is Git-ignored. No private key, decryption password, Biscuit credential or token is committed or included in evidence.

This copy is local to this Windows machine. It protects against repository cleanup, not disk loss or account loss; no off-device secret backup has been configured. Do not upload the private key or password to Git, issue trackers or ordinary project documents.

## Recovery boundary

This key controls the LSP node's Pudge CKB funding lock. It is not a consumer RootSigner, Fiber channel key, channel database backup, or unilateral channel-recovery record. Backing up this key alone does not recover an active Fiber channel. Keep the exact node state and version-specific data directory together with the CKB key; independently qualify signer-state backup before opening channels.
