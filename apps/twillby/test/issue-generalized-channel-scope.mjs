import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {biscuitRuntime} from '../build/biscuit-runtime.js';
if(!process.argv.includes('--issue-isolated-005a-channel-scope'))throw Error('Explicit devnet infrastructure scope required');
const root='//wsl.localhost/Ubuntu/home/timot/twillby-work/',runtime=await biscuitRuntime();let privateKey,keys;
try{
 privateKey=runtime.PrivateKey.fromString(readFileSync(root+'tw-wo003-devnet/tests/nodes/biscuit-test-private-key','utf8').trim());keys=runtime.KeyPair.fromPrivateKey(privateKey);const publicKey=keys.getPublicKey();assert.equal(publicKey.toString().replace(/^ed25519\//,''),'17b172749be74276f0ed35a5d0685752684a3c5722114bba447a2f301136db79');publicKey.free();
 const builder=new runtime.BiscuitBuilder(),expires=new Date(Date.now()+7200000).toISOString();builder.addCode('read("node"); read("channels"); read("peers"); write("channels"); write("peers"); check if time($now), $now < '+expires+';');const token=builder.build(privateKey);
 try{writeFileSync(root+'tw-wo004-owner/channel-operator-005a-r1.biscuit',token.toBase64(),{flag:'wx',mode:0o600});console.log(JSON.stringify({network:'isolated-devnet',scope:'channels-and-peers-only',expires,existingCredentialsChanged:false,rootChanged:false}));}finally{token.free();}
}catch{throw Error('Scoped channel credential creation failed; no secret output');}finally{keys?.free();privateKey?.free();}
