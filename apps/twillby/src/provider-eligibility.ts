export type ProviderRoute = {
  reference: string;
  providerUrl: string;
  providerKey: string;
};

export type ProviderListing = {
  settlementEndpoint: string;
  destination: string;
  asset: string;
  price: string | number | bigint;
};

const trimTrailingSlash = (value: string) => value.replace(/\/+$/, '');
const normalizePublicKey = (value: string) => value.toLowerCase().replace(/^0x/, '');

/** A listing is checkout-enabled only when it exactly matches the operator's configured testnet route. */
export function isProviderCheckoutEnabled(listing: ProviderListing, treasuryReference: string, route: ProviderRoute | null): boolean {
  if (!route || treasuryReference !== route.reference || listing.asset !== 'CKB' || String(listing.price) !== '100000000') return false;
  return trimTrailingSlash(listing.settlementEndpoint) === trimTrailingSlash(route.providerUrl)
    && normalizePublicKey(listing.destination) === normalizePublicKey(route.providerKey);
}
