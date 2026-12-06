import React,{useEffect,useState} from 'react';
import {api} from './api.js';
import {externalWallet} from './external-wallet-client.js';
export function PersonalPurchase({offeringId,memberId,run}:{offeringId:string;memberId:string;run:(fn:()=>Promise<void>)=>Promise<void>}){
 const [order,setOrder]=useState<any>(null),[delivery,setDelivery]=useState<any>(null);
 const [accountReady,setAccountReady]=useState<boolean|null>(null);
 useEffect(()=>{api<any>('/member/account').then(summary=>setAccountReady(summary.accounts.some((account:{state:string})=>account.state==='ready'))).catch(()=>setAccountReady(false));},[]);
 const storageKey='twillby:personal-purchase:'+memberId+':'+offeringId;
 async function quote(){
  let key=localStorage.getItem(storageKey);if(!key){key=crypto.randomUUID();localStorage.setItem(storageKey,key);}
  setOrder(await api('/member/purchases','POST',{offeringId,idempotencyKey:key}));
 }
 async function check(){
  const active=order||await api('/member/purchases','POST',{offeringId,idempotencyKey:localStorage.getItem(storageKey)});
  setOrder(active);const result=await api<any>('/member/purchases/'+active.id+'/reconcile','POST',{});
  if(result.delivery){setDelivery(result.delivery);await externalWallet('/status',{paymentHash:active.payment_hash});}else setOrder({...active,state:result.state});
 }
 return <div className="review"><h4>Use your owned earnings</h4><p>1 CKB from your external account. Maximum routing fee: 0. Community sponsorship is separate.</p>
  {accountReady===false&&<p>Connect a ready external account to pay from your own funds.</p>}
  <button className="secondary" disabled={!accountReady} onClick={()=>run(quote)}>{accountReady===null?'Checking your account…':accountReady?'Review personal purchase':'External account not ready'}</button>
  {order&&<><p>Purchase status: {order.state}. Your provider invoice is bound to this request.</p>{order.invoice&&order.state!=='delivered'&&<button onClick={()=>run(async()=>{await externalWallet('/pay',{invoice:order.invoice,confirm:true});await check();})}>Pay 1 CKB from external account</button>}<button className="secondary" onClick={()=>run(check)}>Check personal purchase</button></>}
  {delivery&&<div><h4>{delivery.title}</h4>{delivery.content?.map((line:string,index:number)=><p key={index}>{line}</p>)}<small>Sender and provider independently confirmed settlement.</small></div>}
 </div>;
}
