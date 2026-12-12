# Relay external tester release

The [Relay sandbox](https://twillby-relay.getmatterkeep.com/) demonstrates reliable inventory sync. The replay can be tried anonymously. A private one-use tester code opens sponsored assistance. Share codes individually from the protected operator record.

## Current public guest journey

Open Relay and use **Start the free sponsored trial** when capacity is available. Follow the link to the scoped Twillby help page, open the recovery guide, then return to Relay and replay the corrected consumer policy. This public CKB testnet journey requires neither Twillby registration nor a wallet. Private passes can target other paths. Ask the operator which pass was issued before using the historical instructions below.

## Historical account-based tester task

1. Replay the initial inventory policy. Look for repeated writes, an older update replacing a newer one, and the unrelated metadata event.
2. Enter your tester code and request sponsored help. Accept the invitation while signed into your own Twillby account. Open **Inventory webhook replay review** and keep it attached to the imported blocker.
3. Submit your proposed policy and review the expert's verification steps. Accept the delivery when satisfied. If a payment is pending, retain the original agreement link.
4. Click **Return to your product**, configure the consumer and replay again. Relay checks final inventory, writes and how each unusual delivery was handled. Look for verified activation, elapsed time and reconciled sponsor expenditure.

[Use the developer guide to integrate a separate sandbox](https://twillby.getmatterkeep.com/sponsor-integration.md).

## Inventory replay qualification

The public app, ingress and Relay serve `7a10e2b63f781e86bb174839b765801fb3c35f0c`. Claude's published frontend at `111f032` is included. Migration 040 ran against a protected copy of the retained ledger before it was applied to the public database. The prior release and its Relay configuration remain available for rollback.

The operator-run public test started with a deliberately failing replay and used a fresh customer with no payment account. The Review entered a hold on agreement `47ae99b7-8ece-48f6-8dda-cb9d7c027f6f`. Following expert delivery and customer acceptance, the Fiber sender reported Success and the provider invoice reported Paid for `0x69ea3ec8980befde88bf0e3befb0d4c4c55ce94c5fd16ab4c41e05e0fe7cc91c`. The reconciled cost was 200,000 shannons including a zero fee, with zero reserved.

The milestone remained pending after settlement. A successful Relay replay recorded the observation 22 seconds after the request. Replaying again preserved the timestamp and count. The case showed one verified milestone at 200,000 shannons, with both customer and sponsor resolution still unset. Chromium followed the actual Twillby return link and displayed the verified result. Browser-origin milestone reporting was rejected. An independent human tester has yet to run this release.

## Earlier authorization exercise and conditional Review qualification

The release browser started on Relay, saw the sandbox 401, entered its assigned code, accepted the resulting invitation using a fresh account, and opened blocker `40277f35-c515-4193-9350-354f39e0a4e8`. A sponsored resource purchase was authorized through the API from that browser session and settled for 150,000 shannons with zero routing fee. The native sender reported Success and the provider reported Paid for `0xfbf9e1ed265a48ec66768248a0a484c46d348741308a9ce46d7abd2bedc5d329`. The customer clicked the Twillby return link, Relay showed delivered assistance, and the original sample endpoint returned HTTP 200. This run used an operator-driven browser. External customers are pending.

A second operator-driven run completed the exposed customer UI, including choosing the sponsored kit on the invitation screen, filing the blocker during checkout, buying it through the browser, and returning from the receipt. The purchase settled for 150,000 shannons with zero fee under `0x234e951803a7369e174092d690dac021fa2111eb3de5839abad6f05f56560bbc`. Relay showed delivered assistance and the sample endpoint returned HTTP 200. Four unused tester codes remain available.

## Conditional Reviews on public Pudge

Both qualification purchases entered a native hold with sender Inflight, provider Received, and 210,000 shannons reserved. The held reservation included the maximum fee.

| Scenario | Observed terminal result | Allowance |
| --- | --- | --- |
| Customer accepts the delivered review | Sender Success, provider Paid, 200,000 shannons settled, fee zero. Hash `0xf15c19667805484768f040eadc95d1e31785e35907499ea66b070184446dafb3` | 200,000 spent, 0 reserved, 300,000 remaining |
| Customer takes no action through the deadline | Provider cancellation claimed 677 ms after the deadline, sender Failed, provider Cancelled, no unresolved TLC for that hash. Hash `0x990e5848a79b0343716107c2e1740e015e9a6f37f4fe59c360937a5625bbade4` | Spend stayed 200,000, reservation returned to 0, remaining permission restored to 300,000 |

The provider recorded the timeout cancellation and the app reconciled the terminal result. The second verification read the original agreement and payment hash.

Migration 039 was applied after a protected dump was restored to an isolated ledger. The previous qualified app and tunnel configurations remain recoverable. The named tunnel now uses `twillby-named-tunnel-release.yml` and forwards Relay to loopback 18964. Restart Relay with the protected `relay-sponsor.private.json` from the deployed release directory. Retain the cookie key and integration credential across restarts so tester sessions and request keys remain usable. Check the Relay health path and Twillby readiness after restarting. The earlier payment ending in `19ca` still reports Inflight.

## December 9 integrated public release

The Twillby app, ingress and Relay serve `9ce7ccb050e75bf8c23387aa0b43031e2bc55e05`. The public app served `index-BMRxcvbD.js`. Workshop Planner and the separate wallet origin responded over HTTPS. The retained PostgreSQL ledger recovered through WAL replay after an unclean shutdown. The launcher restored the existing Fiber nodes, provider, gateways and tunnel. The app reported ready and the provider authenticated to LiveKit Cloud. Migration 040 remained the latest applied migration. Release `7a10e2b` and the earlier qualified artifacts remain available for rollback.

| Public check | Observed result |
| --- | --- |
| Live session | Independent customer and provider browser contexts joined the same LiveKit room. Each received a live remote audio track from the other using synthetic microphone input. The session finished at its cap with two paid blocks, 200,000 shannons spent, zero fee and zero reserved. Agreement `b0cfe8d0-3610-4625-a810-471f65c2e49e`. |
| Separate-origin Workshop Planner | Browser approved the sponsored kit from a verified Planner request and returned to Planner. A fresh browser check reopened the settled receipt with a fresh Planner challenge and displayed **Payment verified. Your kit is ready.** Agreement `dc5cf160-c66e-4458-858f-ee06949afc83`, 150,000 shannons spent, zero fee and zero reserved. |
| Relay and organizer reporting | Chromium reopened the existing Relay case, used the Twillby return link and displayed the verified replay and 200,000 shannons in reconciled spend. The organizer Outcomes page displayed product verification and cost per verified milestone. |
| Native reconciliation | The treasury returned Success and the provider invoice returned Paid for both session blocks and the Planner purchase. Payment hashes end in `e1ed9d73`, `537231e3` and `0b7beb47`. The app database showed zero unfinished commerce units and legacy orders after the run. Retain the separate historical `19ca` claim for status-only reconciliation. |

### Independent tester handoff

- Customer. Use a private Relay tester code and a new Twillby account. Keep the original receipt link if payment is pending. The public Planner provides a second checkout entry point for customers eligible for the kit.
- Provider. Open the [expert desk](https://twillby.getmatterkeep.com/app/provider) using an approved provider account. Arrange a time with the customer, open the host room, allow the browser to use your microphone, confirm two-way audio and compare the closed receipt with the customer.
- Founder. Open the [campaign workspace](https://twillby.getmatterkeep.com/app/organizer) using a campaign organizer account. Review Outcomes and the integration workflow. A founder connecting a separate sandbox needs a funded campaign and approved services. Follow the [integration guide](https://twillby.getmatterkeep.com/sponsor-integration.md).

The December 9 run used operator-controlled browsers. Independent customer, provider and founder testing remains pending.

## Independent tester and judge access

Give each judge one privately issued invitation. Open it, create a Twillby account, and accept sponsored access. Then open [Workshop Planner](https://twillby-planner.getmatterkeep.com/), select **Check price and funding in Twillby**, confirm the sponsor is paying, and approve. Planner will open the kit when the provider verifies settlement. If payment is pending, keep the Twillby receipt and check that purchase again.

Five passes were issued with a 160,000 shannon cap each, a single eligible kit, and six days to redeem. The dress rehearsal consumed one pass and settled 150,000 shannons with zero fees and zero reserved. Native Fiber returned Success and Paid. Agreement `bf04ec13-301d-4b70-aa51-9895c3aa09b9`, payment ending `90995ac8`. Four passes are available in the protected operator record. Each pass can fund only one kit under its allowance and expires. The shared commerce channel reported 9,998,400,000 shannons of outbound balance after the test.

Customers can also try the [Relay sandbox](https://twillby-relay.getmatterkeep.com/) with a private tester code. Providers use the [expert desk](https://twillby.getmatterkeep.com/app/provider) and a verified provider profile. Founders use the [campaign workspace](https://twillby.getmatterkeep.com/app/organizer) and the [integration guide](https://twillby.getmatterkeep.com/sponsor-integration.md). Independent founder funding needs an enrolled commerce treasury. The dedicated reward payer remains scoped to rewards.

## Host recovery

Windows logged a system-initiated power-off before the outage. On the retained Windows host, Task Scheduler checks listeners every two minutes and at the operator's sign-in. During the scheduled recovery drill Relay restarted at 09:38 WAT and served HTTPS again. GitHub Actions detected the earlier controlled outage and opened an incident. A later successful probe closed it. The external check covers Twillby auth, Relay, Planner, wallet and the boolean commerce readiness served through Relay. Use the workflow's **Run workflow** action to verify after an incident.

The workstation still has to be powered on, online and signed into the existing Windows account. Power-off recovery was not demonstrated. LiveKit credentials remained usable. The Fiber RPC credentials had expired independently. Renewal preserved every signed policy block and replaced only the expiry. Its files and the supervisor are published with the release. The current cloud authentication failed with `invalid_grant`, so the testnet deployment remains on the retained host.

The independent sponsor payment requirement is open. The current Pudge deployment has one enrolled commerce treasury. A second commerce sponsor needs a separately authorized funded route that reaches the provider. The verified rewards route is scoped to a different purpose. Keep the retained `19ca` claim in status-only reconciliation.

## Relay judge rescue

Open [Relay](https://twillby-relay.getmatterkeep.com/), run the failing inventory replay, and enter the private judge code. Request sponsored help in Twillby and accept with your own account. Open the **Inventory Webhook Recovery Guide** with sponsored funding, then use the receipt's Relay return link. Apply the guide in Relay and replay. The product shows verified activation, elapsed time and reconciled sponsor expenditure. The digital guide is delivered without waiting for a live expert. A separately issued live Review invitation remains an option for expert-led demonstrations.

Five private codes remain for distribution. The current window ends January 31, 2027 at 23:59:59 UTC. An invitation can be redeemed through that date and its allowance can be spent through February 1 at 23:59:59 UTC. Each judge can spend up to 110,000 shannons on the guide. Renewing an unused invitation preserves the original case and cap. If it lapsed, renewal rechecks campaign headroom before reinstating the commitment.

The public rehearsal used one separate pass. Agreement `060bc8e1-0b62-45d7-ae14-f9e4cb75cb04` settled 100,000 shannons with zero fee. The original hash ending `3f4c22` returned Success from the treasury and Paid from the provider. Relay recorded the milestone 29 seconds after request creation. Settlement occurred before the successful replay, and both human resolution fields remained unset. A separate unclaimed code was checked against the January 31 deadline and returned the same invitation on retry.
