import express from 'express';import type {Pool} from 'pg';
import {BrowserOwnerSigner} from './browser-owner-signer.js';import {OwnerWalletAuthority} from './owner-wallet-authority.js';
import {AuthorizedTreasury} from './authorized-treasury.js';import {refreshPhysicalTreasuryObservation} from './physical-treasury.js';
import type {HostedAccountViews} from './hosted-account-view.js';import type {TreasuryAdapter} from './treasury.js';import type {TestNetwork} from './test-network.js';
/** The broker coordinates existing exact owner commitments. It has no browser
 * root/receipt key and NEVER executes a native payment. Only the independently
 * unlocked wallet can dispatch an approved command and sign financial receipts. */
export class HostedOwnerAuthorities{
 constructor(private pool:Pool,private registry:Pick<Pool,'query'>,private views:HostedAccountViews,private decoder:Pick<TreasuryAdapter,'decodeInvoice'>,private network:TestNetwork,private productOrigin:string,private capabilityKey:Buffer){if(capabilityKey.length!==32||new URL(productOrigin).protocol!=='https:')throw Error('Independent owner broker configuration required');}
 private async account(tenant:string){
  if(!/^[0-9a-f]{64}$/.test(tenant))throw Error('Registered owner tenant required');
  const a=(await this.pool.query(`SELECT b.*,p.node_public_key,e.invoice_key FROM browser_owner_identities b JOIN physical_treasury_accounts p ON p.id=b.physical_account_id JOIN browser_wallet_enrollments e ON e.tenant_id=b.tenant_id WHERE b.tenant_id=$1 AND e.state='registered' AND b.member_id=e.member_id AND b.receipt_key=e.receipt_key AND b.root_public_key=e.root_public_key AND p.node_public_key=e.invoice_key AND b.network_genesis=$2 AND p.network_genesis=$2`,[tenant,this.network.genesis])).rows[0];if(!a)throw Error('Independently admitted browser owner unavailable');return a;
 }
 private async service(tenant:string){
  const a=await this.account(tenant),identity={genesis:this.network.genesis,publicKey:a.invoice_key,asset:'CKB' as const},signer=new BrowserOwnerSigner(this.pool,a.physical_account_id,a.receipt_key,this.capabilityKey);
  const refresh=()=>refreshPhysicalTreasuryObservation(this.pool,a.physical_account_id,async()=>{const v=await this.views.observe(a.member_id,a.invoice_key);return {availableShannons:v.localShannons,observedAt:v.observedAt};},identity);
  const adapter=():TreasuryAdapter=>({decodeInvoice:invoice=>this.decoder.decodeInvoice(invoice),capacity:async()=>{const v=await this.views.observe(a.member_id,a.invoice_key),held=String((await this.pool.query('SELECT held::text AS held FROM physical_budget_totals($1)',[a.physical_account_id])).rows[0].held),available=BigInt(v.localShannons)-BigInt(held);return {available:available>0n?available.toString():'0',reserved:held,observedAt:v.observedAt};},
   payAuthorized:async input=>{const bound=(await this.pool.query(`SELECT 1 FROM owner_wallet_units u JOIN owner_wallet_authorizations w ON w.id=u.authorization_id JOIN treasury_dispatch_claims c ON c.source_kind='owner_unit' AND c.source_id=u.id WHERE u.id=$1 AND u.invoice=$2 AND u.payment_hash=$3 AND u.amount_shannons=$4 AND u.max_fee_shannons=$5 AND w.provider_key=$6 AND w.physical_account_id=$7 AND c.state='claimed' AND c.dispatch_claimed_at IS NOT NULL`,[input.reference,input.invoice,input.paymentHash,input.amount,input.maxFee,input.destination,a.physical_account_id])).rowCount;
    return {state:'ambiguous',evidence:{paymentHash:input.paymentHash,walletCommandAvailable:Boolean(bound)}};},
   reconcile:(_reference,hash)=>this.views.payment(a.member_id,a.invoice_key,hash)});
  const authority=new OwnerWalletAuthority(this.pool,a.physical_account_id,a.invoice_key,this.network.genesis,signer,()=>new AuthorizedTreasury(adapter(),this.pool,this.registry,identity,a.physical_account_id),refresh,7000);
  return {a,signer,authority};
 }
 async wallet(tenant:string,operation:string,body:any){
  const {a,signer,authority}=await this.service(tenant);
  if(operation==='authorize'){if(!a.enabled||body.terms?.memberId!==a.member_id||body.terms?.origin!==this.productOrigin)throw Error('Owner terms account or origin differs');return authority.authorize(body.terms,body.confirm);}
  if(operation==='messages')return signer.pending();
  if(operation==='signature')return signer.submit(String(body.id),String(body.signature));
  if(operation==='commands')return (await this.pool.query(`SELECT u.id,u.authorization_id,u.sequence,u.invoice,u.payment_hash,u.amount_shannons::text,u.max_fee_shannons::text,w.provider_key,w.kind,w.state AS authorization_state FROM owner_wallet_units u JOIN owner_wallet_authorizations w ON w.id=u.authorization_id JOIN treasury_dispatch_claims c ON c.source_kind='owner_unit' AND c.source_id=u.id WHERE w.physical_account_id=$1 AND c.physical_account_id=$1 AND c.state='claimed' AND c.dispatch_claimed_at IS NOT NULL AND u.state IN ('dispatching','ambiguous') ORDER BY w.created_at,u.sequence LIMIT 20`,[a.physical_account_id])).rows;
  if(operation==='stop')return authority.stop(String(body.authorizationId),signer.token(String(body.authorizationId),'observe'));
  throw Error('Owner wallet operation unavailable');
 }
 private async forAuthorization(id:string){
  if(!/^[0-9a-f-]{36}$/.test(id))throw Error('Exact owner authorization required');const row=(await this.pool.query('SELECT b.tenant_id FROM owner_wallet_authorizations a JOIN browser_owner_identities b ON b.physical_account_id=a.physical_account_id WHERE a.id=$1 AND a.origin=$2',[id,this.productOrigin])).rows[0];if(!row)throw Error('Browser authorization unavailable');return this.service(row.tenant_id);
 }
 async scoped(operation:string,body:any,token:string){
  const {authority}=await this.forAuthorization(body.authorizationId);
  if(operation==='scoped-consent')return authority.scopedConsent(body.authorizationId,token);
  if(operation==='stop')return authority.stop(body.authorizationId,token);
  if(operation==='payment')return authority.pay(body.authorizationId,token,body);
  if(operation==='receipt')return authority.receipt(body.authorizationId,body.unitId,token,body.paymentHash);
  throw Error('Scoped owner operation unavailable');
 }
 async reconcile(){for(const row of (await this.pool.query('SELECT tenant_id FROM browser_owner_identities')).rows){try{await (await this.service(row.tenant_id)).authority.reconcile();}catch{/* Preserve unavailable owners and existing holds. */}}}
}
export function hostedOwnerPrivateServer(owners:HostedOwnerAuthorities,port:number,productOrigin:string){
 if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Separate private owner listener required');const app=express();app.disable('x-powered-by');app.use((req,res,next)=>{res.set('Cache-Control','no-store');if(req.get('host')!=='127.0.0.1:'+port||req.get('origin')!==productOrigin)return res.status(403).end();next();});app.use(express.json({limit:'24kb'}));
 for(const operation of ['payment','receipt','stop','scoped-consent'])app.post('/'+operation,async(req,res)=>{try{return res.json(await owners.scoped(operation,req.body,req.get('authorization')?.replace(/^Bearer /,'')??''));}catch{return res.status(409).json({error:'Original owner operation requires reconciliation'});}});
 app.use((_req,res)=>res.status(404).end());return app;
}
