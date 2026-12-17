# Payout safety check initial payout safety checkpoint — 2026-12-06

Status: PARTIAL. The complete earn-and-spend acceptance checkpoint has not been reached.

Baseline main HEAD 528a189af9f8f7556abdc5232f0835c3e8842a66 was clean. Windows identity is desktop-gu1iuqo\timot. WSL identity probe did not return; do not claim it verified. Existing expected loopback listeners were present. The protected inspect-qualification wrapper successfully decrypted database access without exposing credentials and confirmed retained qualification: delivered order 1, provider paid order 1, allocation 1000000000, spent 100000000, reserved/task_reserved 0. No retained qualification migration or payment was executed, and no existing service was stopped or restarted.

Fixed two TypeScript errors in final wiring (network-code literal inference and untyped test TLC array). Fixed reward preparation's idempotent replay ownership gap: the reward must belong to the authenticated member before any existing attempt is returned. Added cross-member replay and reconciliation denial assertions. Corrected adapter test authorization expiry: its prior bound was shorter than the invoice's decoded expiry and appropriately failed closed.

Validation: product build passed; unit 26/26; full protected PostgreSQL suite passed (reservation 1, API 1, simulated e2e 1, provider 1, task 1, reward 1, payment engine 3, auth migration/login 1). All SQL tests used integration databases. Added focused reward-test wrapper. Extended reward integration starts/stops the real pg-boss worker and restarts it with a retained ambiguous attempt; stored hash status settles once without redispatch. Focused test passed 1/1 in 4562 ms. This uses mock payment RPC outcomes, not real Fiber settlement or abrupt process-death qualification.

No new financial receipt, product screenshot, account ownership proof or live payout exists. No new dependency adopted. Existing Fiber/pg-boss reuse decisions stand. API reward route authorization was inspected, but payout-enabled HTTP qualification remains open.

Next: qualify payout-enabled HTTP routes; test abrupt worker death and interrupted dispatch; complete cryptographic account ownership/readiness and independently verified receipt; qualify browser receive on isolated fresh state without replaying historical hashes; then reward, independent purchase and safe withdrawal. Prior Pudge close output and expired browser payment remain unresolved and untouched. Metering, conditional settlement, public-testnet topology and hosted deployment remain open.

## Integrated external-account checkpoint — COMPLETE on isolated devnet

Completed 6 December 2026, 10:55:33–10:56:00 UTC (11:55:33–11:56:00 Africa/Lagos). This completes the earn/spend/cooperative-withdrawal journey through the actual product UI using an explicitly connected external native Fiber account. It does **not** complete all of Payout safety check or qualify the built-in Hosted LSP browser account, public testnet, production custody or a zero-capital account-provisioning flow.

Primary [live receipt](receipts/payout-safety-economy-devnet-r1.json), [financial audit](receipts/payout-safety-economy-devnet-r1-audit.json), and [terminal sender/receiver verification](receipts/payout-safety-terminal-payment-verification.json). No payment preimage, password, token or signing key appears in those records.

### Actual journey and money

| Step | Result |
| --- | --- |
| Organizer programme | 5 CKB allocation; two approved useful reference services; 2 CKB task budget reserved |
| Member onboarding | Authenticated member joined and used sponsorship with no connected personal account. The external account was preprovisioned separately and connected later; do not claim on-demand browser provisioning or a zero-capital wallet. |
| Sponsored service | 1 CKB treasury payment; debugging guide independently delivered by Provider A |
| Contribution | Member submitted a learning exercise; organizer approved the funded 2 CKB reward through the UI |
| Control proof | Fresh single-use challenge in a signed 1-shannon invoice description; member/network/origin/key/nonce/expiry bound; official pinned RC2 parser verifies signature; proof invoice is not paid |
| Independent readiness | Separate member node identity/chain and clean channel liquidity read; initially 200 CKB local available and 200 CKB inbound capacity across two channels |
| Actual reward | 2 CKB; treasury sender Success; member invoice Paid; zero routing fee; 633 ms application/UI-to-reconciled measurement |
| Actual personal purchase | 1 CKB; member sender Success; distinct Provider B invoice Paid; community experiment planning kit delivered; zero routing fee; 639 ms application/UI-to-reconciled measurement |
| Remaining funds | Member available channel funds 200 → 202 → 201 CKB. Bootstrap funds are disclosed; only the 2 CKB increase is reward income. Personal purchase never debits the programme. |
| Reload/idempotency | Original reward status remains settled after reload; one reward attempt and one member payment claim retained; no second send |
| Cooperative exit | Both new channels Closed/COOPERATIVE with no TLCs; two committed/live outputs independently verified against funding inputs, destination, asset, fee and chain |
| Final accounting | Programme spent 3 CKB, reserved 0, task-reserved 0; 2 CKB allocation unspent. Member unpaid/pending/ambiguous rewards all zero. |

Payment hashes:

- Sponsored: `0x97453b5de8f0069d9a204571b03d3f9835aec9436e260ee0062c16ccddff8e09`.
- Reward: `0xfcd416fd369c98661c19d5c19c9f0924cd4835236cb5413eaf86919efc2c92df`.
- Personal purchase: `0x5ef81e6be523e1752f879f1aa677db085165be7019f82dd1ca7076728aadd44e`.

Exit transactions:

- `0xc82f46625737cc533af685c5f8b9ce22154464f9d07939e76f9036f4f1a53a00:0`: 19,899,999,472 shannons.
- `0x4c3240a47c8159bb9c9a2cbfea245018ffc9b38e493c827a2a57b3d6ab505ba1:0`: 20,199,999,472 shannons.

Together 400.99998944 CKB returned from channels, including reserved channel capital. Close fees total 1,056 shannons (528 each). The member's three live CKB outputs, including uncommitted bootstrap change, total **500.99998234 CKB**. The initial wallet funding was 500 CKB; net earnings are 1 CKB before the member's on-chain provisioning/closing costs.

### Capital and operational cost

Fresh member and Provider B wallets each received 500 devnet CKB from the retained local faucet wallet. The two new channels each required 200 CKB from each peer, 800 CKB total channel capital, of which 400 CKB was reserve rather than available channel balance. A further 200 CKB contribution came from the existing treasury wallet, giving 1,200 CKB of provisioned/committed capital across this deliberately conservative fixture. This is a costly preprovisioned route, not evidence of free or efficient onboarding.

The audited six on-chain transactions cost 3,404 shannons total: wallet provisioning 464 + 464; channel funding 710 + 710; closing 528 + 528. All three Fiber routing fees were zero. Devnet blocks were generated through the existing local CKB IntegrationTest RPC, with exact genesis verification and no clock override. No chain/node was reset or restarted.

One Provider B provisioning attempt initially exited without a transaction hash while the member transfer occupied the mempool. Its ambiguous receipt is retained. Only after checking no indexed Provider B output/history and an empty mempool was a fresh, separately receipted transfer attempted; that transfer committed. Do not rerun the provisioning or opening scripts on these retained identities.

### Implementation and recovery verification

- Payout preparation now verifies the authenticated member **and configured programme treasury** before an idempotent attempt is returned. Fresh proof-invoice hashes cannot be used as reward payment hashes.
- Account connection never silently replaces an existing identity; control and readiness are separate. The optional observer uses operator-configured endpoints; user input never selects a backend RPC URL.
- Personal orders have their own ledger and invoices. The Twillby backend never dispatches a member purchase; the external connector does. Both the member node and provider must independently confirm settlement before delivery is recorded.
- The external connector persists one dispatch claim per hash and one cooperative-close claim per channel. Its browser session permits one exact approved 1 CKB destination and a zero fee route. Authorization stays in the browser tab and connector; it is not sent to Twillby's API.
- A real PostgreSQL/pg-boss test kills a separate worker process and starts a new one with the retained ambiguous payout. Recovery settles through mock status only, without redispatch. This tests process-death recovery, not a live interrupted Fiber dispatch.
- Final build passes; unit 30/30. PostgreSQL reservation/API/provider/task/reward/payment/auth suites pass, including the extended simulated HTTP account/reward/personal-commerce journey. The final targeted simulated HTTP run also passes after the UI/evidence follow-up. Those tests are distinct from the actual live payments above.
- Two source/UI defects found during evidence review were corrected: serialized provider-console script escaping, and mobile overflow from long channel/transaction IDs. The original in-progress closure screenshot is retained as `payout-safety-member-close-pending-live.png`. The final closed-account screenshot was captured through status-only reads after reload, with no horizontal overflow; closure evidence now survives UI reload.

### Actual product screenshots

These use the running PostgreSQL-backed product and actual devnet settlement; no API interception or simulated-data overlay is involved.

- [Sponsored member service](screenshots/payout-safety-sponsored-mobile-live.png).
- [Organizer approval](screenshots/payout-safety-organizer-approved-live.png).
- [Member reward history](screenshots/payout-safety-member-earned-live.png).
- [Personal purchase and provider delivery](screenshots/payout-safety-personal-provider-delivery-live.png).
- [201 CKB remaining available channel funds](screenshots/payout-safety-member-remaining-funds-live.png).
- [Closed account and returned CKB outputs](screenshots/payout-safety-member-closed-live.png).
- [Final programme accounting](screenshots/payout-safety-organizer-final-accounting-live.png).
- [Independent Provider A console](screenshots/payout-safety-provider-a-receipt-live.png), [Provider B console](screenshots/payout-safety-provider-b-receipt-live.png).

The earlier reward screenshot correctly shows a timestamped 200 CKB observation taken before payout; the later remaining-funds screenshot refreshes it to 201 CKB after payout and purchase. Historical balances are not synthesized from reward totals.

### Trust boundary and remaining defects

This external account has separate native node/CKB keys and channel state. The test owner operates it outside Twillby's application process. Both providers are separate destinations with their own nodes/databases/receipts, operated by this team. These are not partner or third-party adoption claims. Control proof establishes access to the destination signing authority; it does not establish legal ownership, exclusive hardware possession or protection from a compromised native wallet operator.

All native RPCs remain private loopback infrastructure under the same trusted machine operator. The observer makes read-only calls, but its native endpoint does not enforce a distinct read-only credential in this fixture. The connector's cap does not constrain the machine operator's underlying native administrative RPC authority. This is not public/production self-custody qualification. Recovery beyond this cooperative exit, off-device backup, unilateral/watchtower settlement, general wallet interoperability and browser signer receiving remain unqualified.

The connector and live launcher currently pin one member account, one secondary service, a 2 CKB maximum receiving invoice and one 1 CKB purchase session. The qualified account is now intentionally closed; do not reopen or recycle it to replay this journey. Account replacement/reprovisioning and session-cap renewal need explicit product policies. Payout-enabled configuration is not a promise that its now-closed route remains available.

The new economy DB and retained fallback DB share the operator's physical treasury. Atomic reservations are enforced within each product DB, not across databases. No concurrent live writes were used during qualification. Consolidate treasury accounting or enforce a single writer per physical route before public use.

The old expired browser payment and its TLC remain untouched; no historical hash or preimage was replayed. Devnet LSP token expiry was diagnosed, and the user explicitly authorized renewing only those access tokens with the existing signing key and identical permissions. New expiry is 2026-12-06 22:27:06 UTC. No password, signer identity, channel or database was replaced. Pudge force-close recovery and its original failed payment remain unresolved and were not mutated.

Metered sessions, conditional settlement, public-testnet/hosted deployment, production identity delivery/recovery and a real community pilot remain open. Current competitive assessment: **NOT WINNER-COMPETITIVE yet**, despite completing this meaningful integrated checkpoint.

### Exact next engineering opportunities

1. Complete the original browser-owned receive path on a fresh isolated identity, using the restored read-only LSP access to inspect peer/delivery state. Preserve the expired original hash and all signer stores; do not release its preimage.
2. Generalize external account/session connection beyond fixed devnet fixtures, enforce node RPC capabilities and recovery ownership, and unify treasury accounting before hosting.
3. Implement bounded metered service units and conditional hold settlement on a useful reviewed service, with independent provider delivery and outcome authority.
4. Establish a compatible independently hosted RC2 public-testnet topology, protected public application deployment and operational recovery; no mainnet RC2 funds and no paid purchase without authorization.
5. Reconcile Pudge/old browser recovery separately, then run a real community pilot and improve capital efficiency and service depth.
