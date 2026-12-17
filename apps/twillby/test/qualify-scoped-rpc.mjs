// Real scoped-auth inspection only. Forbidden methods carry no valid payment
// invoice, hash, preimage or channel, and dry_run is true for payment probes.
import {readFileSync,writeFileSync} from 'node:fs';
import {authorizeRpcCapability} from '../build/rpc-capabilities.js';
import assert from 'node:assert/strict';
if(!process.argv.includes('--inspect-scoped-devnet-rpc'))throw Error('Explicit scoped devnet inspection required');
const root='\\\\wsl.localhost\\Ubuntu\\home\\timot\\twillby-work\\tw-wo004-authority\\secrets\\';
const publicKey='17b172749be74276f0ed35a5d0685752684a3c5722114bba447a2f301136db79';
const roles=Object.fromEntries(['observer','payer','invoice-manager'].map(role=>[role,readFileSync(root+role+'.biscuit','utf8').trim()]));
const results=[];
async function request(role,method,allowed){
 const params=method==='node_info'?[]:method==='send_payment_with_router'?[{invoice:'invalid-dry-run-inspection',router:[],keysend:false,dry_run:true}]:[];
 const response=await fetch('http://127.0.0.1:18316',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+roles[role]},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(8000)});
 const body=await response.json();
 if(allowed){assert.equal(body.error,undefined);assert.equal(body.result.chain_hash,'0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19');}
 else assert.equal(body.error?.code,-32999,role+' must be denied '+method);
 results.push({role,method,result:allowed?'authorized-read':'denied',rpcErrorCode:body.error?.code??null});
}
await authorizeRpcCapability(publicKey,roles.observer,'observe','node_info');
await assert.rejects(authorizeRpcCapability(publicKey,roles.observer,'payment','send_payment_with_router'));
await authorizeRpcCapability(publicKey,roles.payer,'payment','send_payment_with_router');
await assert.rejects(authorizeRpcCapability(publicKey,roles.payer,'invoice','settle_invoice'));
await authorizeRpcCapability(publicKey,roles['invoice-manager'],'invoice','settle_invoice');
await request('observer','node_info',true);await request('observer','send_payment_with_router',false);await request('observer','new_invoice',false);
await request('payer','node_info',false);await request('payer','settle_invoice',false);
await request('invoice-manager','node_info',true);await request('invoice-manager','send_payment_with_router',false);
for(const role of Object.keys(roles))await request(role,'shutdown_channel',false);
const receipt={network:'isolated-devnet',checkedAt:new Date().toISOString(),scope:'Real native RC2 authorization plus official WASM/CLI wire compatibility. No payment, invoice or channel mutation.',results};
writeFileSync('../../docs/evidence/receipts/payout-safety-scoped-rpc-auth-r1.json',JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(receipt));
