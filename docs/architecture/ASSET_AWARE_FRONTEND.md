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

## Combined review environment

The loopback launcher at http://127.0.0.1:18966 opens the combined review application on port 18963. Use separate browser profiles for founder, customer, provider and operator. The CKB merchant fixture uses simulated settlement. The SUSD review programme is bounded to a single test token of allocation and its resource payments use a dedicated Pudge route. The launcher links a fresh earning pass and the corresponding merchant confirmation screen.

The registry is /api/settlement-assets. Domain rows expose settlementAssetId. The nested monetary type uses assetId and units. Cycle and pass amounts use awardUnits, offer rates use rateUnits, and scoped checkout uses capUnits and maxFeeUnits. Award shannon aliases are emitted for CKB. Legacy commerce fields are being removed from UDT consumers as those consumers adopt the explicit unit fields. Single amounts and commitments are bounded by signed PostgreSQL bigint. Direct sponsored fixed-price resource payment is the supported SUSD product mode in this candidate.

The first browser run confirmed two mock merchant activities, displayed 0.1 SUSD, and redeemed the guide through the separately running gateway and provider. The durable claim for payment 0xd64e56938b9215258c2d26da94198f98f2f1616f315ec7d4e6b9758c84dfd4d3 settled with zero routing fee.

## Opt-in commerce modes

The isolated modes candidate adds explicit provider support for review and session settlement, per approved asset. The provider reports supportedModes and the app also requires the corresponding ledger approval. Metered sessions require observed media readiness. Existing resource providers retain resource-only behavior. Review and session payment terms use rateUnits and capUnits on input, with equal legacy equivalents accepted. Agreement responses include settlementAssetId, capUnits, reservedUnits, spentUnits and maxFeeUnits. Each unit also carries amountUnits and routingFeeUnits, with a null fee until observed. [Qualification](../operations/ASSET_COMMERCE_MODES.md)
