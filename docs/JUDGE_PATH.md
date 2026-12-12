# Judge and external tester path

The shortest path uses the real product, with no separate demo mode.

1. Open the Relay sandbox (the sample sponsor product) and enter the invitation code. The code is given with the submission, never published.
2. Press **Replay and verify**. The broken inventory consumer fails several checks.
3. Press **Open sponsored expert help in Twillby**. You pay 0 CKB. The replay failures and your configuration are sent to the expert as context.
4. Press **Request**, then **Send to the expert**.
5. In a second browser profile sign in as the expert, open **Expert desk**, **Open and deliver**, accept the terms and publish the review.
6. Back in the first tab the delivery appears on its own. Copy the configuration into Relay and press **Replay and verify**.
7. Relay verifies the result and the status line changes to a settled payment without refreshing. The business sees the verified outcome and spend under **Business**, **Outcomes**.

Failure path: submit a configuration that fails and the review stays unpaid. Cancel path: press **Cancel the review** after delivery and nothing is paid.

Without the invitation code, the public sample tour on the landing page shows the same story with sample data and no sign-in.
Reproduce locally with `apps/twillby/test/real-api-cutover.mjs`, `relay-cutover.mjs` and `ui-cutover-journey.mjs` (simulated payment network).
