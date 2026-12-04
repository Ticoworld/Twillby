# Open risks

- Browser signer, durable atomic storage, single-writer exclusion and rollback/nonce protection are unimplemented.
- Funding must not be signed until the initial commitment and independently verified unilateral recovery record are established.
- Incoming claimability must be checked using independent chain data before preimage disclosure.
- Tenant isolation, authentication, watchtower and administrative RPC protection are unqualified.
- Recovery, channel closure, liquidity and interoperability remain unqualified. Seed backup alone is not established as sufficient for active channels.
