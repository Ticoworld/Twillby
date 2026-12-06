# Twillby — Product and execution contract
**Version 2.0 | 5 December 2026 | Working specification**

## 1. Product identity
Twillby lets online communities run funded economic programmes. Organizers fund opportunities and sponsor access to useful services; members contribute, earn, sell and consume services; independent providers receive real Fiber payments. Members can reuse their personally owned funds across communities.

Initial audience: crypto-native developer and learning communities that already coordinate rewards, paid assistance and tool access. Do not require Brant, QuotaCell, Trycove or any other existing project to participate. FiberPass is outside this project. This is a new consumer product, not an SDK, a generic wallet or a content marketplace.

**Product hypothesis:** A community can allocate a single programme budget to useful outcomes, enable newcomers to consume approved services before owning a payment channel, and let contributors retain portable earnings. This is a hypothesis to validate, not a proven market advantage.

## 2. Financial architecture and trust boundaries
- **Sponsored access:** Organizer-controlled treasury pays approved provider Fiber invoices directly. Member passes are spending authorizations, not transferable balances or money owed to the member. Bind member, programme, provider/destination, price, asset, limit and expiry; reserve funds atomically before dispatch, reconcile ambiguous payments before releasing reservations, and revoke future spending. Unused allowance stays with the treasury. No member channel is required for this flow; providers and treasury still need real channels and liquidity. Disclose who controls treasury keys and policies.
- **Owned earnings:** A member's independently controlled Hosted LSP signing identity receives actual Fiber funds once a channel with sufficient inbound capacity is ready. Earned funds are not clawback-enabled. Track approved but unpaid rewards separately from settled balances; never silently count them as spendable funds. Measure provisioning contributions, reserves, fees and recovery. Do not assume zero-balance member onboarding is already solved.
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

## 7. Completion matrix — 6 December 2026, TW-WO-004 initial checkpoint

| Capability | Verified state |
| --- | --- |
| Sponsored access without member channel | Retained isolated-devnet qualification |
| Funded contribution and unpaid reward | PostgreSQL integration verified |
| Payout adapter and durable worker | Build/unit/DB verified with mock payment outcomes; live payout unqualified |
| Owned account, receipt, earned-fund purchase | Incomplete |
| Withdrawal and active-channel recovery | Unqualified |
| Metering and conditional settlement | Incomplete |
| Hosted public-testnet product | Incomplete |

Overall PARTIAL. Exact limits and next work: `docs/evidence/TW-WO-004.md`.
