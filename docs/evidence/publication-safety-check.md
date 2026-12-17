# Publication safety check — Private repository publication gate

**7 December 2026, Africa/Lagos.** Feature development paused at the accepted
personal-commerce checkpoint. No runtime, financial operation, credential, signer,
database or historical commit was changed for publication.

## Repository integrity

The implementation worktree was clean on `main`, with no remote configured, at
`dd56b0f726fe355d22918955fc854b01d66258b0`. No subsequent implementation was pending.
All established checkpoints were verified as ancestors of that HEAD:

- `74ebb644d8e6162876c5422bbb52b80837c3ba8e`
- `63cd82d8238d6d119d10242e8daed2c45b167d8b`
- `db1528e6c30872cc1c6e1c2b575d8646968c1d74`
- `dd56b0f726fe355d22918955fc854b01d66258b0`

`git fsck --full --no-dangling` passed. Publication appends only this security/handoff
record and its sanitized scan receipt; it does not rewrite the implementation history.
Target: **private** `https://github.com/Ticoworld/Twillby`, remote `main`. The exact
final local/remote SHA and verified visibility are reported after the push.

## Secret scanning

Gitleaks **8.30.1** was downloaded from the official release and its Windows archive
was verified against the published SHA-256 manifest:
`d29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e`.
The scanner and private reports remain under ignored runtime directories.

Default rules were extended with literal native private-key/preimage/seed and
mnemonic/recovery-phrase detection. No baseline, finding suppression or inline
`gitleaks:allow` exemption was used. Logs and reports used 100% redaction. Scan depth
was five decoding layers and three archive layers, with a 50 MB per-file threshold;
the largest historical blob is 536,208 bytes, so none exceeded that threshold.

Three complementary scans covered the implementation:

| Scope | Coverage | Raw findings | Reviewed result |
| --- | --- | --- | --- |
| Full Git history, all refs and reflogs | 22 reachable / 23 including reflog commits | 28 | No actual credential detected |
| Complete tracked HEAD export | 350 tracked paths | 21 | No actual credential detected |
| Complete historical blob snapshots | 535 unique blobs, 16,060,520 bytes | 27 | No actual credential detected |

All raw findings used the generic-api-key rule. Each was reviewed without printing
its value. They were public compressed secp256k1 node keys, a public Ed25519
verification key, non-authorizing UUID idempotency identifiers, or publicly verifiable
signed receipt payloads. Curve/SPKI parsing validated public key formats; receipt
signatures were verified and decoded fields checked against the receipt schema.
Idempotency identifiers are not payment or membership capabilities. The scanner's
raw exit status was 1 because these findings exist; this is a reviewed clearance,
not a claim that the unmodified scanner emitted zero findings.

The location/category audit is in
[`publication-safety-secret-scan.json`](receipts/publication-safety-secret-scan.json). It contains no
matched values, passwords, private keys, capability tokens or protected configuration.
The publication-record commit is scanned again before pushing.

No `.runtime`, signer store, native state, database/dump, credential/environment file,
`node_modules`, Rust target, generated browser WASM package, application build or dist
appeared in the full historical tracked-path inventory. Existing ignore rules were
verified against actual protected credential paths and generated directories. Native
Linux signer/database stores are outside the repository. Screenshots and public
transaction/payment evidence are intentional tracked product evidence. There is no
large tracked runtime binary or generated dependency tree.

**Limits:** secret detection is heuristic, not a proof of absence. Opaque binary
content, steganography, arbitrary encodings and text embedded in screenshots were
not exhaustively OCR-scanned. No external credential-validity probes were made and
no account credential was rotated. Public node keys, hashes, addresses and signatures
are intentionally retained as financial evidence. All qualification remains subject
to its documented network/custody limits.

## PM source navigation

- Product contract/completion matrix: `docs/ARCHITECTURE.md`.
- Current state/continuity: `docs/evidence/EVIDENCE.md`.
- Application: `apps/twillby/src/main.tsx` and `server.ts`; React/Vite frontend,
  Express backend and Better Auth.
- Payments: `commerce-engine.ts`, `commerce-worker.ts`, `physical-treasury.ts`,
  `authorized-treasury.ts`, `treasury-gateway-server.ts`, `native-treasury.ts`,
  `reward-payout-engine.ts`, `owner-wallet-authority.ts`, `owner-wallet-server.ts`.
- Providers/media: `commercial-provider-server.ts`, `commercial-provider-service.ts`,
  `provider.ts`, `preimage-vault.ts`, `live-session-media.ts`.
- Migrations/tests: `apps/twillby/sql/`, `apps/twillby/test/`, `src/*.test.ts`.
- Browser signer and Rust/WASM account investigation: `packages/fiber-browser/`.
- Architecture/reuse: `docs/ARCHITECTURE.md`, especially ADR-004, ADR-005 and
  `REUSE_DECISIONS.md`.
- Qualification: `docs/evidence/Payout safety check*.md`, `docs/evidence/receipts/` and
  `docs/evidence/screenshots/`.
- Local protected launch/inspection: `scripts/Invoke-TwillbyTest.ps1`; private
  configuration intentionally is not in Git and cannot be reconstructed from a clone.

Runtime remains local Windows/WSL: PostgreSQL product ledger with pg-boss, a separate
canonical authority registry, scoped treasury gateway, independent provider/vault
database, distinct admitted owner ledger, LiveKit and native Fiber RC2 devnet nodes.
Pudge state is separately retained and its recovery/public deployment remain
unqualified. PostgreSQL, native administrative RPC, issuer material, wallet master
permission and vault secrets are not published or exposed through this repository.

Stop after verified private push and handoff. No deployment, UI overhaul, speculative
refactoring or feature implementation belongs to this synchronization work order.


