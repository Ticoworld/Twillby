# TW-WO-004 initial payout safety checkpoint — 2026-12-06

Status: PARTIAL. The complete earn-and-spend acceptance checkpoint has not been reached.

Baseline main HEAD 528a189af9f8f7556abdc5232f0835c3e8842a66 was clean. Windows identity is desktop-gu1iuqo\timot. WSL identity probe did not return; do not claim it verified. Existing expected loopback listeners were present. The protected inspect-qualification wrapper successfully decrypted database access without exposing credentials and confirmed retained qualification: delivered order 1, provider paid order 1, allocation 1000000000, spent 100000000, reserved/task_reserved 0. No retained qualification migration or payment was executed, and no existing service was stopped or restarted.

Fixed two TypeScript errors in final wiring (network-code literal inference and untyped test TLC array). Fixed reward preparation's idempotent replay ownership gap: the reward must belong to the authenticated member before any existing attempt is returned. Added cross-member replay and reconciliation denial assertions. Corrected adapter test authorization expiry: its prior bound was shorter than the invoice's decoded expiry and appropriately failed closed.

Validation: product build passed; unit 26/26; full protected PostgreSQL suite passed (reservation 1, API 1, simulated e2e 1, provider 1, task 1, reward 1, payment engine 3, auth migration/login 1). All SQL tests used integration databases. Added focused reward-test wrapper. Extended reward integration starts/stops the real pg-boss worker and restarts it with a retained ambiguous attempt; stored hash status settles once without redispatch. Focused test passed 1/1 in 4562 ms. This uses mock payment RPC outcomes, not real Fiber settlement or abrupt process-death qualification.

No new financial receipt, product screenshot, account ownership proof or live payout exists. No new dependency adopted. Existing Fiber/pg-boss reuse decisions stand. API reward route authorization was inspected, but payout-enabled HTTP qualification remains open.

Next: qualify payout-enabled HTTP routes; test abrupt worker death and interrupted dispatch; complete cryptographic account ownership/readiness and independently verified receipt; qualify browser receive on isolated fresh state without replaying historical hashes; then reward, independent purchase and safe withdrawal. Prior Pudge close output and expired browser payment remain unresolved and untouched. Metering, conditional settlement, public-testnet topology and hosted deployment remain open.
