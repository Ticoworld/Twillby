# Asset-aware commerce

## Native qualification on Pudge

Two fresh signers running Fiber v0.11.0-rc2 (b6f722f) reported Pudge genesis 0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606. Sapa USD is a Pudge xUDT with eight decimals and zero mainnet value. Its exact script uses code hash 0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb, hash type type, and args 0x6ff0537e5c2510e58ecf8c82766d42e8ff281c993a90189b85178ba6ee19cdc000000000. Pudge returned the advertised code dependency 0xbf6fb538763efec2a70a6a3dcb7242787087e1030c4e7d86585bc63a9d337f5f at index zero as live, with the whitelist Type ID args 0x44ec8b96663e06cc94c8c468a4d46d7d9af69eaf418f6390c9f11bb763dda0ae. Both nodes loaded the issuer whitelist. [Metadata](https://susd.truthixify.dev/api/token.json) · [Whitelist](https://susd.truthixify.dev/config/fiber-udt.yml)

The issuer advertised a live inbound facility for 500 SUSD, requiring a publicly reachable peer multiaddr. Qualification used a direct channel between loopback peers. [Issuer configuration](https://susd.truthixify.dev/api/config) · [Inbound request](https://susd.truthixify.dev/hub)

Both legitimate faucet claims produced committed exact-type cells with 500 SUSD and 150 CKB each. The initial channel funding failed with the faucet-cell capacity alone. Separate public Pudge CKB faucet funds allowed channel 0x0618e27ef976395af218461bd6d20e56539d0070f37bc2f3a63ad0e4e7fe8cd9 to reach ChannelReady on both peers. The committed funding output contained 10 SUSD and 370 CKB. The provider started with zero channel principal and funded the reverse payment from incoming proceeds. [Merchant faucet](https://pudge.explorer.nervos.org/transaction/0xb0ac445b43904fbde97b0b10fbd0f8b5b4aca96e6cc2fcba27b904b088094ef5) · [Provider faucet](https://pudge.explorer.nervos.org/transaction/0x78f62f7ce5cab14710e593de9b9ce6d8a61bdca4f9be8bf2f6c1ac442a13eb65) · [Funding transaction](https://pudge.explorer.nervos.org/transaction/0xe8e0a8761eba97db69834be4868b2ddf1e76487c446a30d9a3f45e08bde73f57)

| Native operation | Payment hash | Sender / receiver result | Merchant / provider final SUSD |
| --- | --- | --- | --- |
| 2 SUSD to provider | 0xa3256f2afae03394afb3b4efeda3aadbf6da527552c5a42e30f11ade62f5411c | Success / Paid | 8 / 2 |
| 0.5 SUSD to merchant | 0x0be8ebbfb8a718b8c8ccaaba15cbc22e8ffd706e3f471608f136af14c996a566 | Success / Paid | 8.5 / 1.5 |
| Accept 0.75 SUSD hold | 0xe0916468906f8d89aed986b0a5181e2f11f0dc10d71dab84b955e84a6153f116 | Success / Paid | 7.75 / 2.25 |
| Cancel 0.25 SUSD hold | 0x1070fc46e59f0a722c83d9c4779b81eaa71cd84d5eb6c356bd8055250b801ce1 | Failed / Cancelled, both removals acknowledged | 7.75 / 2.25 |

Both hold cases showed Inflight, Received and a pending TLC before the explicit decision. Paid direct routes reported zero routing fees. The native invoice used currency Fibt and a serialized Molecule Script in udt_script. The route builder took the structured type script. The hub route, fee-bearing routes and natural expiry are unqualified. [Fiber invoice RPC](https://www.fiber.world/docs/api-reference/payments/invoice) · [Fiber channel RPC](https://www.fiber.world/docs/api-reference/channels/channel)


## First product slice

A merchant funds a programme in one asset and issues an existing merchant pass. An organizer confirms qualifying activity with a unique reference. Threshold completion grants the existing sponsored allowance once. A returning customer consents to redeem that allowance for a fixed-price resource from a separately enrolled provider. Verify the provider invoice and independent receipt, then reconcile the same payment hash, programme expenditure and provider earnings. Keep personal spending, public trial and CKB grants on the existing CKB paths.

## Asset and amount invariants

- Identify an asset by genesis and either an explicit native discriminator or the exact canonical Molecule Script. Treat symbol, decimals, deployment classification and approved dependency policy as metadata. Require exactly one matching UDT invoice attribute or no UDT attribute for CKB. Check network prefix, destination, amount, hash and expiry independently.
- Use unsigned u128 base units at the native boundary, bounded PostgreSQL numeric with integral values in storage, bigint in TypeScript and decimal strings in the API. Enforce one immutable programme asset across treasury, cycle, allowance, offer, agreement, payment and receipt. Carry explicit asset identity through provider capabilities and earnings.
- Track token-wallet balance, token-channel outbound liquidity, CKB collateral and CKB transaction fees separately. Record routing fee denomination and cap explicitly. Initial UDT routes must go directly to the authorized provider and charge zero routing fees. Require additional evidence before enabling a fee-bearing route.
- Retain the original signer, asset, reference and payment hash in durable dispatch claims. Keep ambiguous reservations until status-only reconciliation determines the outcome. Check receiver evidence and pending TLC resolution before releasing a failed authorization. Preserve the historical 49ca identity.

## Implementation order

1. Add an asset registry and additive storage for asset IDs and base-unit amounts. Migration 012 and physical treasury lookup bind physical identity to CKB. Extend to registered assets while preserving historical identities and checksums. Migration 017, later commerce tables and the independent provider database store bigint shannon amounts. Add explicit base-unit fields and keep compatibility reads and writes for CKB until the cutover is verified. Test on a scratch copy.
2. Extend treasury.ts, native-treasury.ts and treasury-gateway.ts together. Version the signed payment authorization and durable claim payload. Parse the exact Molecule Script in native invoices, filter channel and capacity discovery by exact asset, and pass the script to invoice and route RPCs. Extend commercial-provider-service.ts and its independent DB to bind both charge and receipt to the declared asset.
3. Thread the programme asset through commerce-engine.ts offer eligibility, consent, authorization, reservation, finalization and earnings. Reuse existing sponsored resource fulfillment and independent delivery verification. Prevent cross-asset use at storage and service boundaries before any reservation or dispatch.
4. Extend physical treasury and programme funding admission, activation permissions, incentive-cycles.ts and migrations 038 and 043–045 for asset-specific allowances and commitments. Reuse merchant passes, activity reference deduplication, award uniqueness and deadline controls. Verify physical outbound liquidity for supported offer destinations. Preserve atomic award and spend accounting under existing locks.
5. Qualify on a disposable Twillby deployment with a fresh programme, independently enrolled provider and a single resource. Verify concurrent duplicate confirmation, wrong-asset offer/invoice/receipt rejection, expiry and programme closure, lost acknowledgement followed by restart reconciliation and complete before/after balances. Run CKB merchant, checkout, review and reconciliation regressions before merge.

The first production code milestone is asset identity and an exact-asset authorization contract against scratch storage. The ledger migration, treasury/provider compatibility and product-level Pudge qualification are the primary implementation work. Native qualification introduced no Twillby ledger or schema changes.

## Browser-initiated CKB recovery

On public build cecc0d2, a Chromium rehearsal authenticated as the enrolled test provider and used the owner connector to request cooperative close for a newly opened spare channel. A subsequent browser session independently verified the committed live output to the same registered funding key. The receipt reported 24,999,999,472 shannons returned and a 528 shannon transaction fee. The first browser run initiated closure and timed out before receipt verification. The second run verified the same transaction without another close request. [Pudge closure transaction](https://pudge.explorer.nervos.org/transaction/0x13f51c5fef43ced7caf340658c4f818a517dc3d3429f9e75ee90606b1a56d9f7)

## Independent route provisioning

Twillby already uses Fiber external funding for browser-wallet channels. Fiber constructs an unsigned funding transaction from the owner's funding lock. The owner signs the frozen transaction and receives the channel's closing balance at the specified shutdown lock. The existing connector verifies the transaction identity before accepting a submitted signature. Reusing these steps would give a treasury applicant a guided path from signer verification to funded channel without asking an engineer to construct or submit the transaction. [Fiber external funding RPC](https://www.fiber.world/docs/api-reference/channels/channel)

The first self-service path should use a configured Pudge peer and exact asset. An operator approves the peer, asset, maximum exposure and any platform collateral contribution. The provisioning service can then correlate a request with the verified owner, record the original funding transaction before submission, and observe the committed channel on both peers. It should activate the route only after the ledger binding, payout destination and usable balance are independently observed. Provider settlement also requires an approved transport and a fresh exact-asset proof tied to the receiving signer. Provisioning an arbitrary user-supplied transport endpoint remains outside this workflow.

A funded purchase route and a routable channel have different requirements. A private one-way channel can support direct payments with one-sided funding. Fee-bearing forwarding needs public bidirectional channels, compatible token scripts on every hop and outbound liquidity at the relay. Native TLC expiry also uses a separate clock from invoice expiry. The retained Pudge runtime requires at least 9,600,000 ms of final TLC delta. The natural-expiry observer separates one-time dispatch from repeated observation by hash. [Fiber routing](https://www.fiber.world/docs/concept/routing/multi-hop) · [Invoice timings](https://www.fiber.world/docs/concept/payments/invoice-guide)
