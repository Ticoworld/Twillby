# Asset-aware frontend: how the UI implements the contract

The contract itself is `docs/architecture/ASSET_AWARE_FRONTEND.md` (authoritative). This note records only how the UI follows it.

## Reading rules
- Registry: `GET /api/settlement-assets` → `{id, symbol, name, decimals, kind: 'native'|'udt', networkGenesis, testnet}`. Ids are opaque (`CKB`, `udt:<sha256>`). The UI never parses or compares them beyond equality.
- Lookup: `get(id)` returns `undefined` for an id the registry does not list. It never falls back to CKB. A missing id means legacy CKB only where the contract says so (`null` on old rows); an unrecognised explicit id shows "Unavailable" and blocks the action.
- Money: amounts are u128 base-unit strings. Formatting and parsing are strict (`src/asset.ts`): malformed, negative or fractional input throws `InvalidAmount`; the UI renders "Unavailable", never `0`. Input above the signed 64-bit ledger limit is refused before it is sent. Averages use explicit `roundUnits`.
- Fields: prefer `settlementAssetId`, `*Units`, `{assetId, units}`; `*Shannons` fields are CKB compatibility only and are read as a fallback for CKB.
- Scope: a screen is in one asset through `AssetScope`/`useMoney()` or an explicit `useAssetMoney(id)`. There is no module-level ambient formatter. Totals of different assets are never summed; each asset gets its own line.
- Funding: `available`/`reserved` are in the programme asset; `chainCapacity` is separate CKB collateral, and `null` means not observed, shown as "Not observed yet", never zero.
- Rewards and tasks are CKB-only; token programmes are sponsored-only with no routing fee, so a token checkout excludes personal funding and the CKB fee.
- Providers: services are offered only when the provider profile is approved for the programme asset (`profile.assets[]` with `state`), and the publish sheet, readiness list and "who can be paid" panel say which providers can receive it.

## Backend additions made for the UI (additive, need review and a DB run)
- `GET /api/commerce/programmes/:id/receiving-providers` → `{settlementAssetId, providers[{id,name,canReceive,hasPublishedService}]}`.
- Operator overview: per-asset `byAsset` ledger and `settled` per asset, provider `byAsset` earnings.
- `settlementAssetId` on programme, treasury, cycle, pass, invitation and activation payloads; `/treasuries` returns the treasury asset.
- Sponsored/member authorisations send `settlementAssetId` so the server can reject a mismatch.
