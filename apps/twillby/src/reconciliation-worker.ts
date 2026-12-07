import {PgBoss,type Db} from 'pg-boss';
import type {Pool,PoolClient} from 'pg';
import {reconcileOrder} from './payment-engine.js';
import type {ProviderVerifier} from './payment-engine.js';
import type {TreasuryAdapter} from './treasury.js';
import {reconcileRewardPayout} from './reward-payout-engine.js';
import type {RewardPayoutEnqueuer} from './reward-payout-engine.js';

const QUEUE='twillby-order-reconciliation';
const REWARD_QUEUE='twillby-reward-payout-reconciliation';
type Payload={orderId?:string;rewardPayoutAttemptId?:string};
type Reconcile=(orderId:string)=>Promise<{state:string}>;
export interface ReconciliationEnqueuer { enqueue(client:PoolClient,orderId:string):Promise<void> }
export interface ReconciliationWorker extends ReconciliationEnqueuer,RewardPayoutEnqueuer { stop():Promise<void> }

function poolDb(pool:Pool):Db{
  return {executeSql:async(text,values=[])=>{
    const result=values.length?await pool.query(text,values):await pool.query(text);
    return {rows:result.rows};
  }};
}

function transactionDb(client:PoolClient):Db{
  return {executeSql:async(text,values=[])=>{
    const result=values.length?await client.query(text,values):await client.query(text);
    return {rows:result.rows};
  }};
}

/** Complete a status-only job; unresolved outcomes throw so pg-boss retries with backoff. */
export async function processReconciliationOrder(pool:Pick<Pool,'query'>,orderId:string,reconcile:Reconcile){
  const q=await pool.query('SELECT state FROM orders WHERE id=$1',[orderId]);
  if(!q.rowCount||['delivered','failed'].includes(q.rows[0].state))return 'terminal';
  if(!['dispatching','ambiguous'].includes(q.rows[0].state))return 'not-dispatched';
  const result=await reconcile(orderId);
  if(result.state==='delivered'||result.state==='failed')return result.state;
  throw new Error('Payment reconciliation remains unresolved');
}

/** Status-only reward job. It never creates an invoice or retries a dispatch. */
export async function processReconciliationRewardPayout(
  pool:Pick<Pool,'query'>,
  attemptId:string,
  reconcile:(attemptId:string)=>Promise<{state:string}>,
){
  const q=await pool.query('SELECT state FROM reward_payout_attempts WHERE id=$1',[attemptId]);
  if(!q.rowCount||['settled','failed'].includes(q.rows[0].state))return 'terminal';
  if(!['dispatching','ambiguous'].includes(q.rows[0].state))return 'not-dispatched';
  const result=await reconcile(attemptId);
  if(result.state==='settled'||result.state==='failed')return result.state;
  throw new Error('Reward payout reconciliation remains unresolved');
}

/** Uses pg-boss for durable leases, retries, backoff and multi-process queue safety. */
export async function startReconciliationWorker(pool:Pool,treasury:TreasuryAdapter,provider:ProviderVerifier,options:{onError?:(error:unknown)=>void;rewardTreasury?:TreasuryAdapter;rewardTreasuryFor?:(attemptId:string)=>Promise<TreasuryAdapter>;orderTreasuryFor?:(orderId:string)=>Promise<TreasuryAdapter>}={}):Promise<ReconciliationWorker>{
  const boss=new PgBoss({db:poolDb(pool),schema:'twillby_jobs',application_name:'twillby-payment-reconciliation'});
  boss.on('error',error=>options.onError?.(error));
  try{
    await boss.start();
    await boss.createQueue(QUEUE,{policy:'key_strict_fifo',retryLimit:2147483647,retryDelay:5,retryBackoff:true,retryDelayMax:300,expireInSeconds:120,heartbeatSeconds:30});
    await boss.work<Payload>(QUEUE,{batchSize:1,localConcurrency:2,pollingIntervalSeconds:1},async jobs=>{
      for(const job of jobs){
        if(job.data.orderId)await processReconciliationOrder(pool,job.data.orderId,async id=>reconcileOrder(pool,options.orderTreasuryFor?await options.orderTreasuryFor(id):treasury,provider,id));
      }
    });

    const enqueue=async(client:PoolClient,orderId:string)=>{
      await boss.send(QUEUE,{orderId},{db:transactionDb(client),singletonKey:orderId,startAfter:3});
    };

    let enqueueReward:RewardPayoutEnqueuer['enqueueReward'];
    if(options.rewardTreasury||options.rewardTreasuryFor){
      const rewardTreasury=options.rewardTreasury;
      await boss.createQueue(REWARD_QUEUE,{policy:'key_strict_fifo',retryLimit:2147483647,retryDelay:5,retryBackoff:true,retryDelayMax:300,expireInSeconds:120,heartbeatSeconds:30});
      await boss.work<Payload>(REWARD_QUEUE,{batchSize:1,localConcurrency:2,pollingIntervalSeconds:1},async jobs=>{
        for(const job of jobs){
          if(job.data.rewardPayoutAttemptId)await processReconciliationRewardPayout(
            pool,job.data.rewardPayoutAttemptId,async id=>reconcileRewardPayout(pool,options.rewardTreasuryFor?await options.rewardTreasuryFor(id):rewardTreasury!,id),
          );
        }
      });
      enqueueReward=async(client,attemptId)=>{
        await boss.send(REWARD_QUEUE,{rewardPayoutAttemptId:attemptId},{db:transactionDb(client),singletonKey:attemptId,startAfter:3});
      };
      const pendingRewards=await pool.query("SELECT id FROM reward_payout_attempts WHERE state IN ('dispatching','ambiguous') ORDER BY created_at");
      for(const row of pendingRewards.rows as Array<{id:string}>){
        await boss.send(REWARD_QUEUE,{rewardPayoutAttemptId:row.id},{singletonKey:row.id,startAfter:3});
      }
    }else{
      enqueueReward=async()=>{throw new Error('Member reward payout route is not configured');};
    }

    // Recover orders whose dispatch committed before this worker process started.
    const pending=await pool.query("SELECT id FROM orders WHERE state IN ('dispatching','ambiguous') ORDER BY created_at");
    for(const row of pending.rows as Array<{id:string}>){
      await boss.send(QUEUE,{orderId:row.id},{singletonKey:row.id,startAfter:3});
    }
    return {enqueue,enqueueReward,stop:()=>boss.stop()};
  }catch{
    await boss.stop().catch(()=>{});
    throw new Error('Payment reconciliation queue unavailable');
  }
}
