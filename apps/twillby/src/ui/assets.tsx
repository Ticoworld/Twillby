import React, {createContext, useContext, useEffect, useState} from 'react';
import {api} from '../api.js';
import {CKB, CKB_ID, InvalidAmount, formatUnits, formatUnitsExact, type Asset} from '../asset.js';
import {Icon} from './art.js';

/** What the screen shows when an amount cannot be trusted. It is never "0": a missing or malformed figure must not read as a balance. */
export const UNAVAILABLE = 'Unavailable';

/** The settlement-asset registry. CKB is always present (older backends do not list it); if the request fails only CKB is known,
 *  and any other asset id is then reported as unknown rather than guessed. */
type Registry = {list: Asset[]; ok: boolean};
let cache: Promise<Registry> | null = null;
const load = () => cache ??= api<Asset[]>('/settlement-assets')
  .then((list): Registry => ({list: [{...CKB, ...list.find(a => a.id === CKB_ID)}, ...list.filter(a => a.id !== CKB_ID)], ok: true}))
  .catch((): Registry => { cache = null; return {list: [CKB], ok: false}; });
export const resetAssets = () => { cache = null; };

/** `get` returns the registry entry, CKB when no id is given (legacy CKB-only objects), and `undefined` for an id the registry does not know. */
export function useAssets() {
  const [reg, setReg] = useState<Registry & {loaded: boolean}>({list: [CKB], ok: false, loaded: false});
  useEffect(() => { let live = true; void load().then(r => { if (live) setReg({...r, loaded: true}); }); return () => { live = false; }; }, []);
  const get = (id?: string | null): Asset | undefined => id == null ? CKB : reg.list.find(a => a.id === id);
  const show = (exact: boolean) => (id?: string | null) => (value: unknown): string => {
    const asset = get(id);
    if (!asset) return UNAVAILABLE;
    try { return (exact ? formatUnitsExact : formatUnits)(value, asset); } catch (e) { if (e instanceof InvalidAmount) return UNAVAILABLE; throw e; }
  };
  return {list: reg.list, loaded: reg.loaded, get, fmt: show(false), exact: show(true)};
}

/** A treasury's asset id. Older backends send none and every treasury is CKB; a backend that knows other assets always sends one, so a missing id there
 *  is reported as unknown rather than assumed to be CKB. */
export function useTreasuryAssetId() {
  const {list, loaded} = useAssets();
  return (t?: {settlementAssetId?: string | null}) => t?.settlementAssetId ?? (loaded && list.length > 1 ? 'unknown-asset' : CKB_ID);
}

/** The asset a programme-scoped screen is in. `undefined` means no asset has been chosen, which is only correct for CKB-only pages. */
const Scope = createContext<{assetId: string | null | undefined}>({assetId: undefined});
export function AssetScope({assetId, children}: {assetId?: string | null; children: React.ReactNode}) {
  const value = React.useMemo(() => ({assetId}), [assetId]);
  return <Scope.Provider value={value}>{children}</Scope.Provider>;
}
export const useScopeAssetId = () => useContext(Scope).assetId;

/** Money in the surrounding scope's asset. Use `useAssets().fmt(id)` instead where one screen mixes assets. */
export function useMoney() {
  const id = useScopeAssetId();
  const {fmt, exact, get, loaded} = useAssets();
  const asset = get(id);
  return Object.assign(fmt(id), {exact: exact(id), asset, assetId: id ?? CKB_ID, loaded});
}

/** Formatter and registry entry for one explicit asset id (undefined = a legacy CKB-only object). `.asset` is undefined for an id the registry does not know. */
export function useAssetMoney(id?: string | null) {
  const {fmt, exact, get, loaded} = useAssets();
  return Object.assign(fmt(id), {exact: exact(id), asset: get(id), loaded, assetId: id ?? CKB_ID});
}

/** Renders a figure in an explicit asset. */
export function Money({value, assetId, exact}: {value: unknown; assetId?: string | null; exact?: boolean}) {
  const {fmt, exact: ex} = useAssets();
  return <span className="num">{(exact ? ex : fmt)(assetId)(value)}</span>;
}

/** Plain-words notice for assets that are not real money or that need a provider to opt in. Renders nothing for ordinary CKB. */
export function AssetNote({asset, who = 'business'}: {asset?: Asset; who?: 'business' | 'customer' | 'provider'}) {
  if (!asset) return <p className="notice" role="note" style={{margin: 0}}><Icon name="alert" size={20} /><span>This programme uses an asset this version of Twillby does not recognise, so amounts are hidden rather than guessed.</span></p>;
  if (asset.kind === 'native' && asset.id === CKB_ID) return null;
  const test = asset.testnet ? (who === 'customer' ? `${asset.symbol} here is a test currency with no real-world value.` : `${asset.symbol} is a test asset on a test network. It has no real-world value and cannot be exchanged.`) : '';
  const reach = who === 'business' ? ` Only providers who have enabled ${asset.symbol} can be paid in it, and services priced in other assets are not offered with it.`
    : who === 'provider' ? ` You can publish here once your payout account can receive ${asset.symbol}.` : '';
  return <p className="notice" role="note" style={{margin: 0}}><Icon name="shield" size={20} /><span>{(test + reach).trim()}</span></p>;
}
