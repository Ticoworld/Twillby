# Twillby — Product and execution contract
**Version 2.0 | 5 December 2026 | Working specification**

## 1. Product identity
Twillby lets online communities run funded economic programmes. Organizers fund opportunities and sponsor access to useful services; members contribute, earn, sell and consume services; independent providers receive real Fiber payments. Members can reuse their personally owned funds across communities.

Initial audience: crypto-native developer and learning communities that already coordinate rewards, paid assistance and tool access. Do not require Brant, QuotaCell, Trycove or any other existing project to participate. FiberPass is outside this project. This is a new consumer product, not an SDK, a generic wallet or a content marketplace.

**Product hypothesis:** A community can allocate a single programme budget to useful outcomes, enable newcomers to consume approved services before owning a payment channel, and let contributors retain portable earnings. This is a hypothesis to validate, not a proven market advantage.

## 2. Financial architecture and trust boundaries
- **Sponsored access:** Organizer-controlled treasury pays approved provider Fiber invoices directly. Member passes are spending authorizations, not transferable balances or money owed to the member. Bind member, programme, provider/destination, price, asset, limit and expiry; reserve funds atomically before dispatch, reconcile ambiguous payments before releasing reservations, and revoke future spending. Unused allowance stays with the treasury. No member channel is required for this flow; providers and treasury still need real channels and liquidity. Disclose who controls treasury keys and policies.
- **Owned earnings:** A member's independently controlled receiving account receives actual Fiber funds once sufficient inbound capacity is verified. Support the built-in Hosted LSP signing identity and explicitly verified external Fiber accounts as distinct paths; an external native-account qualification never qualifies the browser-controlled signer. Earned funds are not clawback-enabled. Track approved but unpaid rewards separately from settled balances; never silently count them as spendable funds. Measure provisioning contributions, reserves, fees and recovery. Do not assume zero-balance member onboarding is already solved.
- **Settlement and access:** Providers create invoices and independently verify settlement before granting purchased access. Metering uses bounded, idempotent charge units, explicit stop and recovery; stop future charges without promising cancellation of already committed payments. Hold invoices are conditional on recipient preimage release or cancellation/expiry; they do not prove human delivery or remove all disputes. Qualify those mechanics on the pinned runtime before exposing them. Never claim atomic multi-recipient settlement without proof.
- **Safety:** Retain the original blueprint's signer persistence, nonce/rollback protection, independent claimability verification, tenant isolation, watchtower, authorization and exit requirements. RC2 is testnet/devnet only. Keep secrets out of Git; isolate operator APIs and test credentials. No production custody claims or real-money launch on an unqualified runtime.

## 3. Baseline product and demonstration
1. Organizer creates a community and a funded programme, sets budgets, eligible members, approved services and reward terms; invites participants and sees remaining/reserved/spent funds and receipts.
2. New member joins without a payment channel and consumes an independently hosted service through a sponsored pass; the treasury pays the provider's real invoice. Show a rejected out-of-scope or over-cap request and retained unused budget.
3. Member completes a funded task, receives an approved reward into a provisioned member-owned account, buys a digital resource from a distinct provider/community and receives real delivery. Show the reward's complete lifecycle including unpaid state and payout retry safety.
4. Member or organizer pays for an actual metered service under a hard cap, stops it and reconciles service usage. Demonstrate conditional hold settlement and cancellation on a meaningful service outcome, such as a reviewed question, with explicit verification authority. Use existing live-room technology if useful rather than building a conferencing stack from scratch.
5. Member reloads and recovers pending activity without double spending; demonstrates supported withdrawal/closure. Two independently operated reference service deployments verify their own receipts; disclose if operated by our team. No fake partner claims.

Minimum surfaces: community/programme home, organizer treasury/workspace, member activity and account, service/offer detail, checkout and session controls, provider publishing/delivery and settlement. Mobile-first responsive PWA. No wallet jargon at entry; explain financial ownership and costs at the point of authorization.

## 4. Execution queue (targets, not feature ceilings)
- **Dec 5 onward, parallel tracks:** Preserve existing RC2 runtime, code and channel evidence. Qualify native settlement using authorized existing test state where safe; qualify browser signing through automated disposable development accounts with no repeated human unlocks. In parallel, build programme, member, treasury and provider workflows against explicit payment interfaces. Test doubles are development-only and clearly segregated; live UI must not show fabricated funds.
- **By Dec 11 target:** Deploy the complete baseline above, with real settlements, actual delivery, reconciled treasury/member/provider records, failure tests and visible limitations. Resolve blockers by evidence, not repeated blind retries. Keep payment runtime and product development moving independently where possible.
- **Dec 12–15 target (advance earlier if ready):** Preserve qualified baseline as fallback and attack the highest-value weakness. Candidates: external website spending/extension, richer sponsored policy, portable cross-community use, asset and DAO access, liquidity efficiency, discovery and recurring payments. Choose based on competitive depth and evidence, not a predetermined feature count. Do not reimplement or integrate dependencies without verifying compatibility and licensing.
- **Dec 16–18:** Final qualification, public walkthrough, market evidence, demo, submission assessment; deadline Dec 18 23:59 UTC. Do not defer high-value competitive improvements simply because the baseline passes.

## 5. Evidence and prize gates
- Capture real hashes, independent receipts, before/after balances, fees, pending state, latency, routing/liquidity and recovery. Measure treasury cost per active member versus per-member channel provisioning, including reserves and additional routing capital.
- Test concurrent budget reservations, over-cap/destination violations, revoked/expired passes, duplicate requests, ambiguous responses, provider non-delivery, signer/reload recovery and withdrawal. Track claimed vs verified features separately.
- Seek a small real community pilot as soon as the baseline safely supports it. Record observed friction, repeat use, willingness to pay and organizer feedback; do not fabricate traction. Validate pricing and operational costs before asserting a business model. Initial crypto-native distribution is a hypothesis; fiat access and mainnet migration are unresolved.
- Compare with Whop, Lightning community/payment products, relevant CKB projects and the strongest plausible entrant. The distinguishing test is funded programme orchestration across independent services, without requiring every visitor to fund a channel or forcing earned money to remain trapped in the programme.
- Read the official rubric and operating rules before major scope decisions and submission. Ask: Are we repeating Remit or Sluice? Classify the final result WINNER-COMPETITIVE, POSSIBLE FINALIST, NOT WINNER-COMPETITIVE, or DO NOT SUBMIT using actual evidence. A working baseline alone does not justify submission.

## 6. Authority and references
This contract supersedes the original Ecoview product framing and execution order, not its applicable security, engineering or evidence standards. Retain EC-PRE identifiers and existing work. Architecture changes require evidence and a recorded decision; do not restart idea selection absent material contradictory evidence.

- Official competition: https://talk.nervos.org/t/show-me-the-use-case-fiber-network-product-hackathon-announcement/11371
- RC2: https://github.com/nervosnetwork/fiber/releases/tag/v0.11.0-rc2
- Hold invoices: https://www.fiber.world/docs/concept/payments/hold-invoice
- Prior results: https://talk.nervos.org/t/gone-in-60ms-fiber-network-infrastructure-hackathon-results/10671 and https://talk.nervos.org/t/claw-order-ckb-ai-agent-hackathon-results/10173
- Internal references: Ecoview Master Product & Engineering Blueprint, `/Hackathons/HACKATHON_OPERATING_RULES(1).md`, latest Twillby project state and qualification evidence.

## 7. Completion matrix — 6–7 December 2026, economy, authority and commerce checkpoints

| Capability | Verified state |
| --- | --- |
| Funded programme and sponsored access without connected personal account | Actual isolated-devnet UI journey and independent Provider A delivery |
| Funded contribution and reward approval | Actual member submission and organizer review through the product UI |
| Account control and readiness | Fresh signed challenge and separate native-node liquidity observation qualified the preprovisioned external account path; that account is now cooperatively closed |
| Reward receipt | Actual 2 CKB treasury-to-member Fiber settlement, independently Paid |
| Earned-fund commerce | Actual 1 CKB member-to-distinct-Provider-B settlement and useful delivery |
| Accounting and reload | Accepted economy checkpoint: 5 CKB allocation / 3 spent / 0 reserved. Two authority-path purchases brought spending to 5 CKB; Sessions/Reviews bring current spending to 5.008 CKB / 0 reserved. Member history remains 2 CKB reward / 1 CKB own purchase |
| Physical treasury authority | Active canonical economy ledger, operator-owned cross-database admission, original writer fenced; aggregate alias/task holds and durable exact dispatch claims verified in PostgreSQL; two concurrent new live sponsored settlements |
| RPC capability isolation | Actual native Biscuit allow/deny on three retained identities; product tokens restricted to gateway audience and rejected by native RPC; independent database-role permissions verified. Public-host OS/network isolation remains unqualified |
| Cooperative withdrawal | Two committed/live CKB outputs to external account's own funding key; 400.99998944 CKB channel return |
| Failure recovery | Personal owner authority also recovers an actual funded hold without redispatch; direct owner Stop qualified with the product Stop endpoint unavailable. PostgreSQL/pg-boss worker death and scoped gateway restart verified with isolated payment fixtures, including pre-contact retirement and post-claim ambiguity; live Inflight held-review worker restart is now verified; lost dispatch acknowledgement remains unqualified |
| Built-in Hosted LSP browser receiving and unilateral recovery | Unqualified; historical expired payment preserved |
| Metering and conditional settlement | Sponsored Sessions and Reviews qualified on isolated devnet: six actual metered payments, one accepted hold review, four cancellations, hard cap, Stop/disconnect/reload, live Inflight worker restart, independent receipts and canonical accounting. Personal funding now qualified through an owner-authorized native account: five paid units, one cancelled hold, Stop/reload and owner restart, independent receipts and unchanged treasury. Natural funded-TLC expiry and public deployment remain incomplete |
| Consumer programme allocation and activity | Live exact ledger visualization, personal/treasury separation, clear member actions and programme-specific receipts; mobile screenshots retained |
| Hosted public-testnet product and real pilot | Incomplete; Pudge genesis/header/median/indexer transport qualified through the reloaded private relay, without testnet payments or public hosting |

**Integrated earn/spend/cooperative-withdrawal checkpoint: COMPLETE for the disclosed external native-account path on isolated devnet. Overall SPEC and TW-WO-004 remain PARTIAL.** The account was preprovisioned with bootstrap capital; this is not zero-capital browser onboarding, public-network qualification or production custody. Financial evidence, screenshots, runtime continuity and remaining defects: `docs/evidence/TW-WO-004.md` and `docs/HANDOFF_2026-12-06.md`.

**Physical treasury authority and scoped-commerce checkpoint: COMPLETE within its disclosed isolated-devnet boundary.** Two fresh concurrent 1 CKB sponsored requests settled in 1,961 ms total with zero routing fees and independent provider receipts. Clean-route liquidity is now 94 CKB treasury / 6 CKB provider; the live channel funding output is 300 CKB. No accepted earn/spend/withdraw qualification was replayed. Metered/conditional commerce and 20/50-participant workloads remain unqualified. See `docs/evidence/TW-WO-004-AUTHORITY.md`.

**Sponsored Sessions and Reviews checkpoint: COMPLETE on isolated devnet, 7 December
2026 (Africa/Lagos).** Six metered 0.001 CKB payments and one accepted 0.002 CKB review
settled with zero routing fees. Four held reviews cancelled without spending. A new
1 CKB programme spent 0.008 CKB and retains zero reservations; native treasury/provider
balances are 93.992 / 6.008 CKB. Prior authority figures above describe their historical
checkpoint. Current total programme spending is 5.008 CKB. Actual host publishing,
organizer sponsorship, media, structured review, Stop, disconnect, reload, in-flight
worker restart and independent receipt checks passed. A separate unfunded invoice
expired; natural expiry of funded TLCs remains unqualified. Personal funding for these
new services is explicitly disabled pending owner-authorized sending and independent
sender verification. Browser receiving/recovery, general account/provider connectivity,
public testnet, participant-scale capital workloads and a real pilot remain incomplete.
See `docs/evidence/TW-WO-004-COMMERCE.md`. This completes a meaningful integrated
checkpoint, not the complete SPEC or TW-WO-004.


**Personal Sessions and Reviews checkpoint: COMPLETE within its isolated-devnet,
operator-run external-account boundary, 7 December 2026.** Four metered units plus
one accepted review spent 0.006 CKB, zero routing fees. A separate funded hold
cancelled with payer capacity restored. Owner/account control binding, explicit
service caps, shared engine, independent provider fulfillment, Stop before cap,
reload and live owner-authority interruption passed. A zero-payment outage check
revoked owner authority directly while the product Stop endpoint returned 503.
Community programme spending remains 5.008 CKB, reservations zero.

Canonical economy and distinct owner ledgers use migrations 001–023 and the same
physical authority/admission mechanisms. The fresh private channel locks 300 CKB
for 100 CKB combined payment balances; opening/bootstrapping fees are 710/464
shannons. These are measured capital/fee figures, not a normalized savings or
20/50-participant benchmark. The new account used bootstrap funds; earlier earned
funds and withdrawal evidence remains separate and was not replayed. Broad owner
permission is temporarily held by trusted first-party browser code; isolated wallet
approval and new-account recovery/exit remain incomplete. Browser receiving,
general remote provider connectivity, natural funded-TLC expiry, lost dispatch
acknowledgement, public deployment and real adoption remain outstanding.
See `docs/evidence/TW-WO-004-PERSONAL-COMMERCE.md`. Earlier disabled-personal
statements above describe the sponsored-only checkpoint and are superseded here.


**TW-WO-005A implementation in progress — 7 December 2026.** Continuing sponsorship
expiry/revocation checks, organizer revocation controls and durable cleanup are
implemented and PostgreSQL-tested with simulated network outcomes. No new live
financial qualification is claimed. Generalized community/provider enrollment,
independent wallet approval and integrated 005A acceptance remain incomplete.
See `docs/evidence/TW-WO-005A.md`; all existing 005B roadmap items remain pending.


**005A enrollment/approval/resource candidate:** generalized treasury enrollment and
programme-bound commerce routing, verified provider enrollment, provider-published
immutable resources, and separate owner-origin approval are implemented candidates.
Mock/database/browser checks do not establish integrated live qualification. Retained
live deployment and the two-independent-organizer/provider devnet journeys remain
pending; 005A is not complete. See ADR-006 and the 005A progress evidence.


**TW-WO-005A integrated checkpoint: COMPLETE within the private operator-enrolled
isolated-devnet boundary, 7 December 2026.** Two fresh organizers enrolled distinct
physical treasury identities; two verified providers enrolled and published their own
resources with different prices; a fresh member consumed sponsored resources without
a personal account. Two sponsored payments and one separately approved personal
payment settled, totaling 0.0039 CKB with zero routing fees. Separate owner-origin
approval, unchanged community funds during personal spending, cross-community account
continuity, active sponsorship expiry/revocation and overspending/substitution rejection
are qualified. Provider A and the personal native member retain existing verified
identities; no duplicate account ownership was permitted. Infrastructure funding,
canonical admission and private transport approval remain explicit operator procedures.
Generalized commerce reuses the Sessions/Reviews engine; historical fixed-resource and
reward adapters remain fallback paths. See `docs/evidence/TW-WO-005A.md` and ADR-006
for exact financial evidence, failures and limitations. Overall SPEC remains partial;
all TW-WO-005B work remains pending as assigned.

**TW-WO-005B checkpoint - 7 December 2026:** B1 generalized rewards are implemented
and real isolated-devnet qualified at `a9fbd0ae47ac5c35ded1f4f7a42501ef4997ade1`.
A fresh member earned into an initially zero-spendable native account and purchased
across independently enrolled communities. A further fresh reward/purchase captured
all native peer balance deltas, including real forwarding fees. Unpaid claims remain
separate from independently received funds; owner approval stays outside the product
frontend. Exact hashes, fees, receipts, failures and capital limitations are in
`docs/evidence/TW-WO-005B.md`. Explicit Pudge configuration and restricted public ingress
are implemented; Pudge settlement and actual public HTTPS/media remain unqualified.
Fresh public runtime provisioning awaits an operator step after automatic approval
review rejected it. LiveKit Cloud and persistent ingress owner accounts are absent.
Overall 005B is incomplete. The focused B1/B2/B3 order supersedes the former broad
005B queue; preserved subsequent objectives remain active before the hackathon.

Final B1 confirmation also passed at clean published source
`f796c70bcc26c6cbc06af856517bd0476a5c03c5`, including native peer balance snapshots,
real fee-inclusive reward accounting and a fresh independently approved purchase.
See the source-pinned r3 receipt linked from the 005B evidence. B2/B3 remain incomplete.

**005B public-network progression:** B2's five financial journey types are now real
Pudge-qualified at financial source `01fece47a6ba908077089859fee30bce57cb1a16`;
the cancellation qualifier is `8376c5a` with unchanged application engine. Eight
payments settled, one funded Review cancelled with payer capacity restored, and a
two-hop reward charged actual forwarding fees. A separate sponsored guest had no
payment account; the earning member bought a resource from actually received funds.
Metered Sessions used real local LiveKit observation, capped units and Stop. See
`docs/evidence/TW-WO-005B-PUBLIC-PUDGE.md` for hashes, balances, fees, fulfillment,
failures, source versions and limits. This does not establish external media access,
browser-owned signing, general public routing or production custody. B3 remains active
and incomplete pending actual public access/media qualification and owner prerequisites.

**005B integrated temporary-ingress checkpoint — 7 December 2026:** public HTTPS
resource checkout and repeated LiveKit Cloud Sessions are now qualified at source
`afc5d14`, in addition to the B1/B2 results above. Five further native Pudge payments
settled; capped units, Stop, room retirement, future-token denial and twenty verified
Cloud webhook records passed. Evidence: `docs/evidence/TW-WO-005B-PUBLIC-ACCESS.md`.
LiveKit Build is configured; prior account/provisioning blockers are resolved. Only
allowlisted application/webhook endpoints are public. Remote owner approval remains
unavailable; the independent local native-account fallback is preserved and accurately
labelled. Temporary Quick Tunnel access is qualified; stable ingress is unqualified.
Retained devnet state and all subsequent objectives remain active and preserved.

**TW-WO-006A public Pudge checkpoint.** The separate HTTPS browser wallet qualified
account establishment, sponsored channel funding, contribution earnings from zero
starting spending balance, cross-community purchase, capped Sessions with direct
Stop, Review acceptance and cancellation, and cooperative CKB withdrawal. The
retained profile supports reload and exclusive tab handoff. The confirmed CKB
output key can be exported locally. Cross-device active-channel restore, rollback
protection, unilateral exit and watchtower coverage remain unqualified.
See `docs/architecture/ADR-007-remote-member-account.md`.
The accepted 005B public Pudge/Cloud runtime remains the working fallback.

006A now has a fresh browser-controlled receiving qualification on isolated devnet:
zero initial off-chain balance, independently protected hold receipt, 2000000 shannons
received, actual fees and retained identity across reload/exclusive tab handoff.
This is a native qualification transfer, not a product contribution reward. Outbound
testing exposed an immutable authorization/fee-quote mismatch; the corrected adapter
retains SDK safety checks and preserves that unresolved fixture.
Exact results and failures: `docs/evidence/TW-WO-006A.md`.

The fresh r3 browser SDK candidate now qualifies isolated-devnet receiving, spending
from those received funds, reload/exclusive-tab continuity and cooperative withdrawal
to the browser-derived CKB exit lock. Opening/closing fees were 710/528 shannons;
receive/spend route fees were 10000/5000. These native invoice fixtures establish no
product contribution, independent fulfillment, remote onboarding or public Pudge
account PASS. A local WASM decoder verifies signed invoices without trusting the
transport's invoice parser. Active-channel backup restoration, rollback protection, unilateral recovery
and watchtower behavior remain unqualified.

The remote account connection stage now passes through the actual HTTPS product
and a separate HTTPS wallet origin: fresh signup/community join, browser-generated
root and receipt keys, native-verified registration, member-approved immutable
account binding, encrypted state and identity continuity after reload. Initial
channel count and spending balance are zero. This uses local Chrome through public
ingress. Independent external-device testing remains open.
