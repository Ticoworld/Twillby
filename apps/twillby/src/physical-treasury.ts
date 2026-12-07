import type {Pool} from 'pg';
import type {PhysicalTreasuryIdentity} from './treasury-admission.js';

/** Lock the authoritative ledger before observing native liquidity, so a
 * concurrent finalization cannot be hidden in the observation's spent baseline.
 * This callback may read status only; it must never dispatch a payment.
 */
export async function refreshPhysicalTreasuryObservation(pool:Pool,id:string,observe:()=>Promise<{availableShannons:string;observedAt:string}>,identity?:PhysicalTreasuryIdentity){
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  const selected=await client.query('SELECT id FROM physical_treasury_accounts WHERE id=$1 AND enabled AND ($2::text IS NULL OR (network_genesis=$2 AND node_public_key=$3 AND asset=$4)) FOR UPDATE',[id,identity?.genesis??null,identity?.publicKey.toLowerCase().replace(/^0x/,'')??null,identity?.asset??null]);
  if(!selected.rowCount)throw Error('Physical treasury authority unavailable');
  const generic=(await client.query("SELECT to_regprocedure('public.physical_budget_totals(uuid)') AS available")).rows[0]?.available;
  // Capture confirmed native debits BEFORE observing native balances. Native
  // payments may progress while this SQL row is locked; later claims must not
  // be added to an older balance observation. The corresponding ledger holds
  // remain until finalization and the spent baseline accounts for them once.
  const reflected=generic?String((await client.query('SELECT physical_unfinalized_settlements($1)::text AS total',[id])).rows[0].total):'0';
  const observation=await observe(),at=Date.parse(observation.observedAt),now=Date.now();
  if(!/^(0|[1-9]\d*)$/.test(observation.availableShannons)||BigInt(observation.availableShannons)>9223372036854775807n||!Number.isFinite(at)||at>now+2000||now-at>15000)throw Error('Physical treasury observation invalid');
  const spent=generic?await client.query('SELECT spent::text AS total FROM physical_budget_totals($1)',[id]):await client.query(`SELECT COALESCE(SUM(p.spent::numeric),0)::text AS total FROM programmes p JOIN treasury_accounts t ON t.id=p.treasury_id WHERE t.physical_account_id=$1`,[id]);
  const available=(BigInt(observation.availableShannons)+BigInt(reflected)).toString();
  await client.query('UPDATE physical_treasury_accounts SET observed_available=$2,observed_spent=$3,observed_at=$4 WHERE id=$1',[id,available,spent.rows[0].total,observation.observedAt]);
  await client.query('COMMIT');
  return observation;
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
