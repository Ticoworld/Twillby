# Asset-aware commerce qualification

The isolated Twillby product ledger settled a merchant-funded 0.1 SUSD benefit through an independent receiving signer on Pudge. SUSD is a test asset with zero mainnet monetary value. The canonical public release and ledger were outside this qualification.

Programme 3d13dc6f-0815-4c00-9e79-f881aca284e3 published a fixed-price training resource and a two-activity merchant benefit. An exact concurrent confirmation produced one counted activity and one duplicate. The customer exchanged the scoped handoff once, and concurrent checkout requests using the same key returned one agreement b276cead-9755-4aca-b621-e7a0ea0b2c97. The harness deliberately interrupted acknowledgement and exposed Inflight to the first worker instance. A reconstructed treasury adapter reconciled the original dispatch claim for unit 46a48d96-962b-41f0-b575-7258879359c8. No second send was issued.

| Evidence | Result |
| --- | --- |
| Asset ID | udt:e4dde18b9750f39605ec090305755de1ed087bec62c746c1277f573a83e545c0 |
| Native payment hash | 0x91d30bc97b8deb2c04f769ef18fba552ae1816fff144e0a72a31925a034de720 |
| Native sender and independent invoice | Success / Paid |
| Merchant channel units | 765,000,000 to 755,000,000 |
| Provider channel units | 235,000,000 to 245,000,000 |
| Programme and allowance | 10,000,000 units spent, zero reserved |
| Award and redemption | One unlocked, one redeemed |
| Operator settlement | The exact asset group included the receipt principal and zero routing fee |

This automated test called the product service functions against separate application and provider PostgreSQL databases. It seeded operator-admitted treasury and verified provider fixtures, used scoped product authorization and durable claims, and used real RPC for invoice, channel, payment and receipt verification. It reconstructed the payment adapter within the harness. Full process restart, deployed gateway and browser qualification are separate checks. [Reproduction harness](../../apps/twillby/test/qualify-asset-benefit-pudge.mjs)

## Integrated CKB review

Claude's 5700f2f is included in the fallback candidate at b41df9e. Public build cecc0d2 remains the qualified deployment. The browser-initiated cooperative recovery transaction and second-session receipt verification are recorded in CURRENT_STATE.md.

The local frontend review backend on port 18963 applied 047 on top of 46 existing migrations. The consolidated candidate passed 76 unit tests and 15 PostgreSQL commerce and incentive tests. The CKB browser pass list, organizer confirmation and replay passed. Closing one unused simulated cycle released 60 CKB of programme headroom. A browser then published a new cycle and unlocked a 1.6 CKB benefit. The 5 CKB guide correctly remained unavailable for that award. A second Chromium run published a 5.1 CKB award, verified duplicate confirmation, redeemed the guide with simulated settlement and verified the organizer pass list. Approximately 39.9 CKB of simulated programme headroom remained.

This candidate still needs the combined CKB and SUSD browser review environment and deployed gateway restart qualification. The SUSD scratch exercise used a pinned zero-fee route and the current programme ledger's signed bigint range. The retained public CKB ledger, services and historical payment declarations were outside the change set.

## Combined browser and gateway review

Claude's 0bda865 interface is integrated on codex/asset-aware-commerce. The loopback launcher at http://127.0.0.1:18966 links the CKB fixture and the SUSD programme, fresh earning pass, merchant confirmer, provider and operator roles. The local backend runs on 18963. The SUSD provider and private gateway run separately on 19992 and 19993.

Chromium used separate organizer and customer contexts. Organizer confirmation used the authenticated API from the organizer context. The customer used the benefit page, saw 0.1 SUSD, approved redemption and received the training guide. The payment at 0xd64e56938b9215258c2d26da94198f98f2f1616f315ec7d4e6b9758c84dfd4d3 settled through the deployed local gateway. Programme 2939447a-15f8-4ee9-a728-212173b44e20 recorded 10,000,000 units spent and zero reserved. The independent provider invoice reported Paid. A gateway process restart preserved the original claim and its dispatch timestamp, and the status-only request returned settled with zero fee.

The launcher LiveKit customer handoff returned HTTP 303. A two-hour recovery connector verified the existing committed CKB output again in Chromium. A fresh owner closure and the paired expert LiveKit walkthrough remain separate checks. The candidate build and 80 unit tests passed. A second browser redemption exercised interruption during dispatch. A loopback proxy withheld the native acknowledgement after Fiber accepted payment 0xf139a4059a050c7ec0c4d73d1138e7758e8ab291839d90afd6f138dc084a1e5c. The gateway process stopped and restarted while its HTTP request was still waiting. The worker recovered the original claim, the provider reported Paid, and the browser received the guide. Programme spend across both payments was 20,000,000 units with zero reserved. The launcher has a fresh zero-progress SUSD pass. The remaining release gates include the unit-field cutover on remaining views and the paired LiveKit and fresh owner closure review scenarios.
