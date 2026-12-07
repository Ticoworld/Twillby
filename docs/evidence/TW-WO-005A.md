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
