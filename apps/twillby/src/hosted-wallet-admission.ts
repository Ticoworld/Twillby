import {createHmac,timingSafeEqual,randomUUID,ECDH,createPublicKey} from 'node:crypto';
import type {AccountNetwork} from './member-account-engine.js';

export type WalletAdmission={id:string;memberId:string;network:AccountNetwork;productOrigin:string;walletOrigin:string;rootPublicKey:string;requestId:string;receiptKey:string;exitScript:{code_hash:string;hash_type:'type';args:string};expiresAt:number};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const publicKey=(v:string)=>{if(!/^(02|03)[0-9a-f]{64}$/.test(v))throw Error('Invalid member public key');ECDH.convertKey(v,'secp256k1','hex','hex','compressed');};
const origin=(v:string)=>{const u=new URL(v);if(u.protocol!=='https:'||u.origin!==v)throw Error('Exact HTTPS admission origin required');};

/** Transport admission only. Never authorizes a payment, channel capital or
 * administrative RPC. The issuer is called only after product authentication.
 */
export class WalletAdmissionIssuer{
 constructor(private key:Buffer,readonly productOrigin:string,readonly walletOrigin:string,readonly network:AccountNetwork){if(key.length!==32)throw Error('Protected admission signing key required');origin(productOrigin);origin(walletOrigin);if(productOrigin===walletOrigin)throw Error('Independent wallet origin required');if(!['isolated-devnet','pudge-testnet'].includes(network))throw Error('Explicit test network required');}
 private mac(payload:string){return createHmac('sha256',this.key).update('twillby-wallet-admission-v1\0'+payload).digest();}
 issue(memberId:string,input:Pick<WalletAdmission,'rootPublicKey'|'requestId'|'receiptKey'|'exitScript'>,now=Date.now()){
  if(!uuid.test(memberId))throw Error('Authenticated member required');publicKey(input.rootPublicKey);
  if(!/^0x[0-9a-f]{64}$/.test(input.requestId)||!/^[A-Za-z0-9_-]{59}$/.test(input.receiptKey)||!/^0x[0-9a-f]{64}$/.test(input.exitScript?.code_hash)||input.exitScript.hash_type!=='type'||!/^0x[0-9a-f]{40}$/.test(input.exitScript.args)||Object.keys(input.exitScript).sort().join(',')!=='args,code_hash,hash_type')throw Error('Invalid wallet admission terms');
  if(createPublicKey({key:Buffer.from(input.receiptKey,'base64url'),format:'der',type:'spki'}).asymmetricKeyType!=='ed25519')throw Error('Member receipt key must use Ed25519');
  const claims:WalletAdmission={id:randomUUID(),memberId,network:this.network,productOrigin:this.productOrigin,walletOrigin:this.walletOrigin,rootPublicKey:input.rootPublicKey,requestId:input.requestId,receiptKey:input.receiptKey,exitScript:{...input.exitScript},expiresAt:now+300000};
  const payload=Buffer.from(JSON.stringify(claims)).toString('base64url');return {admission:claims,ticket:payload+'.'+this.mac(payload).toString('base64url')};
 }
 verify(ticket:string,now=Date.now()):WalletAdmission{
  if(typeof ticket!=='string'||ticket.length>4096||!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(ticket))throw Error('Invalid wallet admission');
  const [payload,signature]=ticket.split('.'),received=Buffer.from(signature,'base64url'),expected=this.mac(payload);if(received.length!==expected.length||!timingSafeEqual(received,expected))throw Error('Wallet admission signature rejected');
  const claims=JSON.parse(Buffer.from(payload,'base64url').toString()) as WalletAdmission;
  if(claims.network!==this.network||claims.productOrigin!==this.productOrigin||claims.walletOrigin!==this.walletOrigin||!uuid.test(claims.memberId)||!uuid.test(claims.id)||!Number.isSafeInteger(claims.expiresAt)||claims.expiresAt<=now||claims.expiresAt>now+300000)throw Error('Wallet admission binding or expiry rejected');
  return claims;
 }
}

export type RegistrationProof={root_signer_pubkey:string;request_id:string;signed_at:number|string;signature:string};
export function admissionRegistration(issuer:WalletAdmissionIssuer,ticket:string,value:any,now=Date.now()){
 const admission=issuer.verify(ticket,now);
 // RC2's serde_as U64Hex serializes this u64 as a hex STRING. Preserve the
 // original proof for native signature verification; normalize only the clock.
 const rawTime=value?.signed_at,signedAt=typeof rawTime==='string'&&/^0x[0-9a-f]{1,13}$/.test(rawTime)?Number(BigInt(rawTime)):rawTime;
 if(!value||Object.keys(value).sort().join(',')!=='request_id,root_signer_pubkey,signature,signed_at'||value.root_signer_pubkey!==admission.rootPublicKey&&value.root_signer_pubkey!=='0x'+admission.rootPublicKey||value.request_id!==admission.requestId||!Number.isSafeInteger(signedAt)||signedAt<now-300000||signedAt>now+30000||typeof value.signature!=='string'||!/^(?:0x)?[0-9a-f]{128}$/.test(value.signature))throw Error('Registration proof does not match authenticated member admission');
 // Native RC2 verifies the root signature, LSP binding and durable request nonce.
 // The caller must durably consume admission.id before its fixed registration
 // RPC. A lost response permits fresh proof for this identity, never funding replay.
 return {admission,proof:value as RegistrationProof};
}
