import type {CommerceProvider,CommercialReceipt,UsageProof} from './commerce-engine.js';

/** Operator-approved provider endpoint; browser input never selects an RPC URL. */
export class CommercialProviderClient implements CommerceProvider {
 constructor(private url:string,private credential:string){const parsed=new URL(url);if(parsed.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(parsed.hostname)||credential.length<32)throw Error('Invalid commercial provider configuration');this.url=url.replace(/\/$/,'');}
 async request<T=any>(path:string,body?:unknown,timeoutMs=15000):Promise<T>{
  const response=await fetch(this.url+path,{method:body===undefined?'GET':'POST',headers:{authorization:'Bearer '+this.credential,...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(timeoutMs),redirect:'error'});
  if(!response.ok)throw Error('Independent service provider unavailable');return await response.json() as T;
 }
 async ensure(agreement:any,offer:any){return this.request('/agreements',{id:agreement.id,kind:offer.kind,assetId:agreement.settlement_asset_id??'CKB',hostIdentity:offer.host_id,memberIdentity:agreement.member_id,rate:agreement.rate_shannons,unitSeconds:agreement.unit_seconds,maxUnits:agreement.max_units,reviewSeconds:offer.review_seconds,authority:offer.outcome_authority,requirements:offer.requirements,resourceId:offer.resource_id});}
 async prepare(agreement:any,unit:any,offer:any,externalPaymentHash?:string){await this.ensure(agreement,offer);return this.request<{invoice:string;paymentHash:string}>('/units',{id:unit.id,agreementId:agreement.id,sequence:unit.sequence,amount:unit.amount_shannons,input:unit.input,externalPaymentHash});}
 inspect(unitId:string){return this.request<CommercialReceipt>('/units/'+encodeURIComponent(unitId));}
 async usage(agreement:any,offer:any){await this.ensure(agreement,offer);return this.request<UsageProof>('/agreements/'+encodeURIComponent(agreement.id)+'/usage',{});}
 async decide(unitId:string,decision:'settle'|'cancel',authority:string,externalPreimage?:string){await this.request('/units/'+encodeURIComponent(unitId)+'/decision',{decision,authority,externalPreimage});}
 async stop(agreementId:string){await this.request('/agreements/'+encodeURIComponent(agreementId)+'/stop',{});}
}
