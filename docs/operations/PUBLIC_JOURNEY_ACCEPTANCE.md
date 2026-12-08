# Public journey acceptance

The integrated financial baseline is commit `7a89a10`. It verified real
Pudge settlement with a qualification profile. Use a fresh participant
profile and the public Twillby, wallet and Planner origins for the next
run. Use the published sponsored programme for participation before wallet
setup.

Give each participant an invitation to the same community and a concrete
task. Ask them to write a 30-minute workshop agenda with a learning goal,
timeboxes and an asynchronous way to contribute. A separate organizer
checks the agenda and approves the disclosed 0.02 CKB testnet reward.
Choose the Planner kit for the personal purchase.

The public app needs the admitted reward programme route, and the public
wallet broker needs an enrollment-specific funding approval. For this
test, approve one verified member-controlled Pudge lock per participant.
The existing funding terms are 100 CKB from the member plus its verified
opening fee and 200 CKB from the LSP plus its verified opening fee. Keep
the existing signing review and owner-authorized submission in the test.
The earlier local signer and alternate broker are qualification tools.
Standard extension signing for this exact transaction still needs a
supported public path.

Record the time of each event during the same run.

| Interval | Start | End |
| --- | --- | --- |
| Onboarding | Invitation opened | First sponsored service accessible |
| Activation | Member chooses activation | Channel ready and exit verified |
| Opening recovery | Page interrupted after acknowledged opening | Same opening recovered |
| Reward | Member requests approved payout | Receiver Paid and ledger paid |
| Personal purchase | Member confirms exact purchase | Provider Paid and ledger settled |
| Delivery | Payment settled | Kit visible on Planner |
| Withdrawal | Close requested | Exact member output independently verified |
| Reactivation | Member retires the verified closure | Generation two ready |

Record wall time and separate participant decision time. The candidate
exposes browser performance measures named `twillby.wallet.approval`
and `twillby.planner.delivery`. Keep transaction approvals and recovery
prompts in the public UI during this run. Keep any failure on its original
intent and record its state before another action.

The local Chrome smoke run returned HTTP 200 for all three origins.
Time to DOM interactive was 1,351 ms for Twillby, 1,295 ms for the wallet,
and 1,303 ms for Planner. These were single navigation observations.
The earlier harness-assisted reward took 36.5 seconds through canonical
reconciliation. The full public timings and independent participant
results are still pending.

The retained older wallet transfer remains Inflight on the sender.
Its receiver invoice is Cancelled, and the wallet shows a RemoteAnnounced
TLC with zero spendable balance. Keep that transfer in reconciliation
with its original hash. The two funded profiles and the dedicated
commerce route remain available under their existing controls.
