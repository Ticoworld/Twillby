import {createHash,randomBytes} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import type {UdtSettlementAsset} from './settlement-assets.js';
import type {Pool} from 'pg';
import type {CommercialReceipt} from './commerce-engine.js';
import {PreimageVault} from './preimage-vault.js';
import {commercialInvoicePolicy,reviewDeadline,REVIEW_POLICY} from './review-policy.js';
import {isUnresolvedFiberTlc} from './fiber-tlc-state.js';

type Rpc=(method:string,params:unknown[])=>Promise<any>;
export type MediaParticipant={identity:string;sid:string;state:number;tracks:{muted:boolean;type:number}[]};
export interface MediaRooms {ensure(name:string):Promise<void>;participants(name:string):Promise<MediaParticipant[]>;close(name:string):Promise<void>}
const uuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const hash=(value:string|Buffer)=>createHash('sha256').update(value).digest('hex');

export class CommercialProviderService {
 constructor(private pool:Pool,private rpc:Rpc,private vault:PreimageVault,private media:MediaRooms,private destination:string,private currency:'Fibd'|'Fibt',private asset?:UdtSettlementAsset){}
 private get assetId(){return this.asset?.id??'CKB';}
 private matchesInvoiceAsset(invoice:any){
  const attrs=invoice?.data?.attrs;
  if(!Array.isArray(attrs))return false;
  const scripts=attrs.filter(attribute=>attribute&&Object.hasOwn(attribute,'udt_script'));
  return this.asset ? scripts.length===1&&scripts[0].udt_script===this.asset.encodedScript : scripts.length===0;
 }
 async publishResource(host:string,title:string,markdown:string){
  if(!uuid(host)||typeof title!=='string'||title.length<3||title.length>120||typeof markdown!=='string'||markdown.length<40||markdown.length>48000)throw Error('Invalid digital resource');
  const id=(await import('node:crypto')).randomUUID();
  return (await this.pool.query('INSERT INTO provider_digital_resources(id,host_identity,title,markdown,digest) VALUES($1,$2,$3,$4,$5) RETURNING id,title,digest',[id,host,title,markdown,hash(markdown)])).rows[0];
 }
 async agreement(input:any){
  if(!uuid(input?.id)||!uuid(input.hostIdentity)||!uuid(input.memberIdentity)||!['session','review','resource'].includes(input.kind)||!['requester','organizer','provider_checker','product_verifier'].includes(input.authority)||!/^\d{1,19}$/.test(input.rate)||BigInt(input.rate)<=0n||!Number.isInteger(input.unitSeconds)||input.unitSeconds<5||input.unitSeconds>300||!Number.isInteger(input.maxUnits)||input.maxUnits<1||input.maxUnits>240||!Number.isInteger(input.reviewSeconds)||input.reviewSeconds<15||input.reviewSeconds>REVIEW_POLICY.maxReviewSeconds||!Array.isArray(input.requirements)||input.requirements.length>12)throw Error('Invalid service agreement');
  if(input.authority==='product_verifier'&&(input.kind!=='review'||!input.requirements.length))throw Error('Invalid service agreement');
  if((input.assetId??'CKB')!==this.assetId)throw Error('Provider settlement asset mismatch');
  if(input.kind==='resource'&&(!uuid(input.resourceId)||!(await this.pool.query('SELECT 1 FROM provider_digital_resources WHERE id=$1 AND host_identity=$2',[input.resourceId,input.hostIdentity])).rowCount))throw Error('Provider resource unavailable');
  await this.pool.query(`INSERT INTO provider_commerce_agreements(id,kind,host_identity,member_identity,room_name,rate_shannons,unit_seconds,max_units,review_seconds,authority,requirements,resource_id,settlement_asset_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT DO NOTHING`,[input.id,input.kind,input.hostIdentity,input.memberIdentity,'twillby-'+input.id,input.rate,input.unitSeconds,input.maxUnits,input.reviewSeconds,input.authority,JSON.stringify(input.requirements),input.kind==='resource'?input.resourceId:null,this.assetId]);
  const existing=(await this.pool.query('SELECT * FROM provider_commerce_agreements WHERE id=$1',[input.id])).rows[0];
  if(existing.settlement_asset_id!==this.assetId||existing.resource_id!==(input.kind==='resource'?input.resourceId:null)||existing.kind!==input.kind||existing.host_identity!==input.hostIdentity||existing.member_identity!==input.memberIdentity||existing.rate_shannons!==input.rate||existing.unit_seconds!==input.unitSeconds||existing.max_units!==input.maxUnits||existing.authority!==input.authority||existing.review_seconds!==input.reviewSeconds||!isDeepStrictEqual(existing.requirements,input.requirements))throw Error('Service agreement terms already bound');
  return existing;
 }
 async usage(id:string){
  const agreement=(await this.pool.query('SELECT * FROM provider_commerce_agreements WHERE id=$1',[id])).rows[0];if(!agreement)throw Error('Service agreement not found');
  if(agreement.stopped_at)return {id:hash(id+':stopped'),observedAt:new Date().toISOString(),activeMilliseconds:Number(agreement.active_milliseconds),connected:false,evidence:{stopped:true}};
  const participants=await this.media.participants(agreement.room_name);
  const host=participants.find(p=>p.identity===agreement.host_identity),member=participants.find(p=>p.identity===agreement.member_identity);
  const connected=host?.state===2&&member?.state===2&&host.tracks.some(track=>!track.muted);
  // Independent authoritative snapshots, not client wall-clock or webhook counts.
  const client=await this.pool.connect();try{
   await client.query('BEGIN');const current=(await client.query('SELECT * FROM provider_commerce_agreements WHERE id=$1 FOR UPDATE',[id])).rows[0];
   const now=Date.now(),gap=current.last_observed_at?now-new Date(current.last_observed_at).getTime():0;
   const delta=connected&&current.last_connected&&!current.stopped_at&&gap>0&&gap<=3000?gap:0;
   const updated=(await client.query('UPDATE provider_commerce_agreements SET active_milliseconds=active_milliseconds+$2,last_observed_at=$3,last_connected=$4 WHERE id=$1 RETURNING *',[id,delta,new Date(now),Boolean(connected&&!current.stopped_at)])).rows[0];await client.query('COMMIT');
   return {id:hash(id+':'+updated.active_milliseconds),observedAt:new Date(now).toISOString(),activeMilliseconds:Number(updated.active_milliseconds),connected:Boolean(connected&&!current.stopped_at),room:current.room_name,evidence:{source:'LiveKit RoomService.listParticipants',host:host?{identity:host.identity,sid:host.sid,state:host.state,publishedTracks:host.tracks.filter(track=>!track.muted).length}:null,member:member?{identity:member.identity,sid:member.sid,state:member.state}:null,sampleGapMilliseconds:gap,creditedMilliseconds:delta}};
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
 }
 async prepare(input:any){
  if(!uuid(input?.id)||!uuid(input.agreementId)||!Number.isInteger(input.sequence)||input.sequence<1)throw Error('Invalid charge unit');
  const agreement=(await this.pool.query('SELECT * FROM provider_commerce_agreements WHERE id=$1',[input.agreementId])).rows[0];if(!agreement||agreement.settlement_asset_id!==this.assetId||input.amount!==agreement.rate_shannons||input.sequence>agreement.max_units)throw Error('Charge violates published service terms');
  const external=agreement.authority==='product_verifier';
  if(external ? !/^0x[0-9a-f]{64}$/.test(input.externalPaymentHash??'') : input.externalPaymentHash!==undefined)
   throw Error('Invalid verifier payment hash');
  const old=(await this.pool.query('SELECT * FROM provider_commerce_units WHERE id=$1',[input.id])).rows[0];
  if(!old){
   if(agreement.stopped_at)throw Error('Provider session stopped');
   if(agreement.kind==='session'&&Number(agreement.active_milliseconds)<input.sequence*agreement.unit_seconds*1000)throw Error('Consumption not independently observed');
   const preimage=external?Buffer.alloc(0):randomBytes(32);
   const paymentHash=external?input.externalPaymentHash:'0x'+hash(preimage);
   const sealed=agreement.kind==='review'&&!external?this.vault.seal(preimage,input.id+paymentHash):null;
   const inserted=await this.pool.query(`INSERT INTO provider_commerce_units(id,agreement_id,sequence,amount_shannons,input,payment_hash,encrypted_preimage) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id`,[input.id,input.agreementId,input.sequence,input.amount,JSON.stringify(input.input??{}),paymentHash,sealed]);
   try{
    if(inserted.rowCount){
     const policy=commercialInvoicePolicy(this.currency,agreement.kind==='review'?agreement.review_seconds:0);
     const invoice=await this.rpc('new_invoice',[{amount:'0x'+BigInt(input.amount).toString(16),currency:this.currency,description:'Twillby '+agreement.kind+' '+input.id,hash_algorithm:'sha256',allow_mpp:false,allow_trampoline_routing:!this.asset,...(this.asset?{udt_type_script:this.asset.script}:{}),expiry:'0x'+policy.invoiceSeconds.toString(16),final_expiry_delta:'0x'+policy.finalTlcMilliseconds.toString(16),...(agreement.kind==='review'?{payment_hash:paymentHash}:{payment_preimage:'0x'+preimage.toString('hex')})}]);
     await this.bindProviderInvoice(input.id,invoice);
    }
   }finally{preimage.fill(0);}
  }
  let row=(await this.pool.query('SELECT * FROM provider_commerce_units WHERE id=$1',[input.id])).rows[0];
  if(!row||(external&&(row.payment_hash!==input.externalPaymentHash||row.encrypted_preimage!==null))||row.agreement_id!==input.agreementId||row.sequence!==input.sequence||row.amount_shannons!==input.amount||!isDeepStrictEqual(row.input,input.input??{}))throw Error('Charge unit already bound');
  if(!row.invoice){const invoice=await this.rpc('get_invoice',[{payment_hash:row.payment_hash}]);await this.bindProviderInvoice(row.id,invoice);row=(await this.pool.query('SELECT * FROM provider_commerce_units WHERE id=$1',[row.id])).rows[0];}
  return {invoice:row.invoice,paymentHash:row.payment_hash};
 }
 private async bindProviderInvoice(id:string,result:any){
  const row=(await this.pool.query('SELECT * FROM provider_commerce_units WHERE id=$1',[id])).rows[0];
  if(result?.invoice?.data?.payment_hash!==row.payment_hash||!this.matchesInvoiceAsset(result.invoice)||result.invoice.currency!==this.currency||BigInt(result.invoice.amount).toString()!==row.amount_shannons||typeof result.invoice_address!=='string')throw Error('Independent invoice mismatch');
  const attributes=result.invoice.data.attrs,expiry=attributes.find((a:any)=>a.expiry_time!==undefined),payee=attributes.find((a:any)=>a.payee_public_key!==undefined);
  if(String(payee?.payee_public_key).replace(/^0x/,'')!==this.destination||!expiry)throw Error('Invoice destination mismatch');
  const expires=new Date(Number(BigInt(result.invoice.data.timestamp)+BigInt(expiry.expiry_time)*1000n));
  await this.pool.query("UPDATE provider_commerce_units SET invoice=$2,invoice_expires_at=$3,state='open' WHERE id=$1 AND invoice IS NULL",[id,result.invoice_address,expires]);
 }
 async inspect(id:string):Promise<CommercialReceipt>{
  const unit=(await this.pool.query('SELECT u.*,a.kind,a.resource_id,a.review_seconds,a.notes,a.requirements,a.authority,a.settlement_asset_id FROM provider_commerce_units u JOIN provider_commerce_agreements a ON a.id=u.agreement_id WHERE u.id=$1',[id])).rows[0];if(!unit||unit.settlement_asset_id!==this.assetId)throw Error('Provider charge not found');
  const actual=await this.rpc('get_invoice',[{payment_hash:unit.payment_hash}]);
  if(actual?.invoice?.data?.payment_hash!==unit.payment_hash||!this.matchesInvoiceAsset(actual.invoice)||actual.invoice.currency!==this.currency||BigInt(actual.invoice.amount).toString()!==unit.amount_shannons)throw Error('Independent receipt mismatch');
  let pending:any[]=[],retainedRemovals:any[]=[];
  if(actual.status==='Received'||actual.status==='Cancelled'||actual.status==='Expired'){
   const records=(await this.rpc('list_channels',[{only_pending:false}])).channels.flatMap((channel:any)=>(channel.pending_tlcs||[]).filter((tlc:any)=>tlc.payment_hash===unit.payment_hash));
   pending=records.filter(isUnresolvedFiberTlc);retainedRemovals=records.filter((tlc:any)=>!isUnresolvedFiberTlc(tlc));
  }
  if(actual.status==='Received'&&!unit.received_at&&pending.length){
   const received=Date.now(),tlcExpiry=Math.min(...pending.map(tlc=>Number(BigInt(tlc.expiry)))),invoiceExpiry=new Date(unit.invoice_expires_at).getTime();
   const deadline=reviewDeadline(received,Math.min(tlcExpiry,invoiceExpiry),unit.review_seconds);
   await this.pool.query("UPDATE provider_commerce_units SET state='received',received_at=$2,outcome_deadline=$3 WHERE id=$1 AND received_at IS NULL",[id,new Date(received),deadline]);unit.received_at=new Date(received);unit.outcome_deadline=deadline;
  }
  if(actual.status==='Paid'){
   if(unit.kind==='resource'&&!unit.delivery){const resource=(await this.pool.query('SELECT title,markdown,digest FROM provider_digital_resources WHERE id=$1',[unit.resource_id])).rows[0];if(!resource)throw Error('Purchased resource unavailable');unit.delivery={...resource,resourceId:unit.resource_id};await this.pool.query("UPDATE provider_commerce_units SET delivery=$2,delivery_digest=$3 WHERE id=$1",[id,JSON.stringify(unit.delivery),hash(JSON.stringify(unit.delivery))]);}
   if(unit.kind==='session'&&!unit.delivery){
    unit.delivery={title:'Session checkpoint '+unit.sequence,markdown:`## Session checkpoint ${unit.sequence}\n\n${unit.notes||'Your host has not published shared notes for this block.'}\n\n### Receipt\nThe provider independently observed the service interval and verified its payment.`,notesDigest:hash(unit.notes),sequence:unit.sequence};
    await this.pool.query("UPDATE provider_commerce_units SET state='paid',delivery=$2,delivery_digest=$3 WHERE id=$1",[id,JSON.stringify(unit.delivery),hash(JSON.stringify(unit.delivery))]);
   }
   await this.pool.query("UPDATE provider_commerce_units SET state='paid' WHERE id=$1",[id]);
  }
  if(['Cancelled','Expired'].includes(actual.status))await this.pool.query('UPDATE provider_commerce_units SET state=$2 WHERE id=$1',[id,actual.status.toLowerCase()]);
  return {paymentHash:unit.payment_hash,amount:unit.amount_shannons,destination:this.destination,currency:this.currency,...(this.asset?{assetId:this.asset.id}:{}),state:actual.status,delivery:unit.delivery??undefined,evidence:{source:'Independent provider Fiber get_invoice',status:actual.status,pendingCount:pending.length,acknowledgedRemovalCount:retainedRemovals.length,receivedAt:unit.received_at,outcomeDeadline:unit.outcome_deadline,deliveryDigest:unit.delivery_digest??(unit.delivery?hash(JSON.stringify(unit.delivery)):null),tlcExpiries:pending.map(tlc=>new Date(Number(BigInt(tlc.expiry))).toISOString())}};
 }
 async deliver(id:string,host:string,delivery:{acceptsOutcomeTerms?:boolean;summary:string;strengths:string;actions:string;criteria:{requirement:string;met:boolean;note:string}[]}){
  const unit=(await this.pool.query('SELECT u.*,a.host_identity,a.requirements,a.authority FROM provider_commerce_units u JOIN provider_commerce_agreements a ON a.id=u.agreement_id WHERE u.id=$1',[id])).rows[0];
  if(!unit||unit.host_identity!==host)throw Error('Responsible provider required');
  const receipt=await this.inspect(id);if(receipt.state!=='Received'||Date.now()>=new Date((receipt.evidence as any).outcomeDeadline).getTime())throw Error('Review is not held within its safe window');
  if(typeof delivery.summary!=='string'||delivery.summary.trim().length<30||typeof delivery.strengths!=='string'||delivery.strengths.length<15||typeof delivery.actions!=='string'||delivery.actions.length<30||!Array.isArray(delivery.criteria)||!unit.requirements.every((requirement:string)=>delivery.criteria.some(item=>item.requirement===requirement&&typeof item.met==='boolean'&&typeof item.note==='string'&&item.note.length>=5)))throw Error('Structured review requirements not met');
  if(unit.authority==='product_verifier'&&delivery.acceptsOutcomeTerms!==true)throw Error('Accept the outcome payment terms before delivering');
  const result={title:'Structured review',markdown:`## Summary\n${delivery.summary}\n\n## What works\n${delivery.strengths}\n\n## Recommended next steps\n${delivery.actions}`,criteria:delivery.criteria,authorityDisclosure:unit.authority==='product_verifier'?'The sponsor’s product reports the agreed result to Twillby. Fiber records the resulting payment.':'A named human outcome authority evaluates acceptance. Fiber proves settlement, not review quality.'};
  const saved=await this.pool.query('UPDATE provider_commerce_units SET delivery=$2,delivery_digest=$3 WHERE id=$1 AND decision IS NULL AND (NOT $4 OR delivery IS NULL OR delivery_digest=$3) RETURNING id',[id,JSON.stringify(result),hash(JSON.stringify(result)),unit.authority==='product_verifier']);if(!saved.rowCount)throw Error('Review outcome already decided');return result;
 }
 async decide(id:string,decision:'settle'|'cancel',authority:string,externalPreimage?:string){
  if(!['settle','cancel'].includes(decision)||typeof authority!=='string')throw Error('Invalid provider outcome decision');
  const receipt=await this.inspect(id);
  const unit=(await this.pool.query('SELECT u.*,a.authority,a.member_identity FROM provider_commerce_units u JOIN provider_commerce_agreements a ON a.id=u.agreement_id WHERE u.id=$1',[id])).rows[0];
  if(decision==='settle'&&unit.authority==='product_verifier'&&
     (unit.encrypted_preimage!==null||typeof externalPreimage!=='string'||!/^0x[0-9a-f]{64}$/.test(externalPreimage)||
      '0x'+hash(Buffer.from(externalPreimage.slice(2),'hex'))!==unit.payment_hash))throw Error('Verifier release secret required');
  if(unit.decision){
   if(unit.decision!==decision)throw Error('Provider outcome already decided');
   // Cancellation releases no secret and is safe to repeat for this exact hash.
   // A lost cancellation acknowledgement must not strand a Received payment.
   if(decision==='cancel'&&['Open','Received'].includes(receipt.state))await this.rpc('cancel_invoice',[{payment_hash:unit.payment_hash}]);
   if(decision!=='settle'||receipt.state!=='Received')return;
   return this.releaseReviewPreimage(unit,externalPreimage);
  }
  if(decision==='settle'&&(receipt.state!=='Received'||!unit.delivery||!authority.startsWith(unit.authority+':')||Date.now()>=new Date(unit.outcome_deadline).getTime()))throw Error('Outcome authority or delivery unavailable');
  const claimed=await this.pool.query('UPDATE provider_commerce_units SET decision=$2,decision_claimed_at=now() WHERE id=$1 AND decision IS NULL RETURNING *',[id,decision]);if(!claimed.rowCount)return;
  if(decision==='cancel'){await this.rpc('cancel_invoice',[{payment_hash:unit.payment_hash}]);return;}
  return this.releaseReviewPreimage(claimed.rows[0],externalPreimage);
 }
 private async releaseReviewPreimage(unit:{id:string;payment_hash:string;encrypted_preimage:string|null},externalPreimage?:string){
  const preimage=unit.encrypted_preimage===null?Buffer.from(externalPreimage!.slice(2),'hex'):this.vault.open(unit.encrypted_preimage,unit.id+unit.payment_hash);
  try{await this.rpc('settle_invoice',[{payment_hash:unit.payment_hash,payment_preimage:'0x'+preimage.toString('hex')}]);}finally{preimage.fill(0);}
 }
 async stop(id:string){
  const agreement=(await this.pool.query('UPDATE provider_commerce_agreements SET stopped_at=COALESCE(stopped_at,now()),last_connected=false WHERE id=$1 RETURNING room_name,kind',[id])).rows[0];
  if(agreement?.kind==='session')await this.media.close(agreement.room_name);
  return {stopped:true};
 }
 async expireReviews(){
  const rows=(await this.pool.query("SELECT id FROM provider_commerce_units WHERE state='received' AND (decision IS NULL OR decision='cancel') AND outcome_deadline<=now() LIMIT 50")).rows;
  for(const row of rows)try{await this.decide(row.id,'cancel','deadline');}catch{/* A later status poll reconciles ambiguous cancellation, never preimage release. */}
 }
}
