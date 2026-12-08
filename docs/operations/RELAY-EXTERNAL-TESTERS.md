# Relay external tester release

[Relay API sandbox](https://twillby-relay.getmatterkeep.com/) takes the customer from an initial API authorization failure to sponsored help in Twillby and back to the original setup task. Share one private tester code per person from the protected local access file. Each code maps to one request key and one allowance capped at 300,000 test CKB shannons. Code holders should create their own Twillby accounts.

## Tester task

1. Open Relay and try the sample API request. Record what happens.
2. Enter your tester code and request sponsored help. Accept the invitation in Twillby. Create a problem using the sample 401 and a short description of what you tried.
3. Choose the sponsored Workshop Planner kit from the campaign. Keep the problem attached to the purchase. Wait for the receipt before opening another request.
4. Use **Return to your product** from the Twillby receipt. Retry the sample API request using the sandbox documentation. Record the result, where you needed guidance, and whether the paid assistance and return status were clear.

Use the sample data in Relay. It needs no real production API key. If a payment is pending, retain the original agreement link for reconciliation.

## Recorded public qualification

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
