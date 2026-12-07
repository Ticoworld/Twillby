import {createPublicKey,createPrivateKey,sign,verify,createCipheriv,createDecipheriv,randomBytes,createHash,randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import {WalletAdmissionIssuer,admissionRegistration,type WalletAdmission} from './hosted-wallet-admission.js';
import {testNetwork} from './test-network.js';

export type WalletEnrollment={admission:WalletAdmission;tenantId:string;invoiceKey:string;lspKey:string;genesis:string;registeredAt:number};
export type SignedEnrollment={payload:string;signature:string};
const domain='twillby-browser-enrollment-v1';
const keyPattern=/^(02|03)[0-9a-f]{64}$/;
export class WalletEnrollmentSigner{
 private key;readonly publicKey:string;
 constructor(seed:Buffer){if(seed.length!==32)throw Error('Private broker enrollment key required');this.key=createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),seed]),type:'pkcs8',format:'der'});this.publicKey=createPublicKey(this.key).export({type:'spki',format:'der'}).toString('base64url');}
 sign(value:WalletEnrollment):SignedEnrollment{const payload=Buffer.from(JSON.stringify({domain,data:value})).toString('base64url');return {payload,signature:sign(null,Buffer.from(payload),this.key).toString('base64url')};}
}
export function verifyWalletEnrollment(publicKey:string,message:SignedEnrollment,issuer:WalletAdmissionIssuer,memberId:string,expectedLspKey:string,now=Date.now()):WalletEnrollment{
 if(!/^[A-Za-z0-9_-]{59}$/.test(publicKey)||!message||typeof message.payload!=='string'||message.payload.length>8000||!/^[A-Za-z0-9_-]{86}$/.test(message.signature))throw Error('Invalid wallet enrollment receipt');
 const key=createPublicKey({key:Buffer.from(publicKey,'base64url'),type:'spki',format:'der'});
 if(key.asymmetricKeyType!=='ed25519'||!verify(null,Buffer.from(message.payload),key,Buffer.from(message.signature,'base64url')))throw Error('Wallet broker receipt signature rejected');
 const decoded=JSON.parse(Buffer.from(message.payload,'base64url').toString()),value=decoded.data as WalletEnrollment,a=value?.admission;
 if(decoded.domain!==domain||!a||a.memberId!==memberId||a.network!==issuer.network||a.productOrigin!==issuer.productOrigin||a.walletOrigin!==issuer.walletOrigin||!keyPattern.test(a.rootPublicKey)||!keyPattern.test(value.invoiceKey)||!keyPattern.test(value.lspKey)||value.lspKey!==expectedLspKey||!/^[0-9a-f]{64}$/.test(value.tenantId)||!Number.isSafeInteger(value.registeredAt)||value.registeredAt>now+2000||now-value.registeredAt>600000||value.registeredAt>a.expiresAt||a.expiresAt-value.registeredAt>300000)throw Error('Wallet enrollment identity, network or freshness differs');
 const expected=testNetwork(a.network==='pudge-testnet'?'explicit-pudge-only':'explicit-devnet-only');if(value.genesis!==expected.genesis)throw Error('Wallet enrollment genesis differs');
 return value;
}

/** Separate wallet broker only. Registration has no payment/channel authority.
 * The native RC2 registry verifies root proof and replay nonce. A lost registration
 * reply retains a registration reservation. Recovery requires a separately
 * verified fresh root proof; this method never blindly retries it.
 */
export class HostedWalletEnrollment{
 constructor(private pool:Pool,private issuer:WalletAdmissionIssuer,private signer:WalletEnrollmentSigner,private encryptionKey:Buffer,private lspKey:string,private genesis:string,private register:(proof:unknown)=>Promise<any>){if(encryptionKey.length!==32||!keyPattern.test(lspKey))throw Error('Protected wallet broker configuration required');}
 private seal(value:string,aad:string){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',this.encryptionKey,iv);cipher.setAAD(Buffer.from(aad));const body=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),body]).toString('base64url');}
 async tenantCredential(tenant:string){const row=(await this.pool.query("SELECT id,credential FROM browser_wallet_enrollments WHERE tenant_id=$1 AND state='registered'",[tenant])).rows[0];if(!row)throw Error('Registered wallet tenant unavailable');const data=Buffer.from(row.credential,'base64url'),decipher=createDecipheriv('aes-256-gcm',this.encryptionKey,data.subarray(0,12));decipher.setAAD(Buffer.from(row.id));decipher.setAuthTag(data.subarray(12,28));return Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]).toString('utf8');}
 async enroll(ticket:string,proof:unknown,now=Date.now()){
  const {admission}=admissionRegistration(this.issuer,ticket,proof,now),digest=createHash('sha256').update(ticket).digest('hex');
  // A committed reservation is intentionally retained on transport ambiguity.
  // The same admission cannot dispatch native registration twice concurrently.
  await this.pool.query("INSERT INTO browser_wallet_enrollments(id,member_id,network,root_public_key,receipt_key,admission_digest,admission,state) VALUES($1,$2,$3,$4,$5,$6,$7,'registering')",[admission.id,admission.memberId,admission.network,admission.rootPublicKey,admission.receiptKey,digest,JSON.stringify(admission)]);
  let response:any;try{response=await this.register(proof);}catch{throw Error('Registration outcome ambiguous; retain this identity for registration recovery');}
  const t=response?.tenant;
  if(!t||String(t.root_signer_pubkey).replace(/^0x/,'')!==admission.rootPublicKey||!/^[0-9a-f]{64}$/.test(t.tenant_id)||!keyPattern.test(String(t.invoice_pubkey).replace(/^0x/,''))||typeof response.access_token!=='string'||response.access_token.length>16384)throw Error('Native wallet registration identity differs');
  const value:WalletEnrollment={admission,tenantId:t.tenant_id,invoiceKey:String(t.invoice_pubkey).replace(/^0x/,''),lspKey:this.lspKey,genesis:this.genesis,registeredAt:Date.now()},receipt=this.signer.sign(value);
  await this.pool.query("UPDATE browser_wallet_enrollments SET state='registered',tenant_id=$2,invoice_key=$3,credential=$4,enrollment_receipt=$5,registered_at=now() WHERE id=$1 AND state='registering'",[admission.id,value.tenantId,value.invoiceKey,this.seal(response.access_token,admission.id),JSON.stringify(receipt)]);
  return {registration:response,receipt};
 }
}

/** Authenticated product call. Only a broker-signed native registration can create
 * the hosted_browser record. No source URL, tenant credential or root secret enters
 * the product ledger. Identity is stable across community membership changes.
 */
export async function connectBrowserWallet(pool:Pool,issuer:WalletAdmissionIssuer,brokerKey:string,lspKey:string,memberId:string,receipt:SignedEnrollment,memberSignature:string){
 const enrollment=verifyWalletEnrollment(brokerKey,receipt,issuer,memberId,lspKey),a=enrollment.admission,client=await pool.connect();
 try{await client.query('BEGIN');await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[memberId]);
  const issued=(await client.query('SELECT 1 FROM browser_product_admissions WHERE id=$1 AND member_id=$2 AND admission=$3::jsonb',[a.id,memberId,JSON.stringify(a)])).rowCount;
  if(!issued||typeof memberSignature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(memberSignature)||!verify(null,Buffer.from('twillby-member-enrollment-approval-v1\0'+receipt.payload),createPublicKey({key:Buffer.from(a.receiptKey,'base64url'),type:'spki',format:'der'}),Buffer.from(memberSignature,'base64url')))throw Error('Member did not approve the original admitted account identity');
  const previous=(await client.query('SELECT b.*,m.fiber_public_key,m.account_kind FROM browser_member_connections b JOIN member_payment_accounts m ON m.id=b.account_id WHERE b.admission_id=$1',[a.id])).rows[0];
  if(previous){if(previous.member_id!==memberId||previous.tenant_id!==enrollment.tenantId||previous.fiber_public_key!==enrollment.invoiceKey)throw Error('Browser connection identity differs');await client.query('COMMIT');return {id:previous.account_id,state:'connected',receivingReady:false};}
  if((await client.query('SELECT id FROM member_payment_accounts WHERE member_id=$1 AND network=$2 AND superseded_at IS NULL FOR UPDATE',[memberId,a.network])).rowCount)throw Error('An account is already connected on this network');
  const id=randomUUID();await client.query("INSERT INTO member_payment_accounts(id,member_id,network,fiber_public_key,state,account_kind,control_verified_at,verification_evidence) VALUES($1,$2,$3,$4,'provisioning','hosted_browser',now(),$5)",[id,memberId,a.network,enrollment.invoiceKey,JSON.stringify({controlProof:'broker-verified-native-root-registration-v1',custody:'Browser-held root and channel signer state. Hosted LSP required for transport and channel operation. Active-channel state backup and supported recovery are required; a root key alone is insufficient.',receivingReadiness:'not-verified'})]);
  await client.query('INSERT INTO browser_member_connections(account_id,member_id,admission_id,tenant_id,root_public_key,receipt_key,wallet_origin,lsp_key,network_genesis,exit_script,enrollment_receipt) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[id,memberId,a.id,enrollment.tenantId,a.rootPublicKey,a.receiptKey,a.walletOrigin,enrollment.lspKey,enrollment.genesis,JSON.stringify(a.exitScript),JSON.stringify(receipt)]);
  await client.query('COMMIT');return {id,state:'provisioning',accountKind:'hosted_browser',controlVerified:true,receivingReady:false};
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
