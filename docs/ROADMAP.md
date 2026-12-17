# Twillby roadmap

Twillby has operator-run evidence for sponsored help on Pudge testnet, including a guide, metered sessions and a Relay review paid after product verification. Start from the [testing guide](TESTING_GUIDE.md) and [known limitations](KNOWN_LIMITATIONS.md).

## 1. Pilot one verifiable onboarding step

Recruit a software business with a setup step its product can check, such as a webhook replay or a first successful API request. Keep the initial pilot free to join. On testnet, use test funds. In a future real-money pilot, the business would fund the expert’s pay and agree to a per-case cap while the customer receives sponsored help.

Record the number of eligible onboarding attempts, how many customers get stuck, how many accept help, and how many reach the verified result. Track time to resolution, support effort, payment and fees per verified result, and whether the business funds another campaign. Treat the Relay results as engineering evidence.

## 2. Extend sponsor and expert onboarding

Use Relay’s scoped handoff and product verification as the integration reference. Trial a second product with a different setup step and verify that retries preserve the original case and payment. Document the business’s budget setup, expert approval and cancellation path. Reduce manual expert admission after confirming signers can receive funds and recover their accounts. Keep a guide available for cases that do not need a live expert.

## 3. Qualify the payment path for mainnet

Rehearse cancellation, expiry, failed delivery, depleted budgets, rejoin and external checkout on Pudge. Confirm that each stopped or interrupted payment remains traceable under its original hash and that reconciled holds release unused budget. Qualify treasury custody, key rotation, channel liquidity, on-chain recovery and the independent verifier release path. Establish operating and review procedures, then assess a limited mainnet pilot with predefined funding limits. [Open risks](security/OPEN_RISKS.md) · [Verified review contract](architecture/PRODUCT_VERIFIED_REVIEW.md)

## Commercial hypotheses to test

- A sponsor will pay to recover a customer when it can verify the result and bound the cost.
- Once real-money operation is qualified, test a disclosed fee on completed, paid services. An illustrative model is $10 to the expert plus $1 to Twillby. Pilot results would inform the price, and the ledger would record the expert’s pay and Twillby’s fee separately.
- A business subscription could suit sponsors that run repeated campaigns and value spend reporting. Compare sponsor renewal and cost per verified result against the per-service model before choosing pricing.
