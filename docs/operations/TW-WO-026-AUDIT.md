# WO-026 engineering acceptance

16 December 2026, Africa/Lagos.

## Baseline and cleanup

Observed 21 remote heads. The supplied experience tip `10319fd` had 1,585 tracked files and 848 documentation images. `main` at `20e5fe4` was 75 commits behind and had no commits unique to it. The candidate starts at `f1f7c6e`, its direct descendant. Other local worktrees held untracked operator and qualification material, and a Receive-ready browser module had a local edit. The candidate includes only committed source and the audited changes. The historical private recovery archive predates current hosting evidence.

Removed 51 unreferenced simulated UI captures and one repository metadata file with no tracked consumers. The screenshot harness can regenerate its outputs. Existing qualification reports, native receipts, deployment tooling and migration history are retained. Package dependencies are retained where their app, tooling or integration consumers are present. The new build workflow runs on qualifying pull requests and manual dispatch.

The activation suite also had a stale sponsor-status assertion. The corrected assertion verifies the public response's CKB settlement asset descriptor. The product response stays compatible with asset-aware receipt consumers.

The old local demonstration path assumed the founder's WSL distribution, username, PostgreSQL binaries and existing roles. The portable launcher uses dedicated loopback databases and separate ports. Its children receive an explicit test environment. The simulated test-grant policy now admits the exact portable database under the existing test guards, avoiding a startup assertion when fixture pricing exceeds the real Pudge grant cap.

## Fresh checkout

An independent clone installed with `npm ci` under Node 22.14.0 and npm 11.7.0. npm reported zero vulnerabilities for the locked tree at the time of installation. The build and 90 unit tests passed. The 18 Relay and Receive-ready tests passed, and Chrome completed the guided Receive-ready flow on simulated transport. The portable product smoke seeded two sponsors, redeemed invitations, settled guide purchases through the simulated transport and matched expenditure and zero reservations for both. The disposable databases were created with the same SQL as `createdb` using the Node PostgreSQL client on this machine.

From `apps/twillby`, the smoke command was `npm run try:portable -- --smoke`. To run the PostgreSQL integration checks, create empty `twillby_integration_test`, `twillby_integration_provider_test`, `twillby_activation_test` and `twillby_activation_provider_test` databases on the isolated instance. Set `PGHOST=127.0.0.1`, `PGPORT=55446`, `PGUSER`, `PGPASSWORD` and `TWILLBY_TEST_DATABASE=1`. Clear any inherited `DATABASE_URL`. Set `PGDATABASE` to each app database in turn and run `npm run migrate:test`. The commerce fixtures migrate the associated provider databases.

In `twillby_integration_test`:

```text
node --test --test-concurrency=1 test/reserve.integration.mjs test/sponsored-session.integration.mjs test/treasury-gateway.integration.mjs test/payment-engine.integration.mjs test/commerce.integration.mjs
```

In `twillby_activation_test`:

```text
node --test test/customer-activation.integration.mjs
```

## Superseded paths and operational limits

The older WO-003 product overview and 050 deployment record describe earlier architecture. The current app includes owner-authorized payment paths, published provider resources, scoped handoffs, asset-aware accounting and migration 051 for verifier-bound reviews. The dated records still explain migration and recovery lineage.

Early Hosted LSP browser receive and unilateral recovery remain incomplete. The later Receive-ready Pudge receipt is for a separate, browser-owned route. The active browser runtime requires profile storage, WSS and admitted channel liquidity. LiveKit transport was independently exercised, but the complete paid Receive-ready assisted workflow is open. There is no production custody or mainnet qualification.

## Acceptance by boundary

| Boundary | Evidence | Remaining check |
| --- | --- | --- |
| Invitation, replay, authorization and tenant scope | PostgreSQL scoped handoff, consent, renewal and revocation passed. Relay and Receive-ready tests covered bounded issuance, restart and single-use access. Provider/wallet unit checks rejected invalid scope. | Repeat using the exact judge invite, isolated customer and expert profiles. |
| Budget caps and concurrency | PostgreSQL integration passed concurrent reservations, idempotency and authorization. | Confirm spare budget and provider availability for the actual judge campaign. |
| Metering and reconnect | Historical paired LiveKit ran two native units across reload and explicit rejoin and reconciled to zero reservation. | Repeat on the current service build with a bounded programme. |
| Verify, settle, cancel, expire and callback authorization | Historical independent verifier Pudge receipts cover settle, cancel and restart. Relay and Receive-ready tests cover authenticated outcomes, dedupe and receipt binding in simulation. Native natural expiry is still an open observation. | Finish current hosted replay and check terminal native expiry. |
| Principal, spend and fees | Historical routed SUSD logged 1,000,000 principal + 1,000 fee = 1,001,000 sponsor expenditure, with matched independent channel deltas. The RC includes a correction for showing settled spend on sponsored session cards. | Compare the displayed receipt with a fresh isolated ledger transaction after any deployment. |
| Ambiguous native recovery | WO-022 recorded one dispatch and recovery of the original hash. SQL tests passed one-time dispatch claims and terminal reconciliation. | Original sender observation for `19ca` and `b9fb2b`. |
| Browser persistence | WO-023 native browser receipt and web restart evidence. Local Receive-ready checks cover the guided web path. | Fresh-device reload, unlocked-node reconnect and interruption at pending payment on the selected staging revision. |
| PostgreSQL and credential handling | Fresh PostgreSQL 16 applied migrations 001 through 051. Staging has prior detached restore and worker shutdown evidence. Scoped gateway tests passed and the live anonymous session was empty. | Confirm live schema, backup age, restore identity and protected service configuration through the operator channel. |

Native historical evidence is indexed in [current state](CURRENT_STATE.md). Automated coverage and historical settlement are separate observations.

## Remaining engineering work

- **High priority. Funded judge loop.** A clean browser loaded the public surfaces, rendered the evidence page, downloaded the JSON and observed 27 public trial slots. The public inventory replay exposed the expected duplicate and stale-update failures. The actual submission invitation, scoped expert login and available campaign funding were not established together in an independent run from the customer request through expert delivery, Relay verification and settlement. Codex infrastructure/payment should provide the scoped judge packet and isolated budget for that run.
- **High priority. Production identity.** Confirm build source SHA for Twillby, Relay and Receive-ready plus active schema before binding any release claim to the artifacts. The VM was running. Its trusted SSH host identity was unavailable through the local GCE known-host alias and guest attributes.
- **Medium priority. Historical ambiguous payments.** The documented original hashes are authoritative. The original sender endpoints and scoped observation credentials are needed for a fresh `get_payment` status check. Preserve the original claims. The natural TLC's recorded on-chain expiry was 18 December at 01:44:21 UTC, after this audit.
- **Medium priority. Paid Receive-ready assistance.** Self-serve native payment is qualified. The named environment still needs one bounded assisted session joining the current customer, expert, verifier, and accounting workflow.
- **Medium priority. Operational and custody limits.** Browser signer storage is bound to the profile and must be preserved. Generalized browser/channel recovery and production key custody remain open. See [security records](../security/OPEN_RISKS.md) and the [browser staging contract](../../examples/receive-ready/WEB.md).
- **Low priority. Delivery size and older evidence.** Vite warns about bundles exceeding 500 kB minified. Historical documents and referenced screenshot sets remain available and often describe superseded releases.

## Branch consolidation

After acceptance, integrate the candidate into `main` without flattening its ancestry. Preserve the last known deployment and candidate parent as recovery references. All 20 non-main remote heads are ancestors of `f1f7c6e`, so they carry no unique commits against this candidate. Once `main` contains the candidate, archive merged implementation branches in consultation with their owners. Keep references serving a deployment, open review, active worktree or video process until their replacement is confirmed. No remote deletion or history rewrite was performed.

The official rules allow AI-assisted development with ongoing review and functional testing. Judges need source access and clear disclosure of simulated behavior. The Remit and Sluice operating lessons apply to submission judgment because isolated engineering evidence leaves the funded current user loop open. The candidate is an engineering handoff. [Official announcement](https://talk.nervos.org/t/show-me-the-use-case-fiber-network-product-hackathon-announcement/11371)
