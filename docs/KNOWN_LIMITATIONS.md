# Known limitations

- Twillby runs on testnet. The funds have no monetary value. Mainnet and production custody are outside this release.
- Expert onboarding requires the team to admit a Fiber testnet payout node. The business then approves individual services.
- The founder site runs an older build. Use the main site for the current product. The founder walkthrough remains a separate environment.
- The acceptance handoff records a pre-existing `e2e-simulated` failure, `sends 0 !== 1`, on both `559b894` and the handoff revision.
- Main-site product verification and payment were observed on 17 December. Relay verified the review and the expert received 0.002 CKB once. The acceptance report also records live business onboarding and sponsored guide delivery.
- A sponsored live session was run on the main site on 17 December. Each paid half-minute settled in about 3 seconds, and the session stopped at the time the customer chose. The customer closed the tab mid-call, came back 20 seconds later, pressed Rejoin and continued. Nothing was charged while they were away. Cancellation, expiry, rewards and external checkout rehearsals still need separate live verification. The sample tour uses fixtures, and the local stack simulates Fiber transport and media.
- No independent user validation was recorded in the acceptance review.
