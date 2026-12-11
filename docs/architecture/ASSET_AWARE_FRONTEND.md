# Asset-aware frontend contract

This contract is for the isolated asset-aware candidate. Use existing merchant, sponsored benefit and provider screens. Keep CKB labels and response fields for older CKB backends.

## Denominations and asset selection

GET /api/settlement-assets returns an array of {id, symbol, name, decimals, kind, networkGenesis, testnet}. Asset IDs are opaque to clients. CKB uses the legacy ID "CKB". A UDT ID binds its genesis and exact type script. Use names and symbols for display only. Display a testnet label for Pudge assets. SUSD has no mainnet monetary value.

A financial amount is {assetId, units}, where units is an unsigned decimal string in the asset's smallest denomination. Convert text inputs and format display using the registry decimals and integer arithmetic. Keep different asset amounts in distinct totals. Send no currency conversions or floating-point values.

## Programme setup and funding

A programme inherits its immutable settlement asset from its selected treasury. Programme creation can send assetId as an assertion. The server rejects a mismatch. Existing CKB create requests can omit it. Return settlementAssetId in programme details and use it to select qualifying services and the programme denomination. Offers inherit this asset. Publication requires the provider to support that asset on the programme network.

Funding readiness includes settlementAssetId, available, reserved, settled and chainCapacity. The first three amount fields represent settlement units. chainCapacity represents observed CKB collateral capacity separately where available. A matching, independently observed route and reconciliation availability are required for paid service readiness. The UI must present pending/unknown observations without substituting zero.

## Customer and reporting

Expose settlementAssetId on scoped case details, eligible services, grants, reservations, commerce charges and provider earnings. The existing confirmed-activity, redemption consent, merchant pass and review journeys use the programme asset from the server. Display allowance and programme commitments in that denomination. Show principal, routing fee and on-chain fee as separately denominated values. Operator and provider totals group by assetId. Never infer the asset from an invoice prefix, the offer price or the route.

Non-CKB requests and responses use base-unit strings. Existing CKB shannon fields remain CKB-only compatibility fields. This contract is published ahead of the full endpoint cutover. The isolated API and qualified scenarios will be recorded here as they become available.
