# ADR-001 Payment runtime

Status: candidate, 2026-12-04. Qualify Fiber v0.11.0-rc2 and its matching SDK first on devnet/testnet. Retain rc1 for comparison and v0.10.1 as a possible compatibility fallback. Use isolated version-specific data directories; never downgrade a migrated database. Browser retains signer secrets; no server-held substitute is approved. This decision is provisional until real browser signing and payment interoperability are demonstrated.

Source: https://github.com/nervosnetwork/fiber/releases/tag/v0.11.0-rc2
