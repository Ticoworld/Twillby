import {api} from './api.js';
let approvedEndpoints:string[]|undefined;
for(const storageKey of Object.keys(sessionStorage))if(storageKey.startsWith('twillby:owner-permission:'))sessionStorage.removeItem(storageKey);
// Master permission is entered only at the independently served owner origin.
function openApprovalWindow(browser: boolean) {
 const name=browser?'twillby-independent-member-account':'twillby-owner-approval';
 const popup=window.open('',name,'popup,width=820,height=840');
 if(!popup)throw Error('Allow the owner approval window to continue.');
 return popup;
}

// The window is reserved while the click still has browser activation.
export async function ownerRequest(endpoint:string,path:string,body:unknown,browser=false,popup=openApprovalWindow(browser)):Promise<any>{
 if(browser){
  const settings=await api<any>('/member/browser-wallet/settings');
  if(!settings.enabled||settings.walletOrigin!==endpoint)throw Error('Choose the independently enrolled browser wallet.');
 }else{
  const approved=approvedEndpoints??=await api<string[]>('/commerce/owner-endpoints');
  if(!approved.includes(endpoint))throw Error('Choose an approved account connection.');
 }
 if(!['/account','/invoice','/authorize'].includes(path))throw Error('Owner approval operation rejected');
 const destination=new URL(browser?'/account':'/wallet',endpoint);
 return new Promise((resolve,reject)=>{
  const nonce=crypto.randomUUID();
  let sent=false;
  const cleanup=()=>{window.removeEventListener('message',receive);clearInterval(probe);clearTimeout(timeout);};
  const receive=(event:MessageEvent)=>{
   if(event.origin!==destination.origin||event.source!==popup)return;
   if(event.data?.type==='owner-ready'&&!sent){sent=true;popup.postMessage({type:'owner-request',nonce,path,body},destination.origin);}
   if(event.data?.type==='owner-result'&&event.data.nonce===nonce){
    cleanup();
    if(event.data.error)reject(Error('Owner approval declined or unavailable.'));
    else resolve(event.data.result);
   }
  };
  window.addEventListener('message',receive);
  const ask=()=>{
   if(popup.closed){cleanup();reject(Error('Owner approval window closed.'));}
   else if(!sent)popup.postMessage({type:'owner-ready-query'},destination.origin);
  };
  const probe=setInterval(ask,350);
  const timeout=setTimeout(()=>{cleanup();reject(Error('Owner approval timed out; check the original authorization before retrying.'));},300000);
  // Keep the unlocked signer when reusing this tab's wallet. Navigate an empty
  // window only after both the destination and the message listener are ready.
  try{if(!browser||popup.location.href==='about:blank')popup.location.replace(destination.href);}catch{/* Existing cross-origin owner window. */}
 });
}
const connections=new Map<string,any>();
async function connection(agreement:any){if(connections.has(agreement.member_account_id))return connections.get(agreement.member_account_id);const list=await api<any[]>('/commerce/owner-connections'),found=list.find(c=>c.account_id===agreement.member_account_id);if(!found)throw Error('Reconnect your owner account to continue. Existing payment receipts remain protected.');connections.set(agreement.member_account_id,found);return found;}
const scopeKey=(id:string)=>'twillby:owner-service-scopes:'+id;
export async function prepareOwnerService(agreement:any){
 if(agreement.funding!=='personal')return;
 if(agreement.owner_grant_bound&&sessionStorage.getItem(scopeKey(agreement.id)))return;
 const popup=openApprovalWindow(true);
 const started=performance.now();
 const c=await connection(agreement);
 const saved='twillby:owner-expiry:'+agreement.id;
 let expiresAt=localStorage.getItem(saved);if(!expiresAt){expiresAt=new Date(Date.now()+3600000).toISOString();localStorage.setItem(saved,expiresAt);}
 const terms={id:agreement.id,origin:location.origin,memberId:agreement.member_id,providerKey:agreement.destination,kind:agreement.kind,rate:agreement.rate_shannons,maxFee:agreement.max_fee_shannons,cap:agreement.cap_shannons,maxUnits:agreement.max_units,unitSeconds:agreement.unit_seconds,expiresAt};
 const grant=await ownerRequest(c.wallet_origin??c.endpoint,'/authorize',{terms,confirm:true},Boolean(c.wallet_origin),popup);
 if(!agreement.owner_grant_bound)await api('/commerce/agreements/'+agreement.id+'/owner-grant','POST',grant);
 sessionStorage.setItem(scopeKey(agreement.id),JSON.stringify({consentToken:grant.consentToken,observationToken:grant.observationToken}));
 performance.measure('twillby.wallet.approval',{start:started,end:performance.now()});
}
async function scopedRequest(agreement:any,path:string,scope:'consentToken'|'observationToken'){
 const c=await connection(agreement),scopes=JSON.parse(sessionStorage.getItem(scopeKey(agreement.id))||'null');
 if(!scopes?.[scope])throw Error('Approve this service in your owner account window first.');
 const response=await fetch((c.public_endpoint??c.endpoint)+path,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+scopes[scope]},body:JSON.stringify({authorizationId:agreement.id}),redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Owner service authorization has stopped.');return response.json();
}
export async function ownerServiceConsent(agreement:any){if(agreement.funding!=='personal')return {};await prepareOwnerService(agreement);return {ownerConsent:await scopedRequest(agreement,'/scoped-consent','consentToken')};}
export async function stopOwnerService(agreement:any){if(agreement?.funding!=='personal')return;await scopedRequest(agreement,'/stop','observationToken');}
