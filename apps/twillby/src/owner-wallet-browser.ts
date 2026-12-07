import {api} from './api.js';
let approvedEndpoints:string[]|undefined;
for(const storageKey of Object.keys(sessionStorage))if(storageKey.startsWith('twillby:owner-permission:'))sessionStorage.removeItem(storageKey);
// Master permission is entered only at the independently served owner origin.
export async function ownerRequest(endpoint:string,path:string,body:unknown,browser=false):Promise<any>{
 const approved=approvedEndpoints??=await api<string[]>('/commerce/owner-endpoints');for(const value of approved)sessionStorage.removeItem('twillby:owner-permission:'+value);if(browser){const settings=await api<any>('/member/browser-wallet/settings');if(!settings.enabled||settings.walletOrigin!==endpoint)throw Error('Choose the independently enrolled browser wallet.');}else if(!approved.includes(endpoint))throw Error('Choose an approved account connection.');
 if(!['/account','/invoice','/authorize'].includes(path))throw Error('Owner approval operation rejected');
 const popup=window.open(endpoint+(browser?'/account':'/wallet'),browser?'twillby-independent-member-account':'twillby-owner-approval','popup,width=820,height=840');
 if(!popup)throw Error('Allow the owner approval window to continue.');
 return new Promise((resolve,reject)=>{
  const nonce=crypto.randomUUID();let sent=false;
  const cleanup=()=>{window.removeEventListener('message',receive);clearInterval(closed);clearTimeout(timeout);};
  const receive=(event:MessageEvent)=>{
   if(event.origin!==new URL(endpoint).origin||event.source!==popup)return;
   if(event.data?.type==='owner-ready'&&!sent){sent=true;popup.postMessage({type:'owner-request',nonce,path,body},event.origin);}
   if(event.data?.type==='owner-result'&&event.data.nonce===nonce){cleanup();if(event.data.error)reject(Error('Owner approval declined or unavailable.'));else resolve(event.data.result);}
  };
  window.addEventListener('message',receive);
  const closed=setInterval(()=>{if(popup.closed){cleanup();reject(Error('Owner approval window closed.'));}},500);
  const timeout=setTimeout(()=>{cleanup();reject(Error('Owner approval timed out; check the original authorization before retrying.'));},300000);
 });
}
const connections=new Map<string,any>();
async function connection(agreement:any){if(connections.has(agreement.member_account_id))return connections.get(agreement.member_account_id);const list=await api<any[]>('/commerce/owner-connections'),found=list.find(c=>c.account_id===agreement.member_account_id);if(!found)throw Error('Reconnect your owner account to continue. Existing payment receipts remain protected.');connections.set(agreement.member_account_id,found);return found;}
const scopeKey=(id:string)=>'twillby:owner-service-scopes:'+id;
export async function prepareOwnerService(agreement:any){
 if(agreement.funding!=='personal')return;
 const c=await connection(agreement);
 if(agreement.owner_grant_bound&&sessionStorage.getItem(scopeKey(agreement.id)))return;
 const saved='twillby:owner-expiry:'+agreement.id;
 let expiresAt=localStorage.getItem(saved);if(!expiresAt){expiresAt=new Date(Date.now()+3600000).toISOString();localStorage.setItem(saved,expiresAt);}
 const terms={id:agreement.id,origin:location.origin,memberId:agreement.member_id,providerKey:agreement.destination,kind:agreement.kind,rate:agreement.rate_shannons,maxFee:agreement.max_fee_shannons,cap:agreement.cap_shannons,maxUnits:agreement.max_units,unitSeconds:agreement.unit_seconds,expiresAt};
 const grant=await ownerRequest(c.wallet_origin??c.endpoint,'/authorize',{terms,confirm:true},Boolean(c.wallet_origin));
 if(!agreement.owner_grant_bound)await api('/commerce/agreements/'+agreement.id+'/owner-grant','POST',grant);
 sessionStorage.setItem(scopeKey(agreement.id),JSON.stringify({consentToken:grant.consentToken,observationToken:grant.observationToken}));
}
async function scopedRequest(agreement:any,path:string,scope:'consentToken'|'observationToken'){
 const c=await connection(agreement),scopes=JSON.parse(sessionStorage.getItem(scopeKey(agreement.id))||'null');
 if(!scopes?.[scope])throw Error('Approve this service in your owner account window first.');
 const response=await fetch((c.public_endpoint??c.endpoint)+path,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+scopes[scope]},body:JSON.stringify({authorizationId:agreement.id}),redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Owner service authorization has stopped.');return response.json();
}
export async function ownerServiceConsent(agreement:any){if(agreement.funding!=='personal')return {};await prepareOwnerService(agreement);return {ownerConsent:await scopedRequest(agreement,'/scoped-consent','consentToken')};}
export async function stopOwnerService(agreement:any){if(agreement?.funding!=='personal')return;await scopedRequest(agreement,'/stop','observationToken');}
