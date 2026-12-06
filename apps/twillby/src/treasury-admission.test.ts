import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assertTreasuryAdmission,ledgerIdentity} from './treasury-admission.js';
import type {Pool} from 'pg';
const identity={genesis:'devnet-fixture',publicKey:'02'+'12'.repeat(32),asset:'CKB' as const};
const connection=(database:string)=>({query:async()=>({rows:[{ledger_id:'ledger',database,address:'127.0.0.1/32',port:55433}]})}) as unknown as Pick<Pool,'query'>;
test('another database cannot impersonate the admitted ledger even with a cloned ledger UUID',async()=>{
 const admitted=await ledgerIdentity(connection('authoritative_test'));
 const registry={query:async()=>({rows:[{ledger_id:admitted.ledgerId,database_fingerprint:admitted.databaseFingerprint,state:'active'}]})} as unknown as Pick<Pool,'query'>;
 await assertTreasuryAdmission(registry,connection('authoritative_test'),identity);
 await assert.rejects(assertTreasuryAdmission(registry,connection('independent_test'),identity),/not admitted/);
});
test('fenced, absent and unreachable admissions fail closed',async()=>{
 const local=await ledgerIdentity(connection('authoritative_test'));
 for(const registry of [{query:async()=>({rows:[]})},{query:async()=>({rows:[{ledger_id:local.ledgerId,database_fingerprint:local.databaseFingerprint,state:'fenced'}]})},{query:async()=>{throw Error('registry unavailable');}}])
  await assert.rejects(assertTreasuryAdmission(registry as unknown as Pick<Pool,'query'>,connection('authoritative_test'),identity));
});
