# How Twillby uses Fiber

Twillby lets a business pay an expert for helping a customer. In the sponsored flow, the business’s treasury pays the expert’s Fiber invoice on Pudge, the Nervos CKB testnet. The customer needs no wallet. Twillby checks the approved service, authorizes a maximum spend and tracks the result. Test funds have no monetary value.

| Service | What moves over Fiber and when |
| --- | --- |
| Guide | One payment for the guide. Twillby checks payment and delivery before it records the purchase as complete. |
| Live session | The session records eligible connected time. The public Relay demonstration used one small payment per completed half-minute. Twillby stops authorizing new payments when the session ends or hits its spending cap. |
| Product-verified review | The treasury pays a hold invoice. The payment stays pending while the expert delivers the review. Relay verifies the repair through its own replay and reports the outcome. Twillby authorizes release when the agreed check passes within the window. If the review is cancelled or expires, Twillby reconciles the original hold before releasing the reserved budget. |

```mermaid
flowchart LR
    A["Sponsor approves help and a spending cap"] --> B["Twillby tracks delivery, time or verification"]
    B --> C["Sponsor treasury pays the expert's Fiber invoice"]
    C --> D["Expert receives funds in their Fiber channel"]
    C --> E["Twillby records the payment status and receipt"]
```

CKB records channel funding and closure on-chain. Repeated Fiber payments update channel balances off-chain, so each paid half-minute avoids a separate L1 transaction and confirmation. Twillby stores access, spending limits, verification and receipts in PostgreSQL. A Fiber payment hash identifies an off-chain payment in sender and receiver records. Channel funding and closing hashes identify CKB transactions that can be looked up on the explorer. [Fiber payment channels](https://www.fiber.world/docs) · [Verified-review contract](architecture/PRODUCT_VERIFIED_REVIEW.md)

## Pudge evidence

The evidence page records these public, operator-run observations. Each of the three published hashes below was recorded with sender success and the expert’s invoice marked paid. [Payment evidence](https://twillby.getmatterkeep.com/?evidence)

| Date | Observed payment | Fiber payment hash |
| --- | --- | --- |
| 11 Dec 2026 | Relay inventory guide, 100,000 shannons (0.001 CKB) | `0xf06244bdcad69dfa0bc4e106fe0803d7959a62ac823f715dd1b6a223df92ffee` |
| 11 Dec 2026 | One metered payment for a public SUSD practice session | `0x20cbf024eab908d6f09f95d7d5b6338aed4e0b2db3b31b3b532009052907fc9a` |
| 11 Dec 2026 | One held payment for a public SUSD practice review, released after acceptance | `0xfb20f5ee69d70905dfd1d1b2dd3e92dd4008896133d0f0e06c23097acf3a93f4` |

On 17 December, the operators observed an expert receive 0.002 CKB once after Relay verified the repair. In a separate live session, four half-minute payments completed in about three seconds each and stopped at the cap. A customer also rejoined another session after about 20 seconds without being charged for time away. These observations are published without payment hashes. [17 December observations](TESTING_GUIDE.md#observed-on-17-december-2026)
