# Known limitations

- Twillby runs on testnet. The funds have no monetary value. Mainnet and production custody are outside this release.
- Expert onboarding requires the team to admit a Fiber testnet payout node. The business then approves individual services.
- The invite-only Relay demo runs an older build. Use the main site for the current product. The invite-only Relay demo remains a separate environment.
- The simulated checkout requires a separate provider database with `provider_001.sql` applied. With that schema installed, the test passed against a fresh disposable PostgreSQL pair on 17 December.
- Main-site product verification and payment were observed on 17 December. Relay verified the review and the expert received 0.002 CKB once. The acceptance report also records live business onboarding and sponsored guide delivery.
- A sponsored live session was run on the main site on 17 December. Each paid half-minute settled in about 3 seconds, and the session stopped at the time the customer chose. The customer closed the tab mid-call, came back 20 seconds later, pressed Rejoin and continued. Nothing was charged while they were away. On 17 December a requested review was cancelled and another expired without a reply: in both cases the sponsor’s hold was released and nothing was paid. Reward payouts (7 and 8 December) and Webhook Delivery Inspector checkouts (8 to 10 December) were run earlier and not repeated after the latest release. The sample tour uses fixtures, and the local stack simulates Fiber transport and media.
- No independent user validation was recorded in the acceptance review.
- Password reset does not send email automatically. An operator must copy the one-time link from **Operator → Password resets** and send it. Each link works once and expires after one hour.
