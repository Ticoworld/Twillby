import {test} from 'node:test';
import assert from 'node:assert/strict';
import {biscuitRuntime} from './biscuit-runtime.js';
import {authorizeHostedTenant,hostedWalletRequest,hostedWalletTransport} from './hosted-wallet-transport.js';

test('hosted transport rejects host authority, other tenants, expired tokens and appended tenant facts',async()=>{
 const r=await biscuitRuntime(),keys=new r.KeyPair(0),privateKey=keys.getPrivateKey(),publicKey=keys.getPublicKey(),root=publicKey.toString(),tenant='a'.repeat(64),other='b'.repeat(64);
 const make=(code:string)=>{const b=new r.BiscuitBuilder();b.addCode(code);return b.build(privateKey);};
 const host=make('read("payments"); write("payments");'),valid=make(`tenant("${tenant}"); read("payments"); write("payments");`),expired=make(`tenant("${tenant}"); read("payments"); check if time($now), $now < 2020-01-01T00:00:00Z;`);
 const block=new r.BlockBuilder();block.addCode(`tenant("${tenant}");`);const appended=host.appendBlock(block);
 try{
  await authorizeHostedTenant(root,valid.toBase64(),tenant,'get_payment');
  await assert.rejects(authorizeHostedTenant(root,host.toBase64(),tenant,'send_payment'));
  await assert.rejects(authorizeHostedTenant(root,valid.toBase64(),other,'get_payment'));
  await assert.rejects(authorizeHostedTenant(root,expired.toBase64(),tenant,'get_payment'));
  await assert.rejects(authorizeHostedTenant(root,appended.toBase64(),tenant,'get_payment'));
  await assert.rejects(authorizeHostedTenant(root,valid.toBase64(),tenant,'lsp_list_tenants'));
 }finally{for(const t of [appended,host,valid,expired])t.free();publicKey.free();privateKey.free();keys.free();}
});

test('public hosted transport rejects raw key custody, arbitrary routing and force-close before forwarding',async()=>{
 const base={jsonrpc:'2.0',id:1,params:[]};
 for(const method of ['lsp_register_tenant','lsp_list_tenants','open_channel','connect_peer','send_payment_with_router','export_private_key'])assert.throws(()=>hostedWalletRequest({...base,method}));
 assert.throws(()=>hostedWalletRequest({...base,method:'new_invoice',params:[{payment_hash:'0x'+'a'.repeat(64),payment_preimage:'private'}]}));
 assert.throws(()=>hostedWalletRequest({...base,method:'shutdown_channel',params:[{force:true}]}));
 assert.throws(()=>hostedWalletRequest({...base,method:'send_payment',params:[{invoice:'fibt',max_fee_amount:'0x1',router:[]}]}));
 const payment={...base,method:'send_payment',params:[{invoice:'fibt',max_fee_amount:'0x1',trampoline_hops:['enrolled-lsp'],tlc_expiry_limit:'0x5265c00'}]};
 assert.throws(()=>hostedWalletRequest(payment));assert.throws(()=>hostedWalletRequest(payment,'substituted-lsp'));assert.equal(hostedWalletRequest(payment,'enrolled-lsp').method,'send_payment');
 assert.throws(()=>hostedWalletRequest({...payment,params:[{...payment.params[0],tlc_expiry_limit:'0x5265c01'}]},'enrolled-lsp'));
 let forwarded=0;const app=hostedWalletTransport({origin:'https://wallet.example',rootPublicKey:'unused',rpc:async()=>{forwarded++;}}),server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server.once('listening',r));
 try{
  const address=server.address();assert.ok(address&&typeof address==='object');const url='http://127.0.0.1:'+address.port+'/tenant/'+'a'.repeat(64)+'/rpc';
  for(const headers of [{host:'wallet.example',origin:'https://evil.example','x-forwarded-proto':'https'},{host:'wallet.example',origin:'https://wallet.example','x-forwarded-proto':'http'},{host:'evil.example',origin:'https://wallet.example','x-forwarded-proto':'https'}]){const response=await fetch(url,{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({...base,method:'get_payment'})});assert.ok([403,421].includes(response.status));}
  assert.equal(forwarded,0);
 }finally{await new Promise<void>(r=>server.close(()=>r()));}
});
