# Relay external tester release

[Relay API sandbox](https://twillby-relay.getmatterkeep.com/) takes the customer from an initial API authorization failure to sponsored help in Twillby and back to the original setup task. Share one private tester code per person from the protected local access file. Each code maps to one request key and one allowance capped at 300,000 test CKB shannons. Code holders should create their own Twillby accounts.

## Tester task

1. Open Relay and try the sample API request. Record what happens.
2. Enter your tester code and request sponsored help. Accept the invitation in Twillby. Create a problem using the sample 401 and a short description of what you tried.
3. Choose the sponsored Workshop Planner kit from the campaign. Keep the problem attached to the purchase. Wait for the receipt before opening another request.
4. Use **Return to your product** on the invitation page or return to your Relay tab. Retry the sample API request using the sandbox documentation. Record the result, where you needed guidance, and whether the paid assistance and return status were clear.

Use the sample data in Relay. It needs no real production API key. If a payment is pending, retain the original agreement link for reconciliation.

## Recorded public qualification

The release browser started on Relay, saw the sandbox 401, entered its assigned code, accepted the resulting invitation using a fresh account, and opened blocker `40277f35-c515-4193-9350-354f39e0a4e8`. A sponsored resource purchase was authorized through the API from that browser session and settled for 150,000 shannons with zero routing fee. The native sender reported Success and the provider reported Paid for `0xfbf9e1ed265a48ec66768248a0a484c46d348741308a9ce46d7abd2bedc5d329`. The customer clicked the Twillby return link, Relay showed delivered assistance, and the original sample endpoint returned HTTP 200. This run used an operator-driven browser. External customers are pending.

Migration 039 was applied after a protected dump was restored to an isolated ledger. The previous qualified app and tunnel configurations remain recoverable. The named tunnel now uses `twillby-named-tunnel-release.yml` and forwards Relay to loopback 18964. Restart Relay with the protected `relay-sponsor.private.json` from the deployed release directory. Retain the cookie key and integration credential across restarts so tester sessions and request keys remain usable. Check the Relay health path and Twillby readiness after restarting. The earlier payment ending in `49ca` still reports Inflight.
