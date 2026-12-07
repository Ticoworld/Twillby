import React,{useEffect,useState} from 'react';
import {api} from './api.js';
import {ownerRequest} from './owner-wallet-browser.js';
export default function OwnerAccountPanel({run,onChange}:{run:(fn:()=>Promise<void>)=>Promise<void>;onChange:()=>Promise<void>}){
 const [endpoints,setEndpoints]=useState<string[]>([]),[connections,setConnections]=useState<any[]>([]),[notice,setNotice]=useState('');
 const load=async()=>{const[e,c]=await Promise.all([api<string[]>('/commerce/owner-endpoints'),api<any[]>('/commerce/owner-connections')]);setEndpoints(e);setConnections(c);};
 useEffect(()=>{void load().catch(()=>{});},[]);
 if(!endpoints.length)return null;
 return <section className="card owner-account"><span className="eyebrow">YOUR OWN FUNDS</span><h2>Bring your earnings with you.</h2><p>Connect an owner-operated account to pay for help. Each service gets a separate spending limit, including fees. Community sponsorship stays separate.</p>
 {connections.map(c=><p key={c.id}><b>Owner account connected</b> · {c.state==='ready'?'Receiving verified':'Receiving not yet independently verified'}<details><summary>Account control and network</summary><p>{c.network==='pudge-testnet'?'Pudge testnet.':'Isolated devnet.'} Your external native account operator controls the signer, recovery and withdrawal. This is not a browser-held account. Twillby receives bounded service permission.</p><code>{c.fiber_public_key}</code></details></p>)}
 <details><summary>{connections.length?'Open owner account':'Connect an account'}</summary><form onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget),endpoint=String(form.get('endpoint'));run(async()=>{
  const account=await ownerRequest(endpoint,'/account',{});
  if(!connections.some(c=>c.endpoint===endpoint&&c.fiber_public_key===account.publicKey)){
   const challenge=await api<any>('/commerce/owner-challenges','POST',{endpoint,destination:account.publicKey,receiptKey:account.receiptKey});
   const proof=await ownerRequest(endpoint,'/invoice',{amountShannons:'1',description:challenge.description});
   await api('/commerce/owner-connect','POST',{challengeId:challenge.id,invoice:proof.invoice});
  }
  setNotice('Account control verified. Choose a service and approve its spending limit.');await load();await onChange();
 });}}><label>Account connection<select name="endpoint">{endpoints.map(e=><option key={e} value={e}>{new URL(e).hostname==='127.0.0.1'?'Local owner authority · '+new URL(e).port:e}</option>)}</select></label><p className="muted">Your account opens in a separate owner-controlled window. Enter owner permission there and review the exact terms. Twillby receives only service-specific capabilities.</p><label className="commerce-checkbox"><input type="checkbox" required/>I control this account or have its operator's authorization.</label><button>Open independent owner approval</button></form></details>
 {notice&&<p role="status">{notice}</p>}
 </section>;
}
