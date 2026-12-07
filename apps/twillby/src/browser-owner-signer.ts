import {createHash,createHmac,randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import {OWNER_MESSAGE_DOMAIN,verifyOwnerMessage,type OwnerMessageSigner,type SignedOwnerMessage} from './owner-wallet-protocol.js';

/** Durable signature requests only. No member private key or native payer is
 * present here. A separately controlled browser verifies and signs the exact
 * payload; existing OwnerWalletAuthority continues to enforce financial limits.
 */
export class BrowserOwnerSigner implements OwnerMessageSigner{
 constructor(private pool:Pool,private physicalId:string,readonly publicKey:string,private capabilityKey:Buffer){if(capabilityKey.length!==32)throw Error('Protected broker capability key required');}
 token(id:string,scope:'dispatch'|'observe'|'consent'){return createHmac('sha256',this.capabilityKey).update('twillby-browser-owner-scope-v1\0'+this.physicalId+'\0'+this.publicKey+'\0'+scope+'\0'+id).digest('base64url');}
 private async identity(observation=false){const row=(await this.pool.query('SELECT b.*,a.node_public_key FROM browser_owner_identities b JOIN physical_treasury_accounts a ON a.id=b.physical_account_id WHERE b.physical_account_id=$1 AND b.receipt_key=$2 AND (b.enabled OR $3)',[this.physicalId,this.publicKey,observation])).rows[0];if(!row)throw Error('Verified browser identity unavailable');return row;}
 async message(kind:'grant'|'receipt'|'status',data:any):Promise<SignedOwnerMessage>{
  const identity=await this.identity(kind==='receipt'),authorizationId=kind==='grant'?data?.id:data?.authorizationId;
  if(!authorizationId||data.ownerKey!==identity.node_public_key||data.genesis!==identity.network_genesis||kind==='grant'&&(data.receiptKey!==this.publicKey||data.memberId!==identity.member_id))throw Error('Browser signature identity binding differs');
  const bound=(await this.pool.query('SELECT 1 FROM owner_wallet_authorizations WHERE id=$1 AND physical_account_id=$2 AND member_id=$3',[authorizationId,this.physicalId,identity.member_id])).rowCount;if(!bound)throw Error('Browser signature authorization binding differs');
  const rejectSecrets=(v:any):void=>{if(v&&typeof v==='object')for(const [key,value] of Object.entries(v)){if(/preimage|password|secret|token|credential|cookie/i.test(key))throw Error('Secret material cannot enter an owner message');rejectSecrets(value);}};rejectSecrets(data);
  if(kind==='receipt'&&!['settled','failed'].includes(data.state))throw Error('Browser financial outcome is not independently confirmed; retain the liability');
  const payload=Buffer.from(JSON.stringify({domain:OWNER_MESSAGE_DOMAIN,kind,data})).toString('base64url');if(payload.length>24000)throw Error('Browser signing request exceeds bound');const digest=createHash('sha256').update(payload).digest('hex');
  const cached=(await this.pool.query("SELECT signature FROM browser_owner_messages WHERE physical_account_id=$1 AND digest=$2 AND payload=$3 AND state='signed' ORDER BY created_at DESC LIMIT 1",[this.physicalId,digest,payload])).rows[0];if(cached)return {payload,signature:cached.signature};
  await this.pool.query("UPDATE browser_owner_messages SET state='expired',resolved_at=now() WHERE physical_account_id=$1 AND digest=$2 AND state='pending' AND expires_at<=now()",[this.physicalId,digest]);
  const until=Math.min(Date.now()+10000,kind==='status'?Date.parse(data.leaseUntil)-250:Infinity);if(!Number.isFinite(until)||until<=Date.now())throw Error('Browser approval deadline elapsed');
  const row=(await this.pool.query(`INSERT INTO browser_owner_messages(id,physical_account_id,authorization_id,kind,payload,digest,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(physical_account_id,digest) WHERE state='pending' DO UPDATE SET state=browser_owner_messages.state RETURNING id,expires_at`,[randomUUID(),this.physicalId,authorizationId,kind,payload,digest,new Date(until)])).rows[0];
  while(Date.now()<new Date(row.expires_at).getTime()){
   const status=(await this.pool.query('SELECT state,signature FROM browser_owner_messages WHERE id=$1 AND physical_account_id=$2',[row.id,this.physicalId])).rows[0];
   if(status?.state==='signed'){const message={payload,signature:status.signature};verifyOwnerMessage(this.publicKey,message,kind);return message;}
   if(!status||status.state!=='pending')throw Error('Browser declined approval');
   await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw Error('Browser approval unavailable; preserve existing financial reservations');
 }
 async pending(){const identity=await this.identity(true);return (await this.pool.query("SELECT id,authorization_id,kind,payload,expires_at FROM browser_owner_messages WHERE physical_account_id=$1 AND (kind='receipt' OR $2) AND state='pending' AND expires_at>now() ORDER BY created_at LIMIT 20",[this.physicalId,identity.enabled])).rows;}
 async submit(id:string,signature:string){
  const row=(await this.pool.query('SELECT kind,payload,state,signature FROM browser_owner_messages WHERE id=$1 AND physical_account_id=$2',[id,this.physicalId])).rows[0];if(!row)throw Error('Browser request unavailable');await this.identity(row.kind==='receipt');
  verifyOwnerMessage(this.publicKey,{payload:row.payload,signature},row.kind);
  if(row.state==='signed'){if(row.signature!==signature)throw Error('Browser signature already bound');return {signed:true};}
  const saved=await this.pool.query("UPDATE browser_owner_messages SET state='signed',signature=$3,resolved_at=now() WHERE id=$1 AND physical_account_id=$2 AND state='pending' AND expires_at>now() RETURNING id",[id,this.physicalId,signature]);if(!saved.rowCount)throw Error('Browser signing request expired or refused');return {signed:true};
 }
}
