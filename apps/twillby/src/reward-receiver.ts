import type {Pool} from 'pg';
import type {TreasuryAdapter} from './treasury.js';
import {isUnresolvedFiberTlc} from './fiber-tlc-state.js';
export type ReceiverRoute={destination:string;genesis:string;currency:'Fibd'|'Fibt';rpc:(method:string,params:unknown[])=>Promise<any>};
export type HostedRewardConfirmation=(memberId:string,destination:string,paymentHash:string,amount:string,senderState:'settled'|'failed')=>Promise<{confirmed:boolean;destination:string;paymentHash:string;status:string;amount:string;currency:string;genesis:string;observedAt:string}>;
/** Sender success alone is not a settled member reward. No send or retry here. */
export function receiverConfirmedRewards(pool:Pool,base:TreasuryAdapter,routes:ReceiverRoute[],hosted?:HostedRewardConfirmation):TreasuryAdapter{
 return {
  capacity:()=>base.capacity(),decodeInvoice:invoice=>base.decodeInvoice(invoice),payAuthorized:input=>base.payAuthorized(input),
  reconcile:async(reference,hash)=>{
   const sender=await base.reconcile(reference,hash);if(!['settled','failed'].includes(sender.state))return sender;
   const a=(await pool.query('SELECT p.destination,p.amount_shannons,p.payment_hash,r.member_id FROM reward_payout_attempts p JOIN member_rewards r ON r.id=p.reward_id WHERE p.reference=$1',[reference])).rows[0];
   if(!a||a.payment_hash!==hash)return {state:'ambiguous'};
   const route=routes.find(r=>r.destination===a.destination);
   if(!route){
    if(!hosted||!a.member_id)return {state:'ambiguous',evidence:{paymentHash:hash,receiverUnavailable:true}};
    try{const received=await hosted(a.member_id,a.destination,hash,a.amount_shannons,sender.state as 'settled'|'failed');
     if(received.confirmed!==true||received.destination!==a.destination||received.paymentHash!==hash||received.amount!==a.amount_shannons||!['Fibd','Fibt'].includes(received.currency)||!/^0x[0-9a-f]{64}$/.test(received.genesis)||!Number.isFinite(Date.parse(received.observedAt))||Date.now()-Date.parse(received.observedAt)>15000||Date.parse(received.observedAt)>Date.now()+2000||(sender.state==='settled'?received.status!=='Paid':!['Open','Cancelled','Expired'].includes(received.status)))throw Error('Hosted reward confirmation differs');
     return {...sender,evidence:{...sender.evidence as object,paymentHash:hash,receiver:received}};
    }catch{return {state:'ambiguous',evidence:{paymentHash:hash,receiverUnconfirmed:true}};}
   }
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
