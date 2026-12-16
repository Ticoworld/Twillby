# Judge path

Open the [Relay sandbox](https://twillby-relay.getmatterkeep.com/) in a fresh browser profile. Use the private invitation and scoped expert account supplied with the submission. The customer needs no account or wallet for sponsored Relay help. The campaign needs a funded testnet allowance and an available expert.

1. Enter the invitation code in Relay. Select **Replay and verify**. The initial inventory policy fails several checks.
2. Select **Open sponsored expert help in Twillby**. The case carries the failing replay context. The customer pays 0 CKB.
3. Select **Request** and **Send to the expert**.
4. In a second browser profile, sign in with the expert account. In **Expert desk**, select **Open and deliver**, accept the terms and publish the review.
5. Return to the customer profile. Copy the delivered configuration into Relay and select **Replay and verify**.
6. Confirm the verified outcome and settled status. The sponsor can see spend and verification under **Business → Outcomes**.

A failing replay leaves the review unpaid. Cancellation also leaves the expert unpaid, so use a separate authorized test case for that path.

The [public sample tour](https://twillby.getmatterkeep.com/) can be opened without credentials. The [evidence page](https://twillby.getmatterkeep.com/?evidence) and [receipt download](https://twillby.getmatterkeep.com/assets/qualification-evidence.json) are public. The [local simulated sandbox](../README.md#run-locally) is available for independent inspection.

[Receive-ready staging](https://twillby-receive-staging.getmatterkeep.com/) is a separate browser-wallet demonstration. It uses a separately supplied staging invitation, an isolated browser wallet, Pudge faucet funds and a funded Fiber channel. See the [staging record](operations/TW-WO-022-STAGING.md).
