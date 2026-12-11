import React, {useEffect, useLayoutEffect, useState} from 'react';
import {api} from '../api.js';
import {CKB, formatUnits, formatUnitsExact, type Asset} from '../asset.js';
import {Icon} from './art.js';
import {ambientAsset, setAmbientAsset} from './core.js';

/** The asset registry the server publishes. Until it does (or when it is unreachable) CKB is the only asset, so existing deployments are unchanged. */
let cache: Promise<Asset[]> | null = null;
const load = () => cache ??= api<Asset[]>('/settlement-assets').then(list => [CKB, ...list.filter(a => a.id !== CKB.id)]).catch(() => { cache = null; return [CKB]; });
export const resetAssets = () => { cache = null; };

export function useAssets() {
  const [list, setList] = useState<Asset[]>([CKB]);
  useEffect(() => { let live = true; void load().then(l => { if (live) setList(l); }); return () => { live = false; }; }, []);
  const get = (id?: string | null): Asset => list.find(a => a.id === id) ?? (id ? {id, symbol: 'units', name: 'Unknown asset', decimals: 0, kind: 'udt'} : CKB);
  return {list, get, fmt: (id?: string | null) => (v: string) => formatUnits(v, get(id)), exact: (id?: string | null) => (v: string) => formatUnitsExact(v, get(id))};
}

/** Says, in ordinary words, what a test asset is and is not. Renders nothing for assets that need no warning. */
export function AssetNote({asset, who = 'business'}: {asset: Asset; who?: 'business' | 'customer' | 'provider'}) {
  if (!asset.testnet && !asset.limits?.length) return null;
  const lead = asset.testnet ? (who === 'customer' ? `${asset.symbol} here is a test currency with no real-world value.` : `${asset.symbol} is a test asset on a test network. It has no real-world value and cannot be exchanged.`) : '';
  return <p className="notice" role="note" style={{margin: 0}}><Icon name="shield" size={20} /><span>{lead}{asset.limits?.length ? ' ' + asset.limits.join(' ') : ''}</span></p>;
}

/** Pages scoped to one programme show every amount in that programme's asset. Amounts formatted by the shared `money` helper read the asset set here,
 *  so a page does not have to thread it through every component. Where one screen mixes programmes, pass the asset to `money` explicitly instead. */
export function AssetScope({assetId, children}: {assetId?: string | null; children: React.ReactNode}) {
  const {get} = useAssets();
  const previous = ambientAsset();
  setAmbientAsset(assetId ? get(assetId) : undefined);
  useLayoutEffect(() => () => setAmbientAsset(previous), []);
  return <>{children}</>;
}
