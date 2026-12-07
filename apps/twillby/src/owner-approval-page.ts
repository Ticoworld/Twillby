/** Served exclusively by the owner authority, never by the product frontend. */
export const ownerApprovalPage=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Owner account approval</title></head><body><main><h1>External native account approval</h1><p>This separate account authority controls a native signer. This is not a browser-owned wallet. Verify this window's address before entering permission.</p><p id="source"></p><h2>Exact requested terms</h2><pre id="terms"></pre><form id="approval"><label>Owner permission <input id="permission" type="password" autocomplete="off" required></label><button id="approve" disabled>Approve exact request</button><button id="decline" type="button">Decline</button></form><p id="status" role="status"></p><hr><h2>Direct Stop and recovery</h2><p>Stop future spending without Twillby. Already committed payments remain reserved and reconcilable.</p><form id="stop"><label>Authorization ID <input id="authorization" required></label><label>Owner permission <input id="stop-permission" type="password" autocomplete="off" required></label><button>Stop future spending</button></form></main><script src="/wallet.js"></script></body></html>`;
export function ownerApprovalScript(productOrigin:string,networkName='isolated-devnet'){return String.raw`
'use strict';
const productOrigin=${JSON.stringify(productOrigin)};
let request=null;
const status=document.getElementById('status');
const reply=(result,error)=>{if(window.opener&&request)window.opener.postMessage({type:'owner-result',nonce:request.nonce,result,error},productOrigin);};
window.addEventListener('message',event=>{
 if(event.origin!==productOrigin||event.source!==window.opener||event.data?.type!=='owner-request'||request)return;
 if(!['/account','/invoice','/authorize'].includes(event.data.path))return;
 request=event.data;
 document.getElementById('source').textContent='Requesting product: '+event.origin;
 const body=request.body;
 document.getElementById('terms').textContent=JSON.stringify(body,null,2);
 if(request.path==='/authorize'){
  const t=body.terms;
  const ckb=value=>{const n=BigInt(value);return (n/100000000n).toString()+'.'+(n%100000000n).toString().padStart(8,'0')+' CKB';};
  document.getElementById('terms').textContent+='\nFee-inclusive total cap: '+ckb(t.cap)+'\nPrice per unit: '+ckb(t.rate)+'\nMaximum fee per unit: '+ckb(t.maxFee)+'\nAsset: CKB; network: ${networkName}.\nApproval permits only this immutable agreement until its displayed expiry.';
 }
 document.getElementById('approve').disabled=false;
});
const ready=setInterval(()=>{if(window.opener&&!request)window.opener.postMessage({type:'owner-ready'},productOrigin);else clearInterval(ready);},300);
async function ownerFetch(path,body,permission){const response=await fetch(path,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+permission},body:JSON.stringify(body),redirect:'error'});if(!response.ok)throw Error('Owner operation rejected; check the original authorization.');return response.json();}
document.getElementById('approval').addEventListener('submit',async event=>{
 event.preventDefault();if(!request)return;document.getElementById('approve').disabled=true;
 try{const permission=document.getElementById('permission');const result=await ownerFetch(request.path,request.body,permission.value);permission.value='';reply(result);status.textContent='Approved. You may return to Twillby. Keep this window for direct Stop.';}catch(error){status.textContent=error.message;document.getElementById('approve').disabled=false;}
});
document.getElementById('decline').addEventListener('click',()=>{reply(null,true);status.textContent='Declined.';document.getElementById('approve').disabled=true;});
document.getElementById('stop').addEventListener('submit',async event=>{event.preventDefault();try{const permission=document.getElementById('stop-permission');await ownerFetch('/owner-stop',{authorizationId:document.getElementById('authorization').value},permission.value);permission.value='';status.textContent='Future spending stopped. Committed payments continue reconciliation.';}catch(error){status.textContent=error.message;}});
`;}
