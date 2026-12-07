# TW-WO-005A — implementation progress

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
or the integrated checkpoint. Preserve every TW-WO-005B item in the handoff.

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
receipt: `.runtime/transactions/TW-WO-005A-migration-r1.json`. New physical-account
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
