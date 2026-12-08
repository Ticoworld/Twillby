import type {Pool} from 'pg';
import {createPublicKey,verify} from 'node:crypto';
const sameScript=(a:any,b:any)=>a&&b&&['code_hash','hash_type','args'].every(k=>a[k]===b[k])&&Object.keys(a).length===3;
const hash=/^0x[0-9a-f]{64}$/;
type FundingLock = {code_hash: string; hash_type: string; args: string};
export type MemberFundingLocks = Record<string,FundingLock>;
const enrollmentIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
type Rpc=(method:string,params:unknown[],credential:string)=>Promise<any>;
const maximumSponsorDebit = 10_001_000_000n;
export type SponsorAdmission = { lifetimeBudgetShannons: string; approvedEnrollments: string[] };
const closedAdmission: SponsorAdmission = { lifetimeBudgetShannons: '0', approvedEnrollments: [] };
/** Infrastructure commitment only, not an owner spending grant. Public callers
 * cannot choose funding identity, asset, LSP, contribution or exit destination.
 * An operator separately reviews/signs the exact public transaction offline.
 */
export class BrowserWalletProvisioning{
 private readonly approvedEnrollments: Set<string>;
 private readonly sponsorBudget: bigint;

 constructor(private pool:Pool,private lspKey:string,private sponsorLock:any,private maxMembers:number,private rpc:Rpc,admission:SponsorAdmission=closedAdmission,private memberFundingLocks:MemberFundingLocks={}){
  if(!Number.isInteger(maxMembers)||maxMembers<1||maxMembers>100||!/^(02|03)[0-9a-f]{64}$/.test(lspKey)||!sameScript(sponsorLock,sponsorLock)||sponsorLock.code_hash!=='0x9bd7e06f3ecf4be0f2fcd2188b23f1b9fcc88e5d4b65a8637b17723bbda3cce8'||sponsorLock.hash_type!=='type'||!/^0x[0-9a-f]{40}$/.test(sponsorLock.args))throw Error('Explicit bounded infrastructure enrollment required');
  if(typeof admission.lifetimeBudgetShannons!=='string'||!/^\d{1,19}$/.test(admission.lifetimeBudgetShannons)||!Array.isArray(admission.approvedEnrollments)||admission.approvedEnrollments.some(id=>typeof id!=='string'||!enrollmentIdPattern.test(id)))throw Error('Invalid sponsor admission policy');
  this.sponsorBudget=BigInt(admission.lifetimeBudgetShannons);
  this.approvedEnrollments=new Set(admission.approvedEnrollments);
  if(!memberFundingLocks||Array.isArray(memberFundingLocks)||typeof memberFundingLocks!=='object'||
    Object.entries(memberFundingLocks).some(([id,lock])=>!enrollmentIdPattern.test(id)||!sameScript(lock,lock)||
      sameScript(lock,sponsorLock)||lock.code_hash!==sponsorLock.code_hash||lock.hash_type!=='type'||!/^0x[0-9a-f]{40}$/.test(lock.args)))throw Error('Invalid member-funded admission policy');
 }
 async open(tenant:string,request:any,credential:string){
  const allowed=['pubkey','public','funding_amount','funding_udt_type_script','shutdown_script','funding_lock_script','funding_lock_script_cell_deps','commitment_delay_epoch','commitment_fee_rate','funding_fee_rate','tlc_expiry_delta','tlc_min_value','tlc_fee_proportional_millionths','max_tlc_value_in_flight','max_tlc_number_in_flight','external_channel_signer'];
  if(!request||Object.keys(request).some(k=>!allowed.includes(k))||request.pubkey!==this.lspKey||request.public!==false||request.funding_amount!=='0x2540be400'||request.funding_udt_type_script!==null||request.commitment_delay_epoch!=='0x10000000001'||request.commitment_fee_rate!=='0x3e8'||!request.external_channel_signer||JSON.stringify(request.external_channel_signer).length>16000||allowed.filter(k=>!['pubkey','public','funding_amount','shutdown_script','funding_lock_script','commitment_delay_epoch','commitment_fee_rate','external_channel_signer'].includes(k)).some(k=>request[k]!==null))throw Error('Channel terms exceed the enrolled infrastructure policy');
  const client=await this.pool.connect();let enrollment;
  try{await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['wallet-provisioning:'+this.lspKey]);enrollment=(await client.query("SELECT id,admission FROM browser_wallet_enrollments WHERE tenant_id=$1 AND state='registered' FOR UPDATE",[tenant])).rows[0];
   if(!enrollment||!sameScript(request.shutdown_script,enrollment.admission.exitScript))throw Error('Registered member exit destination differs');
   const sponsored=sameScript(request.funding_lock_script,this.sponsorLock);
   const prior=(await client.query('SELECT *,request=$2::jsonb AS exact FROM browser_wallet_provisionings WHERE enrollment_id=$1',[enrollment.id,JSON.stringify(request)])).rows[0];
   if(prior){if(!prior.exact||!prior.result)throw Error('Original channel opening needs reconciliation; do not repeat it');await client.query('COMMIT');return prior.result;}
   if(sponsored&&!this.approvedEnrollments.has(enrollment.id))throw Error('This enrollment has no organizer subsidy approval');
   if(!sponsored&&!sameScript(request.funding_lock_script,this.memberFundingLocks[enrollment.id]))throw Error('Member-funded activation has no LSP admission');
   const counts=(await client.query(
    "SELECT count(*) AS total,count(*) FILTER (WHERE request->'funding_lock_script'=$2::jsonb) AS sponsored FROM browser_wallet_provisionings WHERE lsp_key=$1",
    [this.lspKey,JSON.stringify(this.sponsorLock)]
   )).rows[0];
   if(BigInt(counts.total)>=BigInt(this.maxMembers)||sponsored&&(BigInt(counts.sponsored)+1n)*maximumSponsorDebit>this.sponsorBudget)throw Error('Authorized infrastructure enrollment budget exhausted');
   await client.query("INSERT INTO browser_wallet_provisionings(enrollment_id,tenant_id,lsp_key,request,state) VALUES($1,$2,$3,$4,'opening')",[enrollment.id,tenant,this.lspKey,JSON.stringify(request)]);await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  try{let result;
   try{result=await this.rpc('open_channel_with_external_funding',[request],credential);}catch{
    await this.pool.query("UPDATE browser_wallet_provisionings SET state='ambiguous' WHERE enrollment_id=$1 AND state='opening'",[enrollment.id]);
    const claim=await this.pool.query("UPDATE browser_wallet_provisionings SET response_recovery_claimed_at=now() WHERE enrollment_id=$1 AND state='ambiguous' AND result IS NULL AND channel_id IS NULL AND funding_claimed_at IS NULL AND response_recovery_claimed_at IS NULL RETURNING enrollment_id",[enrollment.id]);
    if(!claim.rowCount)throw Error('Original opening response recovery already claimed');
    // RC2 b6f722f rpc/channel.rs owns a durable opening keyed by the original
    // external signer. Its explicit same-request recovery returns that opening.
    // Neither submit_signed_funding_tx nor any payment uses this retry path.
    result=await this.rpc('open_channel_with_external_funding',[request],credential);
   }
   if(!hash.test(result?.channel_id)||!result.unsigned_funding_tx)throw Error('Invalid native opening response');await this.pool.query("UPDATE browser_wallet_provisionings SET state='acknowledged',channel_id=$2,result=$3 WHERE enrollment_id=$1 AND state IN ('opening','ambiguous')",[enrollment.id,result.channel_id,JSON.stringify(result)]);return result;}
  catch{await this.pool.query("UPDATE browser_wallet_provisionings SET state='ambiguous' WHERE enrollment_id=$1 AND state='opening'",[enrollment.id]);throw Error('Original native opening needs reconciliation; do not create another');}
 }
 async status(tenant:string){
  const row=(await this.pool.query("SELECT state,channel_id,signed_funding_tx,funding_tx_hash,CASE WHEN request->'funding_lock_script'=$2::jsonb THEN 'sponsored' ELSE 'member' END AS funding_mode FROM browser_wallet_provisionings WHERE tenant_id=$1",[tenant,JSON.stringify(this.sponsorLock)])).rows[0];
  if(row)return row;
  const enrollment=(await this.pool.query("SELECT id FROM browser_wallet_enrollments WHERE tenant_id=$1 AND state='registered'",[tenant])).rows[0];
  return {state:'not-requested',sponsorApproved:Boolean(enrollment&&this.approvedEnrollments.has(enrollment.id)),memberFundingLock:enrollment?this.memberFundingLocks[enrollment.id]:undefined};
 }
 async ready(tenant:string,message:any){
  if(!message||typeof message.payload!=='string'||message.payload.length>8000||!/^[A-Za-z0-9_-]{86}$/.test(message.signature))throw Error('Signed member opening-exit verification required');
  const row=(await this.pool.query('SELECT p.channel_id,p.member_exit_ready,e.admission FROM browser_wallet_provisionings p JOIN browser_wallet_enrollments e ON e.id=p.enrollment_id WHERE p.tenant_id=$1',[tenant])).rows[0];
  if(!row||!verify(null,Buffer.from(message.payload),createPublicKey({key:Buffer.from(row.admission.receiptKey,'base64url'),format:'der',type:'spki'}),Buffer.from(message.signature,'base64url')))throw Error('Opening-exit member signature rejected');
  const data=JSON.parse(Buffer.from(message.payload,'base64url').toString());if(data.domain!=='twillby-member-opening-exit-v1'||data.tenantId!==tenant||data.channelId!==row.channel_id||!hash.test(data.fundingTxHash)||data.localExitVerified!==true||data.localVersion!==1||Object.keys(data).sort().join(',')!=='channelId,domain,fundingTxHash,localExitVerified,localVersion,tenantId')throw Error('Member opening-exit verification differs');
  if(row.member_exit_ready?.payload===message.payload&&row.member_exit_ready?.signature===message.signature)return {recorded:true};
  const saved=await this.pool.query("UPDATE browser_wallet_provisionings SET member_exit_ready=$2 WHERE tenant_id=$1 AND state='acknowledged' AND (member_exit_ready IS NULL OR member_exit_ready=$2::jsonb) RETURNING channel_id",[tenant,JSON.stringify(message)]);if(!saved.rowCount)throw Error('Opening exit verification already bound or funding progressed');return {recorded:true};
 }
 async submit(tenant:string,input:any,credential:string){
  if(!input||Object.keys(input).sort().join(',')!=='channel_id,signed_funding_tx'||!hash.test(input.channel_id))throw Error('Exact approved channel funding required');
  const signed=JSON.stringify(input.signed_funding_tx);
  const client=await this.pool.connect();
  let fundingHash:string;
  try{
   await client.query('BEGIN');
   // Member funding can add witnesses only. The signed exit proof binds the
   // hash of the original transaction. Native validation checks the witnesses.
   const memberFunding=(await client.query(`SELECT p.member_exit_ready FROM browser_wallet_provisionings p
    WHERE p.tenant_id=$1 AND p.channel_id=$2
     AND p.state='acknowledged' AND p.member_exit_ready IS NOT NULL
     AND p.request->'funding_lock_script'<>$4::jsonb
     AND p.request->'funding_lock_script'=($5::jsonb -> p.enrollment_id::text)
     AND jsonb_typeof($3::jsonb->'witnesses')='array' AND $3::jsonb->'witnesses'<>p.result->'unsigned_funding_tx'->'witnesses'
     AND ($3::jsonb - 'witnesses'::text)=(jsonb_extract_path(p.result,'unsigned_funding_tx') - 'witnesses'::text)
    FOR UPDATE`,[tenant,input.channel_id,signed,JSON.stringify(this.sponsorLock),JSON.stringify(this.memberFundingLocks)])).rows[0];
   if(memberFunding){
    const proof=JSON.parse(Buffer.from(memberFunding.member_exit_ready.payload,'base64url').toString('utf8'));
    await client.query("UPDATE browser_wallet_provisionings SET state='funding_approved',signed_funding_tx=$3,funding_tx_hash=$4 WHERE tenant_id=$1 AND channel_id=$2",[tenant,input.channel_id,signed,proof.fundingTxHash]);
   }
   const result=await client.query("UPDATE browser_wallet_provisionings SET state='funding_claimed',funding_claimed_at=now() WHERE tenant_id=$1 AND channel_id=$2 AND state='funding_approved' AND signed_funding_tx=$3::jsonb RETURNING funding_tx_hash",[tenant,input.channel_id,signed]);
   if(!result.rowCount)throw Error('Funding already claimed or not independently approved; reconcile only');
   fundingHash=result.rows[0].funding_tx_hash;
   await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  // Lost acknowledgements retain the durable one-shot claim.
  const response=await this.rpc('submit_signed_funding_tx',[input],credential);if(response.funding_tx_hash!==fundingHash)throw Error('Funding acknowledgement differs; reconcile the original transaction');return response;
 }
}
