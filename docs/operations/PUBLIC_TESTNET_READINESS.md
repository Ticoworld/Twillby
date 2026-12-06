# Public-testnet deployment preparation — 6 December 2026

No infrastructure was purchased or deployed. The running qualification is isolated
devnet, private loopback, RC2 only. Native scoped auth is now exercised; this is not
public deployment acceptance.

The intended first topology is a dedicated Linux host with a public HTTPS reverse
proxy for the React/Express product and separately protected PostgreSQL, authority
registry, treasury gateway, Fiber/CKB and independently operated provider services.
Keep native administrative RPC and PostgreSQL off public interfaces. A multi-host
topology needs an authenticated private transport and an explicit operator endpoint
allowlist; current adapters deliberately accept loopback HTTP only. Mount only
audience-restricted gateway credentials into the product, only native payment/read
credentials into the gateway, and invoice credentials into providers. Keep root
issuance and database authority mutation with the operator. Do not copy native payer
credentials to a second writable financial ledger. Registry authority has no automatic
lease expiry or ambiguity-based takeover.

Current compatibility blockers are concrete:

- `live-config.ts` rejects `NODE_ENV=production`; the gateway launcher supports only
  explicit devnet. A public testnet configuration needs a reviewed network/security
  mode, secure cookies/origin enforcement, protected file mounts and readiness checks.
  Merely removing the production guard is not deployment work.
- Arbitrary public Pudge peers previously rejected RC2 channel-v2 traffic. Qualify
  independently hosted peers running the same supported protocol before funding a
  route. Reuse the established pinned runtime where compatible; do not assume the
  public network or a newer SDK matches it. RC2 must never handle mainnet funds.
- Browser receiving, incoming expiry/reconnect handling, watchtower recovery and
  signer active-channel recovery remain unqualified. The external-account fallback
  is separate and its already-qualified routes are now closed. New public member
  connections need fresh ownership/readiness/withdrawal qualification.
- Email verification/reset delivery, internet-facing abuse controls, TLS lifecycle,
  independent off-host recovery and operational restoration are not yet qualified.
  Native account fixtures still have a trusted local operator boundary and must not
  be exposed as a public wallet service.

Persistence must use Linux-native protected stores, separate per-network roots and
an operator migration role. Keep the original financial database fenced after any
cutover. Before admission, verify every old writer, pending payment, reservation and
native identity; preserve a readable backup. The current private backup is a
256,643-byte custom-format PostgreSQL archive, verified with matching PostgreSQL
16.15 tools. Restoration to a new isolated database still needs a separate rehearsal;
do not restore it over the live ledger or signer state.

Resource sizing remains a measurement task. Three retained debug FNN processes took
over a minute of CPU-heavy startup/decryption during recovery; do not promise server
capacity from a successful local build. Measure release-build RSS/CPU, disk growth,
RPC latency, reconnect and worker recovery under representative concurrent workloads
before selecting hosting. No paid plan or public publication is authorized.

The actual sponsored channel funding cell currently locks **300 CKB**. Its payment
balances total **100 CKB** (94 treasury / 6 provider after this checkpoint); the
remaining 200 CKB difference is locked in the funding output and is not a measured
subsidy or routing fee. Two fresh sponsored requests transferred 2 CKB with zero
routing fees and required no personal channel. The separate unresolved treasury/LSP
channel has a live 400 CKB funding output and one retained TLC; it contributes no
authority capacity. See `../evidence/receipts/TW-WO-004-capital-observation-r1.json`.
These are measured locked-capital and payment figures, not 20/50-participant throughput
or a universal account-provisioning cost estimate.

## Sessions/Reviews deployment preparation — 7 December 2026

The integrated devnet product now adds an independently stored commercial provider,
encrypted outcome vault and LiveKit. Deploy these as distinct Linux service identities:
public HTTPS app/auth and media signaling; private provider API, gateway and PostgreSQL;
separate native observe/pay/invoice capabilities and protected vault mounts. The product
role must not connect to provider/vault storage or registry administration. No public
endpoint may proxy arbitrary Fiber RPC. Retain native network/mainnet guards rather
than removing them to make a hosted URL work.

Pinned LiveKit 1.13.11 works locally on Windows, but explicitly reports CPU capacity
monitoring unsupported there. This is a local qualification runtime, not hosted
capacity evidence. Qualify the Linux build, ingress TLS, authenticated webhooks,
RTC UDP/TCP/TURN topology, restrictive network policy, abuse/rate limits, resource
limits and off-host recovery before public testnet. The local signaling listener is
127.0.0.1:7880; authenticated RTC TCP7881 binds wildcard and must receive an explicit
host/network policy for deployment. Fiber/PG remain private. No paid infrastructure
or public publication was authorized or performed.

Configure room automatic creation off, explicit RoomService creation, exact-room/
identity 30-second grants, no create/admin/record grants, signed webhook deduplication
and reconciliation against authoritative participants. Do not rely on participant
removal to revoke all token versions. Live qualification rejected a prior token
after Stop/room retirement; repeat this across hosted replicas and restart recovery.

Pinned RC2 adds privacy timelock padding. Actual short review deadlines require an
available outcome authority to cancel missed work; natural funded-TLC expiry and
loss of the provider/vault remain unqualified. A held review currently excludes its
entire selected channel from new allocatable capacity. Qualify known-liability/TLC
balance accounting or separate routes before promising concurrent service capacity.
Do not weaken reservation safety to improve apparent throughput.

The new programme spent 0.008 CKB, routing fees zero. Current clean-route balances
are 93.992/6.008 CKB; funding capital remains 300 CKB. These seven successful payments
and four cancellations are not a 20/50-participant benchmark. Record additional media
infrastructure costs separately from locked channel capital and actual subsidy.
