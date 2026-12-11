# Sponsored activation public Pudge qualification

The public app and restricted ingress serve commit `51e8a381ec907f0a6cf60d44b5dc3e8d76479279` with app bundle `index-CPdciRIh.js`. The integrated customer UI is Claude's published `9cf4a01`. The independent wallet retains the previously qualified `0491554` release. The retained app ledger was backed up and restored to a separate database before migrations 031–038 were applied. Programme spend and reservations matched the pre-cutover snapshot. The public app role received explicit grants to the new activation relations and outcome sequence.

| Public Pudge operation | Principal | Fee | Native observation |
| --- | ---: | ---: | --- |
| Workshop Planner resource | 150,000 shannons | 0 | Sender Success and provider Paid. Hash `0xc740198ea7a4a90836cf5da330eef0b0b472e94ece786da7ed1a36357db01af5`. |
| One metered LiveKit Session unit | 100,000 shannons | 0 | Sender Success and provider Paid. Hash `0xba9e455e86d5b7531dcfa273f0842d53076e4cdd471a6a889233c409a0dc1dbf`. |

The sponsor issued a restricted invitation over the public server-to-server handoff endpoint and repeated the same request key. The endpoint returned the same invitation and expiry. A new signed-in customer redeemed it and filed a blocker. Both purchases were authorized against allowance `623420da-6a1a-4258-a09d-4745f0f6bdc7`, under blocker `19cef8e0-bd83-47c8-bd2d-7f163cdbb8a1`. The browser exercised the checkout redirect and redemption with its original secure Planner cookie. Two browser contexts joined the Session with synthetic devices. The provider observed 30,582 metered milliseconds and stopped the room at the cap.

The qualification sponsor and customer recorded separate, explicit outcome observations for the test case. The API reported 250,000 shannons of linked expenditure, one confirmed resolution, and one achieved milestone. These observations describe the qualification case.

After the initial purchase, Planner moved to `https://twillby-planner.getmatterkeep.com` on the existing named tunnel. A new challenge and cookie on that origin redeemed the original paid agreement after the app and Planner restarted. The original payment hash remained the same.

The isolated PostgreSQL and simulated Fiber suite passed 22 tests, including the independent HTTPS Planner flow, ambiguous-payment recovery, the business handoff replay, and allowance adjustments. The Pudge tests above used the retained Fiber nodes and funded commerce channel.

The public readiness endpoint confirmed both workers after the restart. The legacy transfer ending `19ca` still reported Inflight at the sender. Retain its original claims and continue status-only reconciliation. The `0491554` app and ingress artifacts, original wallet, previous Planner configuration, original named-tunnel configuration, and pre-cutover ledger snapshot remain available for recovery.

## Restart configuration

The active named connector uses protected `twillby-named-tunnel-planner.yml`. The app and Planner use `planner-named.private.json`. Keep these paired when restarting. The named Planner route points to loopback 18948. The internal gateways, provider and wallet owner coordination stay on their established loopback ports. Use the [release procedure](TW-WO-009-RELEASE.md) for credential rotation and rollback, with the candidate reconciliation worker retained for unresolved activation agreements.

The public role-specific UI at this revision follows the published activation contract. The invitation preview, verified external app label, detailed budget fields, and allowance adjustment controls are available via API for frontend adoption. The restricted ingress now replaces any incoming application client-IP header with the validated named-tunnel address for Better Auth rate limits. The existing Planner receipt was delivered again after the app and ingress restarted.
