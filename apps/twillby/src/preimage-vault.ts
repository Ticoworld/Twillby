import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';

/** Per-provider protected key, unique nonce, and unit/hash binding as AAD.
 * Neither ciphertext nor plaintext is returned in public/provider receipts.
 */
export class PreimageVault {
 constructor(private key:Buffer){if(key.length!==32)throw Error('Protected preimage vault requires a 256-bit key');}
 seal(preimage:Buffer,context:string){const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',this.key,nonce);cipher.setAAD(Buffer.from(context));const encrypted=Buffer.concat([cipher.update(preimage),cipher.final()]);return Buffer.concat([nonce,cipher.getAuthTag(),encrypted]).toString('base64');}
 open(encoded:string,context:string){const data=Buffer.from(encoded,'base64');if(data.length!==60)throw Error('Invalid sealed preimage');const cipher=createDecipheriv('aes-256-gcm',this.key,data.subarray(0,12));cipher.setAAD(Buffer.from(context));cipher.setAuthTag(data.subarray(12,28));return Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]);}
}
