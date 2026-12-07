import {api} from './api.js';
const key=(endpoint:string)=>'twillby:owner-permission:'+endpoint;
let approvedEndpoints:string[]|undefined;
export function rememberOwnerPermission(endpoint:string,permission:string){sessionStorage.setItem(key(endpoint),permission);}
export async function ownerRequest(endpoint:string,path:string,body:unknown){
 const approved=approvedEndpoints??=await api<string[]>('/commerce/owner-endpoints');if(!approved.includes(endpoint))throw Error('Choose an approved account connection.');
 const permission=sessionStorage.getItem(key(endpoint));if(!permission)throw Error('Unlock your owner account connection before continuing.');
 const response=await fetch(endpoint+path,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+permission},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Your account could not authorize this action. Check the original service receipt before retrying.');return response.json();
}
const connections=new Map<string,any>();
async function connection(agreement:any){if(connections.has(agreement.member_account_id))return connections.get(agreement.member_account_id);const list=await api<any[]>('/commerce/owner-connections'),found=list.find(c=>c.account_id===agreement.member_account_id);if(!found)throw Error('Reconnect your owner account to continue. Existing payment receipts remain protected.');connections.set(agreement.member_account_id,found);return found;}
export async function prepareOwnerService(agreement:any){
 if(agreement.funding!=='personal')return;
 const c=await connection(agreement);
 if(agreement.owner_grant_bound)return;
 const saved='twillby:owner-expiry:'+agreement.id;
 let expiresAt=localStorage.getItem(saved);if(!expiresAt){expiresAt=new Date(Date.now()+3600000).toISOString();localStorage.setItem(saved,expiresAt);}
 const terms={id:agreement.id,origin:location.origin,memberId:agreement.member_id,providerKey:agreement.destination,kind:agreement.kind,rate:agreement.rate_shannons,maxFee:agreement.max_fee_shannons,cap:agreement.cap_shannons,maxUnits:agreement.max_units,unitSeconds:agreement.unit_seconds,expiresAt};
 const grant=await ownerRequest(c.endpoint,'/authorize',{terms,confirm:true});await api('/commerce/agreements/'+agreement.id+'/owner-grant','POST',grant);
}
export async function ownerServiceConsent(agreement:any){
 if(agreement.funding!=='personal')return {};
 await prepareOwnerService(agreement);const c=await connection(agreement);
 return {ownerConsent:await ownerRequest(c.endpoint,'/consent',{authorizationId:agreement.id})};
}
export async function stopOwnerService(agreement:any){
 if(agreement?.funding!=='personal')return;
 const c=await connection(agreement);await ownerRequest(c.endpoint,'/owner-stop',{authorizationId:agreement.id});
}
