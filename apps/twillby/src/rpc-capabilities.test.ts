import {test} from 'node:test';
import assert from 'node:assert/strict';
import {biscuitRuntime} from './biscuit-runtime.js';
import {authorizeRpcCapability} from './rpc-capabilities.js';
test('official Biscuit verification separates observation, payment, invoice and admin authority',async()=>{
 const runtime=await biscuitRuntime(),keys=new runtime.KeyPair(0),privateKey=keys.getPrivateKey(),publicKey=keys.getPublicKey();
 const encodedPublic=publicKey.toString();
 try{
  for(const [facts,allowed,denied] of [
   ['read("node"); read("payments");',['observe','get_payment'],['payment','send_payment_with_router']],
   ['write("payments");',['payment','send_payment_with_router'],['invoice','settle_invoice']],
   ['write("invoices");',['invoice','cancel_invoice'],['observe','get_invoice']],
  ] as const){
   const builder=new runtime.BiscuitBuilder();builder.addCode(facts);const token=builder.build(privateKey);
   try{await authorizeRpcCapability(encodedPublic,token.toBase64(),allowed[0],allowed[1]);await assert.rejects(authorizeRpcCapability(encodedPublic,token.toBase64(),denied[0],denied[1]));await assert.rejects(authorizeRpcCapability(encodedPublic,token.toBase64(),'payment','shutdown_channel'));}finally{token.free();}
  }
  const expired=new runtime.BiscuitBuilder();expired.addCode('read("node"); check if time($now), $now < 2020-01-01T00:00:00Z;');const token=expired.build(privateKey);
  try{await assert.rejects(authorizeRpcCapability(encodedPublic,token.toBase64(),'observe','node_info'));}finally{token.free();}
  await assert.rejects(authorizeRpcCapability(encodedPublic,'invalid-token','observe','node_info'));
  const gatewayBuilder=new runtime.BiscuitBuilder();gatewayBuilder.addCode('write("payments");');const parent=gatewayBuilder.build(privateKey);
  const block=new runtime.BlockBuilder();block.addCode('check if audience("twillby-treasury-gateway");');const restricted=parent.appendBlock(block);
  try{
   await authorizeRpcCapability(encodedPublic,restricted.toBase64(),'payment','send_payment_with_router');
   const nativeBuilder=new runtime.AuthorizerBuilder();nativeBuilder.addCode('allow if write("payments");');const native=nativeBuilder.buildAuthenticated(restricted);
   try{assert.throws(()=>native.authorizeWithLimits({max_facts:1000,max_iterations:100,max_time:{secs:0,nanos:10000000}}));}finally{native.free();}
  }finally{restricted.free();parent.free();}
 }finally{publicKey.free();privateKey.free();keys.free();}
});
