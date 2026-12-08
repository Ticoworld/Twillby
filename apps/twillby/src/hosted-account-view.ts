import express from 'express';import {createHmac,timingSafeEqual} from 'node:crypto';import type {Pool} from 'pg';
import type {HostedWalletEnrollment} from './hosted-wallet-enrollment.js';import type {TestNetwork} from './test-network.js';import type {MemberAccountObserver} from './member-account-observer.js';import type {PaymentResult} from './treasury.js';import {isUnresolvedFiberTlc} from './fiber-tlc-state.js';
const hash=/^0x[0-9a-f]{64}$/,key=/^(02|03)[0-9a-f]{64}$/,uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Rpc=(method:string,params:unknown[])=>Promise<any>;
/** Native receiver namespace, not a fabricated member node_info. There is no
 * signing key, payment dispatch or caller-selected RPC method in this service. */
export class HostedAccountViews{
 constructor(private pool:Pool,private network:TestNetwork,private lspKey:string,private host:Rpc,private delivery:Rpc,private credentials:Pick<HostedWalletEnrollment,'tenantCredential'>,private tenantRpc:(credential:string,method:string,params:unknown[])=>Promise<any>){}
 private async account(member:string,publicKey:string){
  if(!uuid.test(member)||!key.test(publicKey))throw Error('Bound member identity required');const info=await this.host('node_info',[]);if(info.chain_hash!==this.network.genesis||String(info.pubkey).replace(/^0x/,'')!==this.lspKey)throw Error('Hosted account network or LSP differs');
  const row=(await this.pool.query("SELECT e.*,p.channel_id AS provisioned_channel,p.member_exit_ready,p.funding_tx_hash AS approved_funding_hash,p.funding_claimed_at FROM browser_wallet_enrollments e LEFT JOIN browser_wallet_provisionings p ON p.enrollment_id=e.id AND p.verified_close_hash IS NULL AND p.abandoned_at IS NULL WHERE e.member_id=$1 AND e.invoice_key=$2 AND e.network=$3 AND e.state='registered'",[member,publicKey,this.network.code])).rows[0];if(!row)throw Error('Verified hosted account not enrolled');return row;
 }
 private verifiedFunding(account:any){return Boolean(account.member_exit_ready&&account.funding_claimed_at&&hash.test(account.approved_funding_hash)&&hash.test(account.provisioned_channel));}
 private ownedChannel(account:any,channel:any){return this.verifiedFunding(account)&&channel.channel_id===account.provisioned_channel&&channel.channel_outpoint===account.approved_funding_hash+'00000000'&&channel.is_acceptor===false&&String(channel.pubkey).replace(/^0x/,'')===this.lspKey;}
 private async rpc(account:any,method:string,params:unknown[]){return this.tenantRpc(await this.credentials.tenantCredential(account.tenant_id),method,params);}
 async observe(member:string,publicKey:string){
  const account=await this.account(member,publicKey),result=await this.rpc(account,'list_channels',[{include_closed:true}]);if(!Array.isArray(result.channels))throw Error('Hosted account channel observation unavailable');let inbound=0n,local=0n;const channelIds:string[]=[];
  for(const channel of result.channels){if(!this.ownedChannel(account,channel)||channel.state?.state_name!=='ChannelReady'||!channel.enabled||channel.funding_udt_type_script||(channel.pending_tlcs||[]).some(isUnresolvedFiberTlc))continue;const l=BigInt(channel.local_balance),r=BigInt(channel.remote_balance);if(l<0n||r<0n)throw Error('Invalid hosted account capacity');local+=l;inbound+=r;channelIds.push(channel.channel_id);}
  return {publicKey,network:this.network.code,inboundShannons:inbound.toString(),localShannons:local.toString(),observedAt:new Date().toISOString(),channelIds};
 }
 async payment(member:string,publicKey:string,paymentHash:string):Promise<PaymentResult>{
  if(!hash.test(paymentHash))throw Error('Invalid account payment hash');const account=await this.account(member,publicKey);if(!this.verifiedFunding(account))return {state:'ambiguous'};
  try{const result=await this.rpc(account,'get_payment',[{payment_hash:paymentHash}]),channels=await this.rpc(account,'list_channels',[{include_closed:true}]);if(result.payment_hash!==paymentHash||!Array.isArray(channels.channels))return {state:'ambiguous'};
   if(channels.channels.some((c:any)=>(c.pending_tlcs||[]).some((t:any)=>t.payment_hash===paymentHash&&isUnresolvedFiberTlc(t))))return {state:'pending'};
   if(result.status==='Failed')return {state:'failed',evidence:{paymentHash}};
   if(result.status==='Success'&&typeof result.fee==='string'&&/^(?:0x[0-9a-f]+|[0-9]+)$/.test(result.fee))return {state:'settled',fee:BigInt(result.fee).toString(),evidence:{paymentHash,namespace:'registered-browser-tenant',observedAt:new Date().toISOString()}};
   return {state:'pending'};
  }catch{return {state:'ambiguous'};}
 }
 async incoming(member:string,publicKey:string,paymentHash:string,amount:string,senderState:'settled'|'failed'){
  if(!hash.test(paymentHash)||!/^\d{1,19}$/.test(amount)||!['settled','failed'].includes(senderState))throw Error('Exact reward confirmation required');const account=await this.account(member,publicKey);if(!this.verifiedFunding(account))throw Error('Member-approved channel funding is not verified');const invoice=await this.rpc(account,'get_invoice',[{payment_hash:paymentHash}]),channels=await this.rpc(account,'list_channels',[{include_closed:true}]),destination=invoice.invoice?.data?.attrs?.find((a:any)=>a.payee_public_key)?.payee_public_key;
  if(!invoice.invoice?.signature||invoice.invoice.currency!==this.network.currency||invoice.invoice.data.payment_hash!==paymentHash||String(destination).replace(/^0x/,'')!==publicKey||BigInt(invoice.invoice.amount).toString()!==amount||!Array.isArray(channels.channels)||channels.channels.some((c:any)=>(c.pending_tlcs||[]).some((t:any)=>t.payment_hash===paymentHash&&isUnresolvedFiberTlc(t))))throw Error('Reward receiver invoice or TLC unresolved');
  if(senderState==='settled'){
   if(invoice.status!=='Paid')throw Error('Member invoice is not paid');const delivered=await this.delivery('lsp_get_payment_delivery',[{payment_hash:paymentHash}]);
   if(delivered.status!=='succeeded'||delivered.tenant_id!==account.tenant_id||delivered.payment_hash!==paymentHash||delivered.private_channel_id!==account.provisioned_channel)throw Error('Hosted delivery is not independently confirmed');
  }else if(!['Open','Cancelled','Expired'].includes(invoice.status))throw Error('Held or paid member receipt prevents failed-payout release');
  return {confirmed:true,destination:publicKey,paymentHash,status:invoice.status,amount,currency:this.network.currency,genesis:this.network.genesis,namespace:'registered-browser-tenant',observedAt:new Date().toISOString()};
 }
}
const mac=(secret:Buffer,body:string)=>createHmac('sha256',secret).update('twillby-hosted-account-view-v1\0'+body).digest('base64url');
/** Private loopback listener only. Its shared credential grants these fixed read
 * views, never tenant execution, invoice creation, registration or wallet signing. */
export function hostedAccountViewServer(views:HostedAccountViews,secret:Buffer,port:number){
 if(secret.length!==32||!Number.isInteger(port)||port<1024||port>65535)throw Error('Protected private observation configuration required');const app=express();app.disable('x-powered-by');
 app.use((req,res,next)=>{res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});if(req.get('host')!=='127.0.0.1:'+port||req.get('origin'))return res.status(403).end();next();});
 app.use(express.json({limit:'8kb',verify:(req,_res,buffer)=>{(req as any).viewRaw=buffer.toString('utf8');}}));
 app.post('/view',async(req,res)=>{try{const raw=(req as any).viewRaw,provided=req.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];if(typeof raw!=='string'||!provided)throw Error('Read-view capability required');const a=Buffer.from(provided),b=Buffer.from(mac(secret,raw));if(!timingSafeEqual(a,b)||!Number.isSafeInteger(req.body.issuedAt)||req.body.issuedAt<Date.now()-15000||req.body.issuedAt>Date.now()+2000||Object.keys(req.body).some(k=>!['memberId','publicKey','purpose','paymentHash','amount','senderState','issuedAt'].includes(k)))throw Error('Read-view authorization rejected');const {memberId,publicKey,purpose,paymentHash,amount,senderState}=req.body;
   const result=purpose==='observe'?await views.observe(memberId,publicKey):purpose==='payment'?await views.payment(memberId,publicKey,paymentHash):purpose==='incoming'?await views.incoming(memberId,publicKey,paymentHash,amount,senderState):undefined;if(!result)throw Error('Read-view purpose unavailable');return res.json(result);
  }catch{return res.status(409).json({error:'Independent account observation unavailable'});}});
 app.use((_req,res)=>res.status(404).end());app.use((_err:unknown,_req:express.Request,res:express.Response,_next:express.NextFunction)=>res.status(400).end());return app;
}
export class HostedAccountViewClient implements MemberAccountObserver{
 constructor(private endpoint:string,private secret:Buffer,private memberId:string,private publicKey:string,private network:TestNetwork){if(!/^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(endpoint)||secret.length!==32||!uuid.test(memberId)||!key.test(publicKey))throw Error('Fixed private hosted observation required');}
 private async request(purpose:string,extra:object={}){const body=JSON.stringify({memberId:this.memberId,publicKey:this.publicKey,purpose,...extra,issuedAt:Date.now()}),response=await fetch(this.endpoint+'/view',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+mac(this.secret,body)},body,signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('Independent hosted observation unavailable');return response.json() as Promise<any>;}
 async observe(publicKey:string){if(publicKey!==this.publicKey)throw Error('Hosted account substitution');const data=await this.request('observe');if(data.publicKey!==publicKey||data.network!==this.network.code||!Number.isFinite(Date.parse(data.observedAt))||Date.now()-Date.parse(data.observedAt)>15000||Date.parse(data.observedAt)>Date.now()+2000||![data.inboundShannons,data.localShannons].every(v=>typeof v==='string'&&/^(0|[1-9][0-9]{0,18})$/.test(v)&&BigInt(v)<=9223372036854775807n)||!Array.isArray(data.channelIds)||!data.channelIds.every((id:unknown)=>typeof id==='string'&&hash.test(id)))throw Error('Hosted observation identity, time or capacity differs');return data;}
 async payment(publicKey:string,paymentHash:string):Promise<PaymentResult>{if(publicKey!==this.publicKey||!hash.test(paymentHash))throw Error('Hosted account payment substitution');const data=await this.request('payment',{paymentHash});if(!['settled','failed','pending','ambiguous'].includes(data.state)||['settled','failed'].includes(data.state)&&data.evidence?.paymentHash!==paymentHash||data.state==='settled'&&(typeof data.fee!=='string'||!/^(0|[1-9][0-9]{0,18})$/.test(data.fee)))return {state:'ambiguous'};return data;}
 async incoming(paymentHash:string,amount:string,senderState:'settled'|'failed'){if(!hash.test(paymentHash))throw Error('Invalid reward hash');const data=await this.request('incoming',{paymentHash,amount,senderState});if(data.confirmed!==true||data.destination!==this.publicKey||data.paymentHash!==paymentHash||data.amount!==amount||data.genesis!==this.network.genesis||data.currency!==this.network.currency||!Number.isFinite(Date.parse(data.observedAt))||Date.now()-Date.parse(data.observedAt)>15000||Date.parse(data.observedAt)>Date.now()+2000||(senderState==='settled'?data.status!=='Paid':!['Open','Cancelled','Expired'].includes(data.status)))throw Error('Hosted reward confirmation differs');return data;}
 async exit(_publicKey:string):Promise<{outputs:unknown[];returnedShannons:string}>{throw Error('Hosted cooperative exit observation is not qualified yet');}
}
