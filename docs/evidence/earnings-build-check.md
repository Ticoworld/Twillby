# Earnings build check: implementation progress

7 December 2026 (Africa/Lagos). Baseline: `65baab5a42b8220858d403a10a09248f4bd1b588`.

## Sponsorship lifecycle milestone

Implemented continuing sponsorship checks at consent, new unit commitment and the
transaction that claims dispatch. Sponsorship row locks serialize those operations
with organizer revocation. Authorization also rechecks wall-clock expiry after
waiting for the sponsorship lock. An already-claimed dispatch can complete after
revocation; the dispatch transaction is the commitment boundary.

Organizer-only listing and idempotent revocation endpoints are exposed in the
Sessions/Reviews workspace. Revocation queues durable recovery. Worker ticks stop
expired/revoked agreements, release unused authorization and retain all nonterminal
unit liabilities. An invoice bound but never claimed cannot dispatch after revocation.
Ambiguous/held units continue through the existing reconciliation/outcome engine.
Existing aggregate constraints, fees and exact physical dispatch protections remain.

Validation: build/typecheck, 41 unit tests, and 10 PostgreSQL commerce integration
tests pass. Four new cases cover expiry, revocation, ambiguous hold reconciliation,
and row-lock fencing of concurrent dispatch/commitment. PostgreSQL tests use fresh
disposable identities and simulated Fiber/provider/media outcomes. They do not
qualify actual native settlement. UI controls are compiled; browser interaction has
not yet been qualified. Existing bundle-size warning remains.

Only named disposable integration databases were exercised; no retained financial
ledger, native process, signer, channel or historical payment was changed or replayed.
No new financial PASS, payment hash or live balance claim is made.

## Remaining assignment

005A is incomplete. Dynamic organizer treasury enrollment/routing (A1), verified
provider enrollment and generalized resource commerce (A2), independent owner
approval (A3), integrated fresh-identity devnet acceptance, and live sponsorship
revocation qualification remain outstanding. Current live application has not been
restarted with this change. This is an implementation milestone, not PM acceptance
or the integrated checkpoint. Preserve every item of the earnings and public testnet check in the handoff.

## Enrollment, approval and resource implementation candidate

New additive migrations 024–027 introduce immutable treasury/community enrollment,
verified provider enrollment, digital-resource offers and enrollment identity guards.
Provider migrations 002–003 add immutable resource content. Only disposable integration
databases have received these migrations so far; retained financial ledgers remain at
the accepted checkpoint pending protected backups and controlled deployment.

Programme creation and treasury enrollment are exposed in the organizer interface.
Commerce worker treasury selection is programme-specific; gateway routing uses the
exact claimed destination. Task publication uses the programme's treasury observation.
Legacy resource checkouts and reward payout route generalization are not yet complete.
Provider enrollment and resource publishing are exposed alongside existing Sessions
and Reviews. The shared engine handles resources with one unit and independent Paid
verification before delivery. Historical fixed resource paths remain untouched.

Owner master entry is removed from the product UI. A separate owner-origin approval
page reviews exact terms and accepts root requests exclusively from its own origin;
Twillby receives agreement-specific capabilities. Browser approval test passes with a
mocked backend, including exact cap display and browser same-origin isolation. This
is not live wallet qualification. Owner authority PostgreSQL regression: 3 pass.
Unit regression: 43 pass. Commerce suite includes enrollment/substitution and resource
fulfillment checks with simulated network outcomes. Build/typecheck pass; existing
bundle-size warning remains. Early test harness failures (fixture ID/adapter mixup,
a race with two valid rejection messages, and generated-script escaping) were fixed;
no test was disabled. All financial evidence remains historical until a fresh live run.

The initial read-only WSL inspection stalled; a subsequent direct printf and process
inventory succeeded without restart. Retained native PIDs remain present. No native
identity, funding channel, held preimage or live ledger has been replaced or replayed.
See ADR-006 for implementation boundaries and the full preserved 005B roadmap.

## Protected deployment and qualification progress

Retained economy/owner ledgers received migrations 024–027 after zero-liability
fences and four readable exclusive custom-format backups (477867, 320550, 38995,
10955 bytes). Registry admissions were restored after success. Private exact
receipt: `.runtime/transactions/Earnings build check-migration-r1.json`. New physical-account
mutation permission was explicitly denied to the product role; enrollment uses
advisory serialization and read-only physical identity access.

A fresh native route was established between retained node 18316 and Provider B,
without replacing either signer. Both peers confirmed ChannelReady, 100 CKB local
balance each, zero offered/received TLC value. Channel:
`0x0e61551b95d524aca99132d3d3f324fad4ca77e458d60acedd83b409a8212347`.
Funding output:
`0x985593743760b0fd3d09dffa194d6afd749390c9db299b32ae074bd2f2b1586700000000`.
This infrastructure result is not a product payment PASS. The first connection
attempt was rejected by an expired channel-management token before opening was
claimed. Its receipt is preserved; a separate two-hour channel/peer-only scope from
the unchanged existing issuer permitted the confirmed-absent route opening.
No old token was replaced and no payment/preimage operation was authorized by it.

Fresh product setup created independent organizer communities and enrolled their
separate physical treasuries through the product API. The attempted fresh Provider A
login correctly failed the existing native-account ownership uniqueness constraint.
The qualifier now retains that destination's verified owner rather than reassigning
its financial identity; the rejected login/challenges remain preserved. Provider B
uses a fresh product identity. This distinction must remain explicit in final evidence.

The runtime then disappeared broadly: Ubuntu was absent from the running distro
list, native/PostgreSQL processes and Windows service listeners were absent. No
command in this session terminated WSL. Recovery verified absent ports, resumed the
current PostgreSQL directory and existing CKB/Fiber directories, and launched no
replacement signer. Native processes were observed running CPU during startup with
RPC unavailable; financial qualification remains pending readiness. Historical state
was never restored from a snapshot. Partial setup is resumable; no product payment
has yet been claimed successful in this work order.

The a1137a3 publication scan emitted one generic-key finding for the already-public
compressed Provider A key in the gateway launcher. Redacted location review confirmed
it matches the public node identity, not a credential. The chained shell command had
pushed before that review; future publication gates must stop on scanner failure
until review is complete. No actual credential was detected in this finding.

## Integrated 005A checkpoint — completed on isolated devnet

7 December 2026 (Africa/Lagos). This is completion of the assigned generalized
community/commerce/approval checkpoint within the disclosed private operator-enrolled
native-account boundary. It is not overall SPEC completion or public deployment.
Implementation used `a1137a3` (including `8e296b3` and sponsorship fix `eaf730b`).
Qualification tooling is retained in source; its exact SHA-256 accompanies the
[full sanitized journey receipt](receipts/earnings-build-generalized-devnet-r1.json).

| Acceptance | Observed result |
| --- | --- |
| Two organizers | Fresh logins created communities, enrolled distinct admitted physical accounts and created/published funded programmes via product HTTP workflows |
| Two providers and prices | Retained destination owner A and fresh provider B enrolled through verified transport/control workflows and published their own immutable resources at 0.0011 and 0.0017 CKB |
| Member without channel | Fresh member joined both communities and bought sponsored resources before connecting any personal account |
| Correct treasury/provider | Two Success/Paid native payments used the respective distinct treasury and provider identities; exact balances and zero fees reconcile |
| Independent approval | Actual product UI opened separate owner origin, displayed exact provider/rate/fee-inclusive cap/expiry, and approved without first-party root permission |
| Personal funds | 0.0011 CKB personal payment settled with both community budgets unchanged |
| Account continuity | The existing personal member joined both new communities and retained the same financial account ID |
| Expiry/revocation | Active agreements could not start after revocation/expiry; new revoked authorization failed; zero units/expense were created |
| Concurrency | Concurrent identical authorization returned one agreement; concurrent distinct 0.6 CKB caps admitted only one reservation, then Stop released it without dispatch |
| Substitution | Runtime profile/account substitution was rejected; PostgreSQL also rejects provider destination/endpoint and programme treasury reassignment |

| Payment | Amount (CKB) | Sender / receiver | Fee | Hash |
| --- | --- | --- | --- | --- |
| Sponsored 1 | 0.0011 | Success / Paid | 0 | `0x05f40adee6c72c6c011f43fbfe6f5b0ca9fad4c53dd87776859b3515dd36483c` |
| Sponsored 2 | 0.0017 | Success / Paid | 0 | `0x24863ec6f9c8d3e1dacd45177ddd80bc43cdf343d5a94cd7a737802e1cebb1c8` |
| Personal | 0.0011 | Success / Paid | 0 | `0xf17dfcf56a34b3b74f858a4fa11a26325320099b612888e895d00ba72a2bf43d` |

Total new settlement: **0.0039 CKB**, three payments, zero routing fees. Provider-side
Paid observations and delivered resource Markdown are retained independently from
sender Success. Every source unit has one hash. The two new programmes end at
0.0011 / 0.0017 CKB spent and zero reservations; personal spending changes neither.
The personal account moves 99.994 to 99.9929 CKB; provider counterpart increases by
0.0011 CKB. No historical payment hash was reused.

Regression: 43 unit tests, 13 commerce PostgreSQL cases, 3 owner-authority cases,
4 physical/gateway cases, isolated browser approval test, build/typecheck pass.
Mobile screenshots were captured from actual read-only product state at 390 px,
with no horizontal overflow. Personal receipt/resource screenshot was inspected.
See screenshots `earnings-build-organizer-mobile.png`, `earnings-build-member-mobile.png`,
`earnings-build-personal-mobile.png`. Screenshots are interface evidence, not settlement
proof. A final display fix labels digital-resource pricing correctly and defaults to
personal funding when sponsorship is absent.

An end-of-run disposable migration check caught CRLF/LF hash differences in only
new migrations 024–027 and provider 002–003. A guarded test-only repair verified
exact CRLF equivalence before updating that metadata; no SQL semantics, financial
rows, live ledger provenance or foundation migration was changed. Its exclusive
receipt is `.runtime/transactions/Earnings build check-test-line-ending-provenance-r1.json`.
The original failure is preserved here; no test was skipped or disabled.

### Operating procedures and remaining limits

Native identities and services are team operated; these are not independent business
partners. Existing signer/account identity ownership was preserved: Provider A is
its verified retained owner, Provider B and both organizer logins are fresh, and the
sponsored member is fresh. Personal approval uses the retained member/native account;
no duplicate login was permitted to seize that financial identity. This qualifies
dynamic enrollment, prices, resources, programme routing and account continuity,
not automatic creation of zero-capital browser-owned wallets.

An authorized infrastructure operator must provision/fund the native route, admit its
physical identity into the canonical registry, configure scoped gateway credentials,
approve/authenticate the provider transport, and delegate enrollment to the organizer
with a code and accurate custody disclosure. These infrastructure steps remain manual;
ordinary community/programme/provider/offer/sponsorship creation uses implemented
HTTP/UI workflows without manual application inserts. First treasury explicitly shares
its physical account with the retained community, under one aggregate ledger; second
uses a distinct physical account. A new HTTP port alone is never counted as a provider.

Legacy fixed-reference resource checkout and reward payout adapters remain preserved
fallbacks; the generalized product commerce path uses the shared engine. All current
connectors are private loopback. Some retained historical job retries still emit generic
reconciliation warnings; the fresh qualification journeys independently reach terminal
states with zero reservations. No public-network reliability claim is made.

The earnings and public testnet check remains scheduled work: safe Pudge configuration; authenticated remote
provider connectivity; public application/media; actual lost-dispatch acknowledgement;
natural funded-TLC expiry; browser receiving/recovery; conditional review fairness and
practical dispute policy; capital/concurrency efficiency; shared routing and appropriate
one-way provider channels. No paid hosting or real money was used. The official RC2
fallback, original databases, signer state, historical evidence and failed attempts
remain preserved for independent PM review.

Final independent read-only [terminal audit](receipts/earnings-build-terminal-audit-r1.json)
reconfirmed three settled source units, two settled sponsored physical claims, zero
programme holds and the independently verified signed owner receipt. It uses only
observation capabilities; no payment call or financial replay occurs. Final regression
passed after the explicit test-only line-ending provenance repair.

Final interface cleanup presents a single funded-programme creation flow when the
generalized commerce path is enabled; the old unconfigured planning form remains
available only in the legacy fallback. Published evidence scanning flagged only
non-authorizing UUID idempotency values, compressed public account keys, the public
Ed25519 verification key and a verifiable signed receipt. No finding was suppressed.
Every final finding was reviewed before publication; raw reports remain private.
