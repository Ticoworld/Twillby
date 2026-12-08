import React,{useEffect,useState} from 'react';
import {api} from './api.js';
import {formatShannons as fmt} from './money.js';
export function ProgrammeActivity({id,open}:{id:string;open:(agreementId:string)=>void}){
 const [items,setItems]=useState<any[]>([]);
 useEffect(()=>{let live=true;const update=async()=>{try{const value=await api<any[]>('/commerce/programmes/'+id+'/activity');if(live)setItems(value);}catch{}};void update();const timer=setInterval(()=>void update(),3000);return()=>{live=false;clearInterval(timer);};},[id]);
 return <section className="card activity"><h2>Your work, help & receipts</h2>{items.length?items.slice(0,4).map(item=><button className="row" key={item.id} onClick={()=>open(item.id)}><span><b>{item.title}</b><small>{['finished','failed'].includes(item.state)?'Finished':item.state==='authorized'?'Ready to begin':item.state==='stopping'?'Stopped · checking payments':'In progress'} · {fmt(item.spent_shannons)} · {item.funding==='personal'?'Your funds':'Community funded'}</small></span><span>↗</span></button>):<p>Your working sessions, review requests and service receipts will appear here.</p>}</section>;
}
/** Exact ledger amounts; only the drawing uses bounded integer proportions. */
export default function ProgrammeBudget({id}:{id:string}){
 const [budget,setBudget]=useState<any>(null),[stale,setStale]=useState(false);
 useEffect(()=>{let live=true;const update=async()=>{try{const value=await api<any>('/commerce/programmes/'+id+'/budget');if(live){setBudget(value);setStale(false);}}catch{if(live)setStale(true);}};void update();const timer=setInterval(()=>void update(),3000);return()=>{live=false;clearInterval(timer);};},[id]);
 if(!budget)return null;
 const allocation=BigInt(budget.allocation),spent=BigInt(budget.spent),held=BigInt(budget.reserved),tasks=BigInt(budget.task_reserved),available=allocation-spent-held-tasks;
 const slices=[{label:'Paid to providers & contributors',amount:spent,color:'#145b45'},{label:'Payments being checked',amount:held,color:'#e9a83b'},{label:'Funded opportunities',amount:tasks,color:'#6d7ed6'},{label:'Available to put to work',amount:available,color:'#e6ece7'}];let offset=0;
 return <section className="card programme-budget" aria-label="Live programme allocation"><div className="cardhead"><div><span className="eyebrow">COMMUNITY MONEY AT WORK</span><h2>{fmt(budget.allocation)} allocated</h2></div><small role="status">{stale?'Update delayed · showing last verified ledger':'Live ledger · '+new Date(budget.observedAt).toLocaleTimeString()}</small></div>
  <svg viewBox="0 0 1000 34" role="img" aria-label={slices.map(s=>s.label+': '+fmt(s.amount.toString())).join('. ')} preserveAspectRatio="none">{slices.map(s=>{const width=allocation>0n?Number(s.amount*100000n/allocation)/100:0,x=offset;offset+=width;return <rect key={s.label} x={x} y="0" width={Math.max(0,width)} height="34" fill={s.color}/>;})}</svg>
  <div className="budget-legend">{slices.map(s=><div key={s.label}><i style={{background:s.color}}/><span>{s.label}<b>{fmt(s.amount.toString())}</b></span></div>)}</div>
  {budget.outstanding_reward_shannons!=null&&<p><b>{fmt(budget.outstanding_reward_shannons)}</b> in approved rewards awaiting confirmed payout.</p>}
  <p className="muted">Programme allocation is a spending limit, separate from available payment liquidity. Personal purchases use members’ own accounts and do not reduce this allocation.</p>
  {!!budget.recent?.length&&<details><summary>Recent community expenditure</summary>{budget.recent.map((r:any)=><div className="row" key={r.id}><span>{r.label}<small>{new Date(r.at).toLocaleString()}</small></span><b>{fmt(r.amount)}</b></div>)}</details>}
 </section>;
}
