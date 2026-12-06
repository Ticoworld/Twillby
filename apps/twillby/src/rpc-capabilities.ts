import {biscuitRuntime} from './biscuit-runtime.js';

export const capabilityMethods={
 observe:{node_info:'node',list_channels:'channels',get_payment:'payments',get_invoice:'invoices',parse_invoice:'invoices',build_router:'payments'},
 payment:{send_payment_with_router:'payments'},
 invoice:{new_invoice:'invoices',settle_invoice:'invoices',cancel_invoice:'invoices'},
} as const;
export type RpcCapability=keyof typeof capabilityMethods;
export const TREASURY_GATEWAY_AUDIENCE='twillby-treasury-gateway';

/** Both method allowlisting and cryptographic token scope are enforced. Admin
 * methods are deliberately absent, including unrestricted send_payment.
 */
export async function authorizeRpcCapability(publicKeyHex:string,encodedToken:string,capability:RpcCapability,method:string,now=new Date()){
 if(encodedToken.length>16384||!Object.hasOwn(capabilityMethods[capability],method))throw Error('RPC capability rejected');
 const resource=(capabilityMethods[capability] as Record<string,string>)[method],permission=capability==='observe'?'read':'write';
 const runtime=await biscuitRuntime();
 let publicKey,token,builder,authorizer;
 try{
  publicKey=runtime.PublicKey.fromString(publicKeyHex.replace(/^ed25519\//,''),0);
  token=runtime.Biscuit.fromBase64(encodedToken,publicKey);
  builder=new runtime.AuthorizerBuilder();
  builder.addCode(`time(${now.toISOString()}); audience("${TREASURY_GATEWAY_AUDIENCE}"); allow if ${permission}("${resource}");`);
  const building=builder;builder=undefined;authorizer=building.buildAuthenticated(token);authorizer.authorizeWithLimits({max_facts:1000,max_iterations:100,max_time:{secs:0,nanos:10000000}});
 }catch{throw Error('RPC capability rejected');}
 finally{authorizer?.free();builder?.free();token?.free();publicKey?.free();}
}
