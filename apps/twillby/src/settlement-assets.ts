import { createHash } from 'node:crypto';

export type FiberTypeScript = {
  code_hash: string;
  hash_type: 'data' | 'type' | 'data1' | 'data2';
  args: string;
};

const hashTypes = {data: 0, type: 1, data1: 2, data2: 4} as const;
export const maxSettlementUnits = (1n << 63n) - 1n;
const hexBytes = /^0x(?:[0-9a-f]{2})*$/;
const hash256 = /^0x[0-9a-f]{64}$/;

export function settlementUnits(value: unknown): bigint {
  if (typeof value !== 'string' || !/^(?:0|[1-9][0-9]{0,18})$/.test(value)) {
    throw Error('Invalid settlement base units');
  }
  const units = BigInt(value);
  if (units > maxSettlementUnits) throw Error('Settlement amount exceeds ledger range');
  return units;
}

export function settlementAmountInput(units: unknown, legacy: unknown): string {
  if (units !== undefined && legacy !== undefined && units !== legacy) throw Error('Conflicting settlement amounts');
  const amount = settlementUnits(units ?? legacy);
  if (amount === 0n) throw Error('Invalid settlement base units');
  return amount.toString();
}

export function encodeFiberTypeScript(script: FiberTypeScript): string {
  if (!script || !hash256.test(script.code_hash) || !Object.hasOwn(hashTypes, script.hash_type) ||
      !hexBytes.test(script.args) || script.args.length > 8194) {
    throw Error('Invalid settlement type script');
  }
  const args = Buffer.from(script.args.slice(2), 'hex');
  const bytes = Buffer.alloc(53 + args.length);
  bytes.writeUInt32LE(bytes.length, 0);
  bytes.writeUInt32LE(16, 4);
  bytes.writeUInt32LE(48, 8);
  bytes.writeUInt32LE(49, 12);
  bytes.set(Buffer.from(script.code_hash.slice(2), 'hex'), 16);
  bytes[48] = hashTypes[script.hash_type];
  bytes.writeUInt32LE(args.length, 49);
  bytes.set(args, 53);
  return '0x' + bytes.toString('hex');
}

export function udtSettlementAsset(genesis: string, script: FiberTypeScript) {
  if (!hash256.test(genesis)) throw Error('Invalid settlement network');
  const encodedScript = encodeFiberTypeScript(script);
  const id = 'udt:' + createHash('sha256').update(Buffer.from(genesis.slice(2), 'hex'))
    .update(Buffer.from(encodedScript.slice(2), 'hex')).digest('hex');
  return {id, genesis, script: {...script}, encodedScript};
}

export type UdtSettlementAsset = ReturnType<typeof udtSettlementAsset>;
