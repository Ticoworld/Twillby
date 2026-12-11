# Asset-aware frontend contract

This contract is for the isolated asset-aware candidate. Use existing merchant, sponsored benefit and provider screens. Keep CKB labels and response fields for older CKB backends.

## Denominations and asset selection

GET /api/settlement-assets returns an array of {id, symbol, name, decimals, kind, networkGenesis, testnet}. Asset IDs are opaque to clients. CKB uses the legacy ID "CKB". A UDT ID binds its genesis and exact type script. Use names and symbols for display only. Display a testnet label for Pudge assets. SUSD has no mainnet monetary value.

A financial amount is {assetId, units}, where units is an unsigned decimal string in the asset's smallest denomination. Convert text inputs and format display using the registry decimals and integer arithmetic. Keep different asset amounts in distinct totals. Send no currency conversions or floating-point values.

## Programme setup and funding

A programme inherits its immutable settlement asset from its selected treasury. Programme creation can send assetId as an assertion. The server rejects a mismatch. Existing CKB create requests can omit it. Return settlementAssetId in programme details and use it to select qualifying services and the programme denomination. Offers inherit this asset. Publication requires the provider to support that asset on the programme network.

Funding readiness includes settlementAssetId, available, reserved, settled and chainCapacity. The first three amount fields represent settlement units. chainCapacity represents observed CKB collateral capacity separately where available. A matching, independently observed route and reconciliation availability are required for paid service readiness. The UI must present pending/unknown observations without substituting zero.

On the independent-admission candidate, GET /api/payment-readiness?programmeId=... reports settlementAssetId, availableUnits and reservedUnits for the programme. Amounts are decimal strings in that asset's base units. The CKB response also carries availableShannons and programmeCommittedShannons for legacy clients. Readiness includes availability of the reconciliation worker for the programme's settlement path. Route-specific eligibility is checked separately at checkout.

## Customer and reporting

Expose settlementAssetId on scoped case details, eligible services, grants, reservations, commerce charges and provider earnings. The existing confirmed-activity, redemption consent, merchant pass and review journeys use the programme asset from the server. Display allowance and programme commitments in that denomination. Show principal, routing fee and on-chain fee as separately denominated values. Operator and provider totals group by assetId. Never infer the asset from an invoice prefix, the offer price or the route.

Non-CKB requests and responses use base-unit strings. Existing CKB shannon fields remain CKB-only compatibility fields. This contract is published ahead of the full endpoint cutover. The isolated API and qualified scenarios will be recorded here as they become available.

## Combined review environment

The loopback launcher at http://127.0.0.1:18966 opens the combined review application on port 18963. Use separate browser profiles for founder, customer, provider and operator. The CKB merchant fixture uses simulated settlement. The SUSD review programme has a 1.2 SUSD allocation. Resources, reviews and metered sessions use the dedicated Pudge route. The launcher links a fresh earning pass and the corresponding merchant confirmation screen.

For approved signer-claimable routes, the organizer verifies control of the matching external Pudge account through the existing member account challenge. GET /api/communities/:id/treasury-routes then returns the matching route with enrollmentCodeRequired false, settlementAssetId and the configured deposit address. POST /api/communities/:id/treasury-enrollments accepts {routeId}. An authenticated gateway checks the exact asset and physical signer. Use the enrolled treasury funding view for observed outbound capacity. An on-chain deposit alone does not establish spendable Fiber capacity.

The provider transport list includes settlementAssetId for the enrollment proof. For explicitly configured token transports, enrollment verifies a fresh signed invoice in that exact asset. This proof does not move funds. Use the existing provider offer and sponsor approval flows. An approved transport and usable receiving route are still required.

### Resume a sponsored agreement

GET /api/commerce/merchant-benefits/:cycle and the pass join response include activeAgreement, either null or {id, kind, state, consentUntil, sessionEnteredAt}. The signed-in pass owner can POST the existing handoff endpoint and follow its path. GET /api/sponsored/case returns activeAgreement for the scoped case. Read the existing agreement by ID. Use its media-token and start endpoints when the customer explicitly rejoins. Your UI can show a stopping agreement while settlement completes. Creating another session for the same scoped case while one is open returns 409.

Migration 050 persists sessionEnteredAt on the first successful explicit start. Agreement detail also exposes it. It is null until the customer starts the session and retains the original timestamp across reloads, even when no unit has been charged. Use it to distinguish Join from Rejoin. Scoped heartbeat calls extend only an active consent lease. Consent for metered use expires after five seconds. After a disconnect, a scoped live agreement retains its remaining reservation for up to 90 seconds after consent expires, subject to allowance validity. A reload or a media disconnect should stop heartbeats. The customer must explicitly rejoin to renew consent. Use the existing Stop action for intentional termination. Terminal or revoked agreements cannot be resumed.

The registry is /api/settlement-assets. Domain rows expose settlementAssetId. The nested monetary type uses assetId and units. Cycle and pass amounts use awardUnits, offer rates use rateUnits, and scoped checkout uses capUnits and maxFeeUnits. Award shannon aliases are emitted for CKB. Legacy commerce fields are being removed from UDT consumers as those consumers adopt the explicit unit fields. Single amounts and commitments are bounded by signed PostgreSQL bigint. Direct sponsored SUSD payment supports fixed-price resources, reviews and metered sessions in the combined review environment. The public SUSD practice programme supports these modes. New native routes still require provisioning and approval. The independent-admission candidate lets the verified owner of an eligible Pudge signer claim its approved treasury without an enrollment code.

The first browser run confirmed two mock merchant activities, displayed 0.1 SUSD, and redeemed the guide through the separately running gateway and provider. The durable claim for payment 0xd64e56938b9215258c2d26da94198f98f2f1616f315ec7d4e6b9758c84dfd4d3 settled with zero routing fee.

## Opt-in commerce modes

The isolated modes candidate adds explicit provider support for review and session settlement, per approved asset. The provider reports supportedModes and the app also requires the corresponding ledger approval. Metered sessions require observed media readiness. Existing resource providers retain resource-only behavior. Review and session payment terms use rateUnits and capUnits on input, with equal legacy equivalents accepted. Agreement responses include settlementAssetId, capUnits, reservedUnits, spentUnits and maxFeeUnits. Each unit also carries amountUnits and routingFeeUnits, with a null fee until observed. [Qualification](../operations/ASSET_COMMERCE_MODES.md)


## Integrated candidate

The deployed application build is 8bf30cd. The combined review app at port 18963 has both assets. The launcher at port 18966 provides the current founder, customer, provider and operator scenarios. The fresh SUSD earning pass includes a resource, review and live assistance offer. CKB review fixtures retain simulated settlement. SUSD review traffic uses the dedicated native Pudge gateway.

Funding reports exact-asset available, reserved and settled units. If separate CKB collateral has not been observed, chainCapacity is null. Receiving providers require both operator approval and a reachable profile reporting the programme asset. The operator displays business and provider balances grouped by settlementAssetId. A customer's cancellation request keeps its pending state until the payment becomes terminal.

The combined browser run delivered an SUSD guide, settled review 0x1b9afb1f6273b275736de24e4884cf045da5e64c49563850e8f0a9e0adc262dd, and metered paired LiveKit audio against payment 0xfb9af77edcb71a04f498c1028cfb5e69fa3635774e48500e9fd45b5e1b0bdb2b. The canonical deployment currently advertises CKB.
