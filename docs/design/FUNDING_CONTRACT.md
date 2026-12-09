# Founder funding contract

Pudge founders can claim a bounded grant from the shared operator-held commerce treasury. The grant supports sponsored commerce for one campaign. It does not assign a payment account or withdrawable funds to the organizer.

Both endpoints require an authenticated organizer of the community.

- `GET /api/communities/:id/funding-options` returns `{options:[{id,kind,label,description,max_allocation_shannons,already_used}]}`. The grant option ID is `twillby-pudge-commerce`. The operator code option remains available.
- `POST /api/communities/:id/funding-grants` accepts `{optionId, allocation, key}`. `allocation` is a positive integer string in shannons. Send an opaque key of 16 to 128 letters, digits, underscores or hyphens. The same key can also be sent in the `Idempotency-Key` header. Repeating the original request returns the original treasury.
- A successful claim returns `201` and `{treasury_id,custody_description,node_public_key,network_genesis}`. This treasury appears in the existing treasury list. Pass its ID to the existing programme creation endpoint with an allocation at or below the grant. A different claim, exhausted capacity or an allocation limit returns `409`. Invalid input returns `400`.

The initial policy permits up to 500,000 shannons per organizer and community, with 10,000,000 shannons across the grant pool. The aggregate cap is lifetime issuance. The grant has no automatic expiry. Sponsored checkout still checks real physical liquidity and reserves the maximum fee through the existing payment ledger. The custody notice discloses the shared payer. Invite an expert and approve a service using the existing campaign flow.

The independently funded route uses an operator-admitted gateway and separate native payer. The shared grant path does not qualify that route.

## Public qualification

Migration 041 was first applied to a restored copy and then to the retained Pudge ledger. The public founder test used a fresh organizer and a separate customer. The same grant request returned the same treasury under concurrent submission. A different request key after issuance returned 409, a second programme on the grant returned 409, and the customer received 403 on funding options.

The founder published campaign `08125a4d-cc84-4beb-ab11-5c8b28e68dea`, approved an existing provider's resource and issued a walletless customer invitation. The purchase reconciled at 100,000 shannons with zero reserved. The payer reported Success and the provider invoice reported Paid for `0xf2e6b678d9520145df3d2203d044b323185ba4d6f6f1b6152362ed9b60f27b81`.

The founder campaign and Workshop Commons paid the same provider. Their application balances were separately attributed and both had zero remaining reservations. They use physical payer `7b56054c-e93f-4f9d-8aa9-8690b9625cac`. Independently funded native settlement still requires a second commerce payer.
