import {test} from 'node:test';import assert from 'node:assert/strict';import {randomBytes,randomUUID,createECDH,generateKeyPairSync} from 'node:crypto';
import {WalletAdmissionIssuer} from './hosted-wallet-admission.js';import {WalletEnrollmentSigner,verifyWalletEnrollment} from './hosted-wallet-enrollment.js';import {testNetwork} from './test-network.js';
test('independent broker receipt binds actual member, admitted root, wallet origin, LSP, genesis and freshness',()=>{
 const publicKey=()=>{const key=createECDH('secp256k1');key.generateKeys();return key.getPublicKey('hex','compressed');};
 const issuer=new WalletAdmissionIssuer(randomBytes(32),'https://product.example','https://wallet.example','pudge-testnet'),signer=new WalletEnrollmentSigner(randomBytes(32)),member=randomUUID(),now=Date.now();
 const admission=issuer.issue(member,{rootPublicKey:publicKey(),requestId:'0x'+randomBytes(32).toString('hex'),receiptKey:generateKeyPairSync('ed25519').publicKey.export({type:'spki',format:'der'}).toString('base64url'),exitScript:{code_hash:'0x'+'1'.repeat(64),hash_type:'type',args:'0x'+'2'.repeat(40)}},now).admission;
 const value={admission,tenantId:randomBytes(32).toString('hex'),invoiceKey:publicKey(),lspKey:publicKey(),genesis:testNetwork('explicit-pudge-only').genesis,registeredAt:now},receipt=signer.sign(value);
 assert.deepEqual(verifyWalletEnrollment(signer.publicKey,receipt,issuer,member,value.lspKey,now),value);
 assert.throws(()=>verifyWalletEnrollment(signer.publicKey,receipt,issuer,randomUUID(),value.lspKey,now));
 assert.throws(()=>verifyWalletEnrollment(signer.publicKey,receipt,issuer,member,publicKey(),now));
 assert.throws(()=>verifyWalletEnrollment(signer.publicKey,receipt,issuer,member,value.lspKey,now+600001));
 assert.throws(()=>verifyWalletEnrollment(new WalletEnrollmentSigner(randomBytes(32)).publicKey,receipt,issuer,member,value.lspKey,now));
 for(const changed of [{...value,genesis:'0x'+'0'.repeat(64)},{...value,registeredAt:now+3000},{...value,admission:{...admission,walletOrigin:issuer.productOrigin}},{...value,admission:{...admission,network:'isolated-devnet' as const}}])assert.throws(()=>verifyWalletEnrollment(signer.publicKey,signer.sign(changed),issuer,member,value.lspKey,now));
});
