import type {Pool} from 'pg';
import type {TreasuryAdapter} from './treasury.js';
import {isUnresolvedFiberTlc} from './fiber-tlc-state.js';
export type ReceiverRoute={destination:string;genesis:string;currency:'Fibd'|'Fibt';rpc:(method:string,params:unknown[])=>Promise<any>};
/** Sender success alone is not a settled member reward. No send or retry here. */
export function receiverConfirmedRewards(pool:Pool,base:TreasuryAdapter,routes:ReceiverRoute[]):TreasuryAdapter{
 return {
  capacity:()=>base.capacity(),decodeInvoice:invoice=>base.decodeInvoice(invoice),payAuthorized:input=>base.payAuthorized(input),
  reconcile:async(reference,hash)=>{
   const sender=await base.reconcile(reference,hash);if(!['settled','failed'].includes(sender.state))return sender;
   const a=(await pool.query('SELECT destination,amount_shannons,payment_hash FROM reward_payout_attempts WHERE reference=$1',[reference])).rows[0];
   if(!a||a.payment_hash!==hash)return {state:'ambiguous'};
   const route=routes.find(r=>r.destination===a.destination);if(!route)return {state:'ambiguous',evidence:{paymentHash:hash,receiverUnavailable:true}};
   try{
    const node=await route.rpc('node_info',[]);if(node.chain_hash!==route.genesis||String(node.pubkey).replace(/^0x/,'')!==a.destination)throw Error('Receiver identity mismatch');
    const invoice=await route.rpc('get_invoice',[{payment_hash:hash}]);
    const destination=invoice.invoice?.data?.attrs?.find((v:any)=>v.payee_public_key)?.payee_public_key;
    const terminal=sender.state==='settled'?invoice.status==='Paid':['Open','Cancelled','Expired'].includes(invoice.status);
    if(!terminal||invoice.invoice?.currency!==route.currency||invoice.invoice?.data?.payment_hash!==hash||BigInt(invoice.invoice.amount).toString()!==a.amount_shannons||String(destination).replace(/^0x/,'')!==a.destination)throw Error('Receiver invoice mismatch');
    const channels=await route.rpc('list_channels',[{only_pending:false}]);if(!Array.isArray(channels.channels)||channels.channels.some((c:any)=>(c.pending_tlcs??[]).some((t:any)=>t.payment_hash===hash&&isUnresolvedFiberTlc(t))))throw Error('Receiver TLC unresolved');
    return {...sender,evidence:{...sender.evidence as object,paymentHash:hash,receiver:{destination:a.destination,status:invoice.status,amount:a.amount_shannons,currency:route.currency,observedAt:new Date().toISOString()}}};
   }catch{return {state:'ambiguous',evidence:{paymentHash:hash,receiverUnconfirmed:true}};}
  }
 };
}
