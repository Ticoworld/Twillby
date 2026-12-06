// Disposable PostgreSQL worker-process fixture. No Fiber endpoint is used.
import pg from 'pg';
import {startReconciliationWorker} from '../build/reconciliation-worker.js';
if(process.env.TWILLBY_TEST_DATABASE!=='1'||!/(^|[_-])test([_-]|$)/i.test(process.env.PGDATABASE||''))throw Error('Disposable database required');
const pool=new pg.Pool();
const treasury={
  payAuthorized:async()=>{throw Error('Status worker must never dispatch');},
  reconcile:async(_reference,paymentHash)=>({state:process.env.TWILLBY_WORKER_FIXTURE_RESULT==='settled'?'settled':'ambiguous',fee:'4000',evidence:{paymentHash,verifiedBy:'mock-worker-process'}}),
};
const provider=new Proxy({}, {get:()=>()=>{throw Error('Unexpected provider operation');}});
await startReconciliationWorker(pool,treasury,provider,{rewardTreasury:treasury});
process.send?.({ready:true});
