# Asset-aware frontend: what the interface needs from the API

Status: proposal from the frontend for Codex's implementation contract (`ASSET_AWARE_COMMERCE.md`, branch `codex/asset-aware-commerce`). Every field below is optional for the frontend: when absent, the amount is CKB and nothing changes. The frontend does not name any token; it renders whatever the registry says.

## Registry

`GET /api/assets` → `[{id, symbol, name, decimals, kind: 'native'|'token', testnet?: boolean, limits?: string[]}]`. `id` is the stable asset identifier (genesis plus discriminator or canonical script, collapsed to one opaque string). CKB is built in and may be omitted. `testnet` marks assets with no real-world value; `limits` are plain-language sentences shown next to the asset (for example "works only with providers able to receive it"). If the request fails the interface behaves as CKB-only.

## Where an asset id appears

Amounts stay decimal strings of base units (the existing `*_shannons` names remain, now meaning base units of the object's asset).

| Object | Field |
| --- | --- |
| programme (consumer data) | `assetId` |
| incentive cycle (list, create) | `assetId` |
| merchant pass list and status (`/commerce/merchant-benefits…`) | `assetId` |
| sponsored case (`/sponsored/...`) | `assetId` |
| offers | inherit the programme's asset; no price in another asset |
| provider profile (`/commerce/profiles`) | `assets: [{assetId, state: 'ready'\|'not_ready'\|'unsupported'}]` receiving readiness |
| operator overview | `totals.byAsset: [{assetId, programmes, committed, reserved, spent, unallocated}]`; `assetId` on `businesses[]` and `incentives[]`; `byAsset: [{assetId, settled, pending}]` on `providers[]` |

## Frontend rules already implemented

- One asset per programme: every screen under a programme formats in that asset. Different assets are never added together (provider desk and operator list them separately).
- A business sees "Paid in X" on the benefits screen, amount fields labelled with the symbol, and what a benefit commits in that symbol.
- A customer sees denominations in the symbol and "You pay 0 X"; for a test asset one sentence says it is a test currency with no real-world value. No wallet, channel or script vocabulary appears in customer screens.
- A provider publishing a service sees the campaign's asset on the price field and a reminder that the payout account must be able to receive it; readiness per asset appears on the Expert desk once the server reports it.
- Open questions for Codex: how a provider becomes ready for a token (does enrolment change, or is it per-asset admission?), whether the registry should expose per-asset minimum amounts (a token programme may need a larger minimum benefit), and what the customer-facing failure should say when a provider cannot receive the programme asset at redemption time.
