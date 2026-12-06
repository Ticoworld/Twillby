export function formatShannons(value: string): string {
  const amount = BigInt(value);
  const fraction = (amount % 100_000_000n).toString().padStart(8, '0').replace(/0+$/, '') || '0';
  return (amount / 100_000_000n).toString() + '.' + fraction + ' CKB';
}

export function remainingProgramme(allocation: string, reserved: string, spent: string, taskReserved: string): string {
  const remaining = BigInt(allocation) - BigInt(reserved) - BigInt(spent) - BigInt(taskReserved);
  return (remaining > 0n ? remaining : 0n).toString();
}
