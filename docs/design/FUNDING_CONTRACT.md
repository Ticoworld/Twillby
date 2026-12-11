# Founder funding contract

Pudge founders can claim a bounded grant from the shared operator-held commerce treasury. The grant supports sponsored commerce for one campaign. It does not assign a payment account or withdrawable funds to the organizer.

Both endpoints require an authenticated organizer of the community.

- `GET /api/communities/:id/funding-options` returns `{options:[{id,kind,label,description,max_allocation_shannons,already_used}]}`. The grant option ID is `twillby-pudge-commerce`. The operator code option remains available.
- `POST /api/communities/:id/funding-grants` accepts `{optionId, allocation, key}`. `allocation` is a positive integer string in shannons. Send an opaque key of 16 to 128 letters, digits, underscores or hyphens. The same key can also be sent in the `Idempotency-Key` header. Repeating the original request returns the original treasury.
- A successful claim returns `201` and `{treasury_id,custody_description,node_public_key,network_genesis}`. This treasury appears in the existing treasury list. Pass its ID to the existing programme creation endpoint with an allocation at or below the grant. A different claim, exhausted capacity or an allocation limit returns `409`. Invalid input returns `400`.

The initial policy permits up to 500,000 shannons per organizer and community, with 10,000,000 shannons across the grant pool. The aggregate cap is lifetime issuance. The grant has no automatic expiry. Sponsored checkout still checks real physical liquidity and reserves the maximum fee through the existing payment ledger. The custody notice discloses the shared payer. Invite an expert and approve a service using the existing campaign flow.

An independently funded Pudge treasury uses an operator-admitted gateway and a separate native payer. A sponsor funds its dedicated CKB address on Pudge. The operator verifies the committed deposit and usable outbound Fiber capacity, admits the payer to the ledger and issues the designated organizer an enrollment code. The current service operates the dedicated signer with the custody disclosed below.

- `GET /api/communities/:id/treasury-routes` returns `[{id,custodyDescription,pudgeDepositAddress?}]` to an organizer for routes assigned to their account. The optional address is configured for a dedicated Pudge payer only.
- For a dedicated route assigned to an immutable organizer account ID, `GET /api/communities/:id/treasury-routes` returns `enrollmentCodeRequired: false`. That organizer can connect it with `{routeId}`. The gateway still checks treasury identity and authenticated capacity. Assignments are restricted to exclusive dedicated routes.
- `POST /api/communities/:id/treasury-enrollments` accepts `{routeId,code}` for code-based routes. It checks organizer and route-owner authorization before probing the gateway. It returns `201` with `treasury_id`, `physical_account_id` and `custody_description`. Repeating enrollment for the same community returns the same treasury. A caller outside the authorized organizer role receives `403`. An incorrect code receives `400`.
- Send the returned treasury ID to `POST /api/communities/:id/programmes` as `{treasuryId,name,allocation}`. Allocation is a decimal integer string in shannons. View spend, reservations, and available programme budget using `GET /api/commerce/programmes/:id/budget`. An on-chain deposit becomes spendable for sponsored checkout when the Fiber route has sufficient outbound capacity.
- `GET /api/communities/:id/treasuries/:treasuryId/funding` returns `{network,asset,pudgeDepositAddress,custodyDescription,availableShannons,reservedShannons,observedAt}` to the authorized organizer. Available funds reflect a live, authenticated Fiber capacity check with ledger commitments applied. Use the programme budget to determine how much an individual campaign can spend. Shared grants, missing dedicated routes, and routes assigned to a different organizer in the same community have no dedicated funding view. The second sponsor's live response after settlement showed 39,999,900,000 shannons available and zero reserved.
- The funding response also includes `programmeLedger`. It reports `programmeCount`, `allocatedShannons`, `checkoutReservedShannons`, `benefitAndRewardReservedShannons`, `settledShannons` and `unusedProgrammeShannons` for this organizer's treasury in the requested community, including draft programme allocations. The top-level balance and reservation fields come from the physical payer's observation. Use the programme figures to explain how the business assigned its budget and use the physical balance when checking delivery capacity.
- The funding endpoint returns `503` when it cannot verify current Fiber capacity. An unavailable reading is distinct from a verified balance of zero.

New dedicated routes currently require operator provisioning and admission. The public service supports Pudge. Automated deposit crediting, channel provisioning, withdrawals and production-value payment routes require separate qualification.

## Public qualification

Migration 041 was first applied to a restored copy and then to the retained Pudge ledger. The public founder test used a fresh organizer and a separate customer. The same grant request returned the same treasury under concurrent submission. A different request key after issuance returned 409, a second programme on the grant returned 409, and the customer received 403 on funding options.

The founder published campaign `08125a4d-cc84-4beb-ab11-5c8b28e68dea`, approved an existing provider's resource and issued a walletless customer invitation. The purchase reconciled at 100,000 shannons with zero reserved. The payer reported Success and the provider invoice reported Paid for `0xf2e6b678d9520145df3d2203d044b323185ba4d6f6f1b6152362ed9b60f27b81`.

On December 9, the Pudge faucet funded a separate signer in committed transaction `0x8cb90bc6578cecfec2ff05d50c7885812c15446a6ff1fd319e1d14b1da5f4101`. Its direct channel to the existing provider reached `ChannelReady` with 40,000,000,000 shannons outbound. The original and new campaigns both completed a public checkout to provider `…385ad8bde2b7`.

| Campaign | Physical account | Reconciled agreement | Fiber payment |
| --- | --- | --- | --- |
| `08125a4d-cc84-4beb-ab11-5c8b28e68dea` | `7b56054c-e93f-4f9d-8aa9-8690b9625cac` | `316c82ee-0f68-4e0b-b395-b6e8bc704550` | `0x7645eadc23359d5805148a0cfb905d983698c7d4d3db066f49a54f4000526e4d` |
| `ca6b39f9-8b0e-4871-b3b5-141a4bd85ebf` | `9699a011-ac56-422d-9aaa-34ed82d3fe2a` | `0dd97dc8-5cfe-4e25-8a31-7ce9e31ff59e` | `0x213b268eb92869aa555f881b09d9098da3c1b629ffcc3d0e83f4b21bc63753a5` |

Each native payer reported `Success` and the provider returned `Paid` for both invoices. Each application agreement reconciled 100,000 shannons with zero fee and zero remaining reservations. The campaign ledgers separately reported 200,000 and 100,000 shannons spent across all their purchases, respectively.
