/** Assets as the product sees them. The ledger stores integral base units ("units"); this file is the only place that turns them into words and back.
 *  Nothing here knows about any particular token: an asset is whatever the settlement-asset registry says it is, and CKB is the built-in default
 *  for older backends that send no asset. An asset the registry does not know is an error to show, never a silent CKB. */
export type Asset = {
  id: string;
  symbol: string;
  name: string;
  decimals: number;
  /** `native` is CKB itself; `token` is anything issued on top of it. */
  kind: 'native' | 'token' | string;
  networkGenesis?: string | null;
  /** True for test assets that carry no real-world value. The interface says so wherever the asset appears. */
  testnet?: boolean;
  /** Plain-language limits a person should know about before relying on it (optional, from the server). */
  limits?: string[];
};

/** The legacy identifier is the string "CKB". */
export const CKB_ID = 'CKB';
export const CKB: Asset = {id: CKB_ID, symbol: 'CKB', name: 'CKB', decimals: 8, kind: 'native'};

export class InvalidAmount extends Error {
  constructor(public readonly value: unknown) { super('Invalid base-unit amount'); }
}

const UNITS = /^-?(?:0|[1-9]\d*)$/;
const group = (n: bigint) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
/** A base-unit string, or a throw. Decimals, exponents, spaces and empty text are all malformed: nothing is truncated or defaulted. */
export function units(value: unknown): bigint {
  if (typeof value !== 'string' || !UNITS.test(value)) throw new InvalidAmount(value);
  return BigInt(value);
}

/** Exact amount: every base unit shown, trailing zeros trimmed. For receipts and checks. */
export function formatUnitsExact(value: unknown, asset: Asset): string {
  const n = units(value), neg = n < 0n, abs = neg ? -n : n, base = 10n ** BigInt(asset.decimals);
  const frac = (abs % base).toString().padStart(asset.decimals, '0').replace(/0+$/, '');
  return (neg ? '-' : '') + group(abs / base) + (frac ? '.' + frac : '') + ' ' + asset.symbol;
}

/** Ordinary summaries: amounts of 0.01 and above read to two decimals at most, smaller ones stay exact. */
export function formatUnits(value: unknown, asset: Asset): string {
  const n = units(value), abs = n < 0n ? -n : n, base = 10n ** BigInt(asset.decimals);
  if (abs * 100n < base) return formatUnitsExact(value, asset);
  const cents = (abs * 100n + base / 2n) / base, whole = cents / 100n, frac = cents % 100n;
  return (n < 0n ? '-' : '') + group(whole) + (frac ? '.' + frac.toString().padStart(2, '0').replace(/0$/, '') : '') + ' ' + asset.symbol;
}

/** Decimal text to base units with integer arithmetic. Never rounds. */
export function parseUnits(text: string, asset: Asset): string {
  const pattern = new RegExp(String.raw`^(0|[1-9]\d*)(?:\.\d{1,${asset.decimals}})?$`);
  if (!pattern.test(text.trim())) throw Error('Enter a ' + asset.symbol + ' amount with up to ' + asset.decimals + ' decimal places');
  const [whole, fraction = ''] = text.trim().split('.');
  const amount = BigInt(whole) * 10n ** BigInt(asset.decimals) + BigInt(fraction.padEnd(asset.decimals, '0'));
  if (amount <= 0n) throw Error('Enter an amount above zero');
  // The programme ledger stores signed 64-bit amounts today; a larger figure would be rejected by the server, so say so here.
  if (amount > 9223372036854775807n) throw Error('That amount is larger than this version supports');
  return amount.toString();
}

/** Amounts in different assets are never added together. Returns one total per asset, in first-seen order. A missing id means CKB (older backends). */
export function totalsByAsset(rows: {assetId?: string | null; amount: string}[]): {assetId: string; amount: string}[] {
  const sums = new Map<string, bigint>();
  for (const r of rows) { const id = r.assetId ?? CKB_ID; sums.set(id, (sums.get(id) ?? 0n) + units(r.amount)); }
  return [...sums].map(([assetId, amount]) => ({assetId, amount: amount.toString()}));
}

/** Server averages arrive as decimal text ("1020.50"). Rounds half up to whole base units with integer arithmetic, so an average shown on screen is a stated rounding, not a truncation. */
export function roundUnits(value: unknown): string {
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) throw new InvalidAmount(value);
  const [whole, fraction = ''] = value.split('.');
  return (BigInt(whole) + (fraction[0] >= '5' ? 1n : 0n)).toString();
}
