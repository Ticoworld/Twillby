/** Assets as the product sees them. The ledger stores integral base units; this file is the only place that turns them into words and back.
 *  Nothing here knows about any particular token: an asset is whatever the registry says it is, and CKB is the built-in default. */
export type Asset = {
  id: string;
  symbol: string;
  name: string;
  decimals: number;
  /** `native` is CKB itself; `token` is anything issued on top of it. */
  kind: 'native' | 'udt';
  /** True for test assets that carry no real-world value. The interface says so wherever the asset appears. */
  testnet?: boolean;
  /** Plain-language limits a person should know about before relying on it. */
  limits?: string[];
};

export const CKB: Asset = {id: 'CKB', symbol: 'CKB', name: 'CKB', decimals: 8, kind: 'native'};

const group = (n: bigint) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** Exact amount: every base unit shown, trailing zeros trimmed. For receipts and checks. */
export function formatUnitsExact(value: string, asset: Asset = CKB): string {
  if (!/^-?\d+(\.\d*)?$/.test(value)) return '0 ' + asset.symbol;
  const n = BigInt(value.split('.')[0]), neg = n < 0n, abs = neg ? -n : n, base = 10n ** BigInt(asset.decimals);
  const frac = (abs % base).toString().padStart(asset.decimals, '0').replace(/0+$/, '');
  return (neg ? '-' : '') + (abs / base).toString() + (frac ? '.' + frac : '') + ' ' + asset.symbol;
}

/** Ordinary summaries: amounts of 0.01 and above read to two decimals at most, smaller ones stay exact. */
export function formatUnits(value: string, asset: Asset = CKB): string {
  if (!/^-?\d+(\.\d*)?$/.test(value)) return '0 ' + asset.symbol;
  const n = BigInt(value.split('.')[0]), abs = n < 0n ? -n : n, base = 10n ** BigInt(asset.decimals);
  if (abs * 100n < base) return formatUnitsExact(value, asset);
  const cents = (abs * 100n + base / 2n) / base, whole = cents / 100n, frac = cents % 100n;
  return (n < 0n ? '-' : '') + group(whole) + (frac ? '.' + frac.toString().padStart(2, '0').replace(/0$/, '') : '') + ' ' + asset.symbol;
}

/** Decimal text to base units with integer arithmetic. Never rounds. */
export function parseUnits(text: string, asset: Asset = CKB): string {
  const pattern = new RegExp(String.raw`^(0|[1-9]\d*)(?:\.\d{1,${asset.decimals}})?$`);
  if (!pattern.test(text.trim())) throw Error('Enter a ' + asset.symbol + ' amount with up to ' + asset.decimals + ' decimal places');
  const [whole, fraction = ''] = text.trim().split('.');
  const amount = BigInt(whole) * 10n ** BigInt(asset.decimals) + BigInt(fraction.padEnd(asset.decimals, '0'));
  if (amount > 9223372036854775807n) throw Error('Amount exceeds the supported limit');
  if (amount <= 0n) throw Error('Enter an amount above zero');
  return amount.toString();
}

/** Amounts in different assets are never added together. Returns one total per asset, in first-seen order. */
export function totalsByAsset(rows: {assetId?: string; amount: string}[]): {assetId: string; amount: string}[] {
  const sums = new Map<string, bigint>();
  for (const r of rows) { const id = r.assetId ?? CKB.id; sums.set(id, (sums.get(id) ?? 0n) + BigInt(r.amount)); }
  return [...sums].map(([assetId, amount]) => ({assetId, amount: amount.toString()}));
}
