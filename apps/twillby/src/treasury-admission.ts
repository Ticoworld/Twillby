import {createHash} from 'node:crypto';
import type {Pool} from 'pg';

export type PhysicalTreasuryIdentity={genesis:string;publicKey:string;asset:string};
export async function ledgerIdentity(ledger:Pick<Pool,'query'>){
 const result=await ledger.query(`SELECT i.ledger_id,current_database() AS database,
   COALESCE(inet_server_addr()::text,'local') AS address,inet_server_port() AS port
   FROM treasury_ledger_identity i WHERE singleton`);
 const row=result.rows[0];if(!row)throw Error('Treasury ledger identity unavailable');
 const fingerprint=createHash('sha256').update(JSON.stringify([row.database,row.address,row.port])).digest('hex');
 return {ledgerId:String(row.ledger_id),databaseFingerprint:fingerprint};
}

/** Derive identity from the real database connection, never from request data.
 * Call on every capacity/dispatch boundary; never cache an admission lease.
 */
export async function assertTreasuryAdmission(registry:Pick<Pool,'query'>,ledger:Pick<Pool,'query'>,identity:PhysicalTreasuryIdentity){
 const local=await ledgerIdentity(ledger);
 const result=await registry.query(`SELECT ledger_id,database_fingerprint,state FROM treasury_ledger_admissions
   WHERE network_genesis=$1 AND node_public_key=$2 AND asset=$3`,[identity.genesis,identity.publicKey.toLowerCase().replace(/^0x/,''),identity.asset]);
 const admitted=result.rows[0];
 if(!admitted||admitted.state!=='active'||admitted.ledger_id!==local.ledgerId||admitted.database_fingerprint!==local.databaseFingerprint)throw Error('Physical treasury ledger is not admitted');
 return local;
}
