# Relay external tester release

The [Relay sandbox](https://twillby-relay.getmatterkeep.com/) demonstrates reliable inventory sync. The replay can be tried anonymously. A private one-use tester code opens sponsored assistance. Share codes individually from the protected operator record.

## Current tester task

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

Migration 039 was applied after a protected dump was restored to an isolated ledger. The previous qualified app and tunnel configurations remain recoverable. The named tunnel now uses `twillby-named-tunnel-release.yml` and forwards Relay to loopback 18964. Restart Relay with the protected `relay-sponsor.private.json` from the deployed release directory. Retain the cookie key and integration credential across restarts so tester sessions and request keys remain usable. Check the Relay health path and Twillby readiness after restarting. The earlier payment ending in `49ca` still reports Inflight.
