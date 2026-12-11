import {isUnresolvedFiberTlc} from './fiber-tlc-state.js';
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

 constructor(private pool:Pool,private lspKey:string,private sponsorLock:any,private maxMembers:number,private rpc:Rpc,admission:SponsorAdmission=closedAdmission,private memberFundingLocks:MemberFundingLocks={},private chain?:(method:string,params:unknown[])=>Promise<any>,private maxSelfFunded=0){
  if(!Number.isInteger(maxMembers)||maxMembers<1||maxMembers>100||!/^(02|03)[0-9a-f]{64}$/.test(lspKey)||!sameScript(sponsorLock,sponsorLock)||sponsorLock.code_hash!=='0x9bd7e06f3ecf4be0f2fcd2188b23f1b9fcc88e5d4b65a8637b17723bbda3cce8'||sponsorLock.hash_type!=='type'||!/^0x[0-9a-f]{40}$/.test(sponsorLock.args))throw Error('Explicit bounded infrastructure enrollment required');
  if(typeof admission.lifetimeBudgetShannons!=='string'||!/^\d{1,19}$/.test(admission.lifetimeBudgetShannons)||!Array.isArray(admission.approvedEnrollments)||admission.approvedEnrollments.some(id=>typeof id!=='string'||!enrollmentIdPattern.test(id)))throw Error('Invalid sponsor admission policy');
  if(!Number.isInteger(maxSelfFunded)||maxSelfFunded<0||maxSelfFunded>maxMembers)throw Error('Invalid self-funded channel limit');
  this.sponsorBudget=BigInt(admission.lifetimeBudgetShannons);
  this.approvedEnrollments=new Set(admission.approvedEnrollments);
  if(!memberFundingLocks||Array.isArray(memberFundingLocks)||typeof memberFundingLocks!=='object'||
    Object.entries(memberFundingLocks).some(([id,lock])=>!enrollmentIdPattern.test(id)||!sameScript(lock,lock)||
      sameScript(lock,sponsorLock)||lock.code_hash!==sponsorLock.code_hash||lock.hash_type!=='type'||!/^0x[0-9a-f]{40}$/.test(lock.args)))throw Error('Invalid member-funded admission policy');
 }
 private memberLock(enrollment:{id:string;admission:any}){
  const assigned=this.memberFundingLocks[enrollment.id];
  const exit=enrollment.admission?.exitScript;
  if(assigned)return assigned;
  if(this.maxSelfFunded>0&&sameScript(exit,exit)&&exit.code_hash===this.sponsorLock.code_hash&&
    exit.hash_type==='type'&&/^0x[0-9a-f]{40}$/.test(exit.args)&&!sameScript(exit,this.sponsorLock))return exit as FundingLock;
 }
 async open(tenant:string,request:any,credential:string){
  const allowed=['pubkey','public','funding_amount','funding_udt_type_script','shutdown_script','funding_lock_script','funding_lock_script_cell_deps','commitment_delay_epoch','commitment_fee_rate','funding_fee_rate','tlc_expiry_delta','tlc_min_value','tlc_fee_proportional_millionths','max_tlc_value_in_flight','max_tlc_number_in_flight','external_channel_signer'];
  if(!request||Object.keys(request).some(k=>!allowed.includes(k))||request.pubkey!==this.lspKey||request.public!==false||request.funding_amount!=='0x2540be400'||request.funding_udt_type_script!==null||request.commitment_delay_epoch!=='0x10000000001'||request.commitment_fee_rate!=='0x3e8'||!request.external_channel_signer||JSON.stringify(request.external_channel_signer).length>16000||allowed.filter(k=>!['pubkey','public','funding_amount','shutdown_script','funding_lock_script','commitment_delay_epoch','commitment_fee_rate','external_channel_signer'].includes(k)).some(k=>request[k]!==null))throw Error('Channel terms exceed the enrolled infrastructure policy');
  const client=await this.pool.connect();let enrollment;let generation=1;
  try{await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['wallet-provisioning:'+this.lspKey]);enrollment=(await client.query("SELECT id,admission FROM browser_wallet_enrollments WHERE tenant_id=$1 AND state='registered' FOR UPDATE",[tenant])).rows[0];
   if(!enrollment||!sameScript(request.shutdown_script,enrollment.admission.exitScript))throw Error('Registered member exit destination differs');
   const sponsored=sameScript(request.funding_lock_script,this.sponsorLock);
   const prior=(await client.query('SELECT *,request=$2::jsonb AS exact FROM browser_wallet_provisionings WHERE enrollment_id=$1 AND verified_close_hash IS NULL AND abandoned_at IS NULL',[enrollment.id,JSON.stringify(request)])).rows[0];
   if(prior){if(!prior.exact||!prior.result)throw Error('Original channel opening needs reconciliation; do not repeat it');await client.query('COMMIT');return prior.result;}
   generation=Number((await client.query('SELECT COALESCE(max(generation),0)+1 AS next FROM browser_wallet_provisionings WHERE enrollment_id=$1',[enrollment.id])).rows[0].next);
   if(sponsored&&generation>1)throw Error('A replacement channel must use member funding');
   if(generation>1&&(await client.query(
    "SELECT 1 FROM browser_wallet_provisionings WHERE enrollment_id=$1 AND request->'external_channel_signer'=$2::jsonb",
    [enrollment.id,JSON.stringify(request.external_channel_signer)],
   )).rowCount)throw Error('Replacement requires fresh channel signing material');
   if(sponsored&&!this.approvedEnrollments.has(enrollment.id))throw Error('This enrollment has no organizer subsidy approval');
   if(!sponsored&&!sameScript(request.funding_lock_script,this.memberLock(enrollment)))throw Error('Member-funded activation has no LSP admission');
   const counts=(await client.query(
    "SELECT count(*) FILTER (WHERE verified_close_hash IS NULL AND abandoned_at IS NULL) AS total,count(*) FILTER (WHERE request->'funding_lock_script'=$2::jsonb) AS sponsored FROM browser_wallet_provisionings WHERE lsp_key=$1",
    [this.lspKey,JSON.stringify(this.sponsorLock)]
   )).rows[0];
   if(!sponsored&&!this.memberFundingLocks[enrollment.id]){
    const used=(await client.query(`SELECT count(*) AS count FROM browser_wallet_provisionings
     WHERE lsp_key=$1 AND request->'funding_lock_script'<>$2::jsonb`,[this.lspKey,JSON.stringify(this.sponsorLock)])).rows[0];
    if(BigInt(used.count)>=BigInt(this.maxSelfFunded))throw Error('Self-funded channel capacity exhausted');
   }
   if(BigInt(counts.total)>=BigInt(this.maxMembers)||sponsored&&(BigInt(counts.sponsored)+1n)*maximumSponsorDebit>this.sponsorBudget)throw Error('Authorized infrastructure enrollment budget exhausted');
   await client.query("INSERT INTO browser_wallet_provisionings(enrollment_id,tenant_id,lsp_key,request,state,generation) VALUES($1,$2,$3,$4,'opening',$5)",[enrollment.id,tenant,this.lspKey,JSON.stringify(request),generation]);await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  try{let result;
   try{result=await this.rpc('open_channel_with_external_funding',[request],credential);}catch{
    await this.pool.query("UPDATE browser_wallet_provisionings SET state='ambiguous' WHERE enrollment_id=$1 AND generation=$2 AND state='opening'",[enrollment.id,generation]);
    const claim=await this.pool.query("UPDATE browser_wallet_provisionings SET response_recovery_claimed_at=now() WHERE enrollment_id=$1 AND generation=$2 AND state='ambiguous' AND result IS NULL AND channel_id IS NULL AND funding_claimed_at IS NULL AND response_recovery_claimed_at IS NULL RETURNING enrollment_id",[enrollment.id,generation]);
    if(!claim.rowCount)throw Error('Original opening response recovery already claimed');
    // RC2 b6f722f rpc/channel.rs owns a durable opening keyed by the original
    // external signer. Its explicit same-request recovery returns that opening.
    // Neither submit_signed_funding_tx nor any payment uses this retry path.
    result=await this.rpc('open_channel_with_external_funding',[request],credential);
   }
   if(!hash.test(result?.channel_id)||!result.unsigned_funding_tx)throw Error('Invalid native opening response');await this.pool.query("UPDATE browser_wallet_provisionings SET state='acknowledged',channel_id=$2,result=$3 WHERE enrollment_id=$1 AND generation=$4 AND state IN ('opening','ambiguous')",[enrollment.id,result.channel_id,JSON.stringify(result),generation]);return result;}
  catch{await this.pool.query("UPDATE browser_wallet_provisionings SET state='ambiguous' WHERE enrollment_id=$1 AND generation=$2 AND state='opening'",[enrollment.id,generation]);throw Error('Original native opening needs reconciliation; do not create another');}
 }
 async status(tenant:string,credential?:string){
  const row=(await this.pool.query("SELECT state,channel_id,signed_funding_tx,funding_tx_hash,CASE WHEN request->'funding_lock_script'=$2::jsonb THEN 'sponsored' ELSE 'member' END AS funding_mode, CASE WHEN state='acknowledged' THEN request END AS opening_request FROM browser_wallet_provisionings WHERE tenant_id=$1 AND verified_close_hash IS NULL AND abandoned_at IS NULL",[tenant,JSON.stringify(this.sponsorLock)])).rows[0];
  if(row){
   if(row.state!=='funding_claimed'||!credential||!this.chain)return row;
   let fundingPhase='observing',availableUnits:string|null=null;
   try{
    const [{channels},tx]=await Promise.all([
     this.rpc('list_channels',[{only_pending:false}],credential),
     this.chain('get_transaction',[row.funding_tx_hash,'0x2']),
    ]);
    const channel=channels.find((item:any)=>item.channel_id===row.channel_id&&item.pubkey===this.lspKey&&
     item.channel_outpoint===row.funding_tx_hash+'00000000'&&item.funding_udt_type_script==null);
    if(tx?.tx_status?.status==='committed'){
     fundingPhase='committed';
     if(channel?.state?.state_name==='ChannelReady'&&channel.enabled===true&&
        Array.isArray(channel.pending_tlcs)&&!channel.pending_tlcs.some(isUnresolvedFiberTlc)){
      const balance=BigInt(channel.local_balance);
      availableUnits=balance.toString();
      if(balance>0n)fundingPhase='ready';
     }
    }
   }catch{/* The original submission remains claimed. Poll observation again. */}
   return {...row,fundingPhase,settlementAssetId:'CKB',availableUnits};
  }
  const enrollment=(await this.pool.query("SELECT id,admission FROM browser_wallet_enrollments WHERE tenant_id=$1 AND state='registered'",[tenant])).rows[0];
  const abandoned=(await this.pool.query('SELECT channel_id FROM browser_wallet_provisionings WHERE tenant_id=$1 AND abandoned_at IS NOT NULL ORDER BY generation DESC LIMIT 1',[tenant])).rows[0];
  return {state:'not-requested',abandonedChannelId:abandoned?.channel_id,sponsorApproved:Boolean(enrollment&&this.approvedEnrollments.has(enrollment.id)&&!(await this.pool.query('SELECT 1 FROM browser_wallet_provisionings WHERE enrollment_id=$1 LIMIT 1',[enrollment.id])).rowCount),memberFundingLock:enrollment?this.memberLock(enrollment):undefined};
 }
 async ready(tenant:string,message:any){
  if(!message||typeof message.payload!=='string'||message.payload.length>8000||!/^[A-Za-z0-9_-]{86}$/.test(message.signature))throw Error('Signed member opening-exit verification required');
  const row=(await this.pool.query('SELECT p.channel_id,p.member_exit_ready,e.admission FROM browser_wallet_provisionings p JOIN browser_wallet_enrollments e ON e.id=p.enrollment_id WHERE p.tenant_id=$1 AND p.verified_close_hash IS NULL AND abandoned_at IS NULL',[tenant])).rows[0];
  if(!row||!verify(null,Buffer.from(message.payload),createPublicKey({key:Buffer.from(row.admission.receiptKey,'base64url'),format:'der',type:'spki'}),Buffer.from(message.signature,'base64url')))throw Error('Opening-exit member signature rejected');
  const data=JSON.parse(Buffer.from(message.payload,'base64url').toString());if(data.domain!=='twillby-member-opening-exit-v1'||data.tenantId!==tenant||data.channelId!==row.channel_id||!hash.test(data.fundingTxHash)||data.localExitVerified!==true||data.localVersion!==1||Object.keys(data).sort().join(',')!=='channelId,domain,fundingTxHash,localExitVerified,localVersion,tenantId')throw Error('Member opening-exit verification differs');
  if(row.member_exit_ready?.payload===message.payload&&row.member_exit_ready?.signature===message.signature)return {recorded:true};
  const saved=await this.pool.query("UPDATE browser_wallet_provisionings SET member_exit_ready=$2 WHERE tenant_id=$1 AND state='acknowledged' AND abandoned_at IS NULL AND (member_exit_ready IS NULL OR member_exit_ready=$2::jsonb) RETURNING channel_id",[tenant,JSON.stringify(message)]);if(!saved.rowCount)throw Error('Opening exit verification already bound or funding progressed');return {recorded:true};
 }
 async retire(tenant:string,input:any,credential:string){
  if(!this.chain||!hash.test(input?.channelId)||!hash.test(input?.closingHash))throw Error('Exact channel and closing transaction required');
  const row=(await this.pool.query(`SELECT p.funding_tx_hash,p.verified_close_hash,e.admission
   FROM browser_wallet_provisionings p JOIN browser_wallet_enrollments e ON e.id=p.enrollment_id
   WHERE p.tenant_id=$1 AND p.channel_id=$2 AND p.state='funding_claimed'`,[tenant,input.channelId])).rows[0];
  if(!row)throw Error('Funded opening unavailable');
  if(row.verified_close_hash===input.closingHash)return {retired:true};
  if(row.verified_close_hash)throw Error('Closure is already bound to another transaction');
  const {channels}=await this.rpc('list_channels',[{include_closed:true}],credential);
  const closed=channels.find((item:any)=>item.channel_id===input.channelId);
  if(closed?.state?.state_name!=='Closed'||closed.state.state_flags!=='COOPERATIVE'||
   closed.channel_outpoint!==row.funding_tx_hash+'00000000'||closed.shutdown_transaction_hash!==input.closingHash||
   !Array.isArray(closed.pending_tlcs)||closed.pending_tlcs.some(isUnresolvedFiberTlc))throw Error('Fiber has not confirmed cooperative closure');
  const result=await this.chain('get_transaction',[input.closingHash,'0x2']);
  const tx=result?.transaction,prev=tx?.inputs?.[0]?.previous_output;
  if(result?.tx_status?.status!=='committed'||tx?.inputs?.length!==1||prev?.tx_hash!==row.funding_tx_hash||
   BigInt(prev.index)!==0n||!tx.outputs?.some((output:any)=>!output.type&&sameScript(output.lock,row.admission.exitScript)))throw Error('Independently committed closure could not be verified');
  const update=await this.pool.query(`UPDATE browser_wallet_provisionings SET verified_close_hash=$3
   WHERE tenant_id=$1 AND channel_id=$2 AND state='funding_claimed'
   AND (verified_close_hash IS NULL AND abandoned_at IS NULL OR verified_close_hash=$3)`,[tenant,input.channelId,input.closingHash]);
  if(!update.rowCount)throw Error('Original closure must be reconciled');
  return {retired:true};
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
   const memberFunding=(await client.query(`SELECT p.member_exit_ready FROM browser_wallet_provisionings p JOIN browser_wallet_enrollments e ON e.id=p.enrollment_id
    WHERE p.tenant_id=$1 AND p.channel_id=$2
     AND p.state='acknowledged' AND p.abandoned_at IS NULL AND p.member_exit_ready IS NOT NULL
     AND p.request->'funding_lock_script'<>$4::jsonb
     AND (p.request->'funding_lock_script'=($5::jsonb -> p.enrollment_id::text)
       OR ($6::boolean AND NOT ($5::jsonb ? p.enrollment_id::text)
        AND p.request->'funding_lock_script'=e.admission->'exitScript'))
     AND jsonb_typeof($3::jsonb->'witnesses')='array' AND $3::jsonb->'witnesses'<>p.result->'unsigned_funding_tx'->'witnesses'
     AND ($3::jsonb - 'witnesses'::text)=(jsonb_extract_path(p.result,'unsigned_funding_tx') - 'witnesses'::text)
    FOR UPDATE`,[tenant,input.channel_id,signed,JSON.stringify(this.sponsorLock),JSON.stringify(this.memberFundingLocks),this.maxSelfFunded>0])).rows[0];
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
