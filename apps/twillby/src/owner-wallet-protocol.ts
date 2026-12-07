import {createPrivateKey,createPublicKey,sign,verify,createHmac,hkdfSync} from 'node:crypto';

export type SignedOwnerMessage={payload:string;signature:string};
export type OwnerTerms={id:string;origin:string;memberId:string;providerKey:string;kind:'session'|'review'|'resource';rate:string;maxFee:string;cap:string;maxUnits:number;unitSeconds:number;expiresAt:string};
export const OWNER_MESSAGE_DOMAIN='twillby-owner-authority-v1';
export interface OwnerMessageSigner{
 readonly publicKey:string;
 token(id:string,scope:'dispatch'|'observe'|'consent'):string;
 message(kind:'grant'|'receipt'|'status',data:unknown):SignedOwnerMessage|Promise<SignedOwnerMessage>;
}
export class OwnerReceiptSigner implements OwnerMessageSigner{
 private key;private capabilityKey:Buffer;readonly publicKey:string;
 constructor(seed:Buffer){
  if(seed.length!==32)throw Error('Protected owner signing seed required');
  // Standard RFC8410 Ed25519 PKCS#8 seed envelope; all signing uses Node crypto.
  this.key=createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),seed]),format:'der',type:'pkcs8'});
  this.publicKey=createPublicKey(this.key).export({format:'der',type:'spki'}).toString('base64url');
  this.capabilityKey=Buffer.from(hkdfSync('sha256',seed,'Twillby owner authority','bounded capability v1',32));
 }
 token(id:string,scope:'dispatch'|'observe'|'consent'){return createHmac('sha256',this.capabilityKey).update(scope+'\0'+id).digest('base64url');}
 message(kind:'grant'|'receipt'|'status',data:unknown):SignedOwnerMessage{
  const payload=Buffer.from(JSON.stringify({domain:OWNER_MESSAGE_DOMAIN,kind,data})).toString('base64url');
  return {payload,signature:sign(null,Buffer.from(payload),this.key).toString('base64url')};
 }
}
export function verifyOwnerMessage<T>(publicKey:string,message:SignedOwnerMessage,kind:'grant'|'receipt'|'status'):T{
 if(!/^[A-Za-z0-9_-]{59}$/.test(publicKey)||!message||typeof message.payload!=='string'||message.payload.length>24000||typeof message.signature!=='string'||!/^[A-Za-z0-9_-]{86}$/.test(message.signature))throw Error('Invalid owner receipt');
 const key=createPublicKey({key:Buffer.from(publicKey,'base64url'),type:'spki',format:'der'});
 if(key.asymmetricKeyType!=='ed25519'||!verify(null,Buffer.from(message.payload),key,Buffer.from(message.signature,'base64url')))throw Error('Owner receipt signature rejected');
 const payload=JSON.parse(Buffer.from(message.payload,'base64url').toString('utf8'));
 if(payload.domain!==OWNER_MESSAGE_DOMAIN||payload.kind!==kind)throw Error('Owner receipt purpose rejected');return payload.data as T;
}
export function ownerTerms(input:any):OwnerTerms{
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,money=/^(0|[1-9]\d{0,18})$/;
 if(!input||!uuid.test(input.id)||!uuid.test(input.memberId)||!['session','review','resource'].includes(input.kind)||!/^(02|03)[0-9a-f]{64}$/.test(input.providerKey)||![input.rate,input.maxFee,input.cap].every(v=>typeof v==='string'&&money.test(v)&&BigInt(v)<=9223372036854775807n)||BigInt(input.rate)<=0n||BigInt(input.cap)<BigInt(input.rate)+BigInt(input.maxFee)||!Number.isInteger(input.maxUnits)||input.maxUnits<1||input.maxUnits>240||!Number.isInteger(input.unitSeconds)||input.unitSeconds<5||input.unitSeconds>300||input.kind!=='session'&&input.maxUnits!==1)throw Error('Invalid owner authorization');
 const origin=new URL(input.origin);if(origin.origin!==input.origin||!['http:','https:'].includes(origin.protocol))throw Error('Invalid owner origin');
 const expires=Date.parse(input.expiresAt);if(!Number.isFinite(expires)||expires<Date.now()+10000||expires>Date.now()+86400000)throw Error('Invalid owner authorization expiry');
 return {id:input.id,origin:input.origin,memberId:input.memberId,providerKey:input.providerKey,kind:input.kind,rate:input.rate,maxFee:input.maxFee,cap:input.cap,maxUnits:input.maxUnits,unitSeconds:input.unitSeconds,expiresAt:new Date(expires).toISOString()};
}
