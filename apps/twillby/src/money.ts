export function formatShannons(value: string): string {
  const amount = BigInt(value);
  const fraction = (amount % 100_000_000n).toString().padStart(8, '0').replace(/0+$/, '') || '0';
  return (amount / 100_000_000n).toString() + '.' + fraction + ' CKB';
}

/** Decimal input is converted with integer arithmetic; never round money. */
export function ckbToShannons(value:string):string {
 if(!/^(0|[1-9]\d*)(?:\.\d{1,8})?$/.test(value))throw Error('Enter a CKB amount with up to 8 decimal places');
 const [whole,fraction='']=value.split('.');
 const amount=BigInt(whole)*100_000_000n+BigInt(fraction.padEnd(8,'0'));
 if(amount<=0n||amount>9223372036854775807n)throw Error('CKB amount is outside the supported range');
 return amount.toString();
}

export function remainingProgramme(allocation: string, reserved: string, spent: string, taskReserved: string): string {
  const remaining = BigInt(allocation) - BigInt(reserved) - BigInt(spent) - BigInt(taskReserved);
  return (remaining > 0n ? remaining : 0n).toString();
}
