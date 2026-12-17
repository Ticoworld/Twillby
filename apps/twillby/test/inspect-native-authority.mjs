// Read/deny-only qualification after native authorization was enabled.
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
if(!process.argv.includes('--inspect-isolated-native-authority'))throw Error('Explicit isolated inspection required');
const root='\\\\wsl.localhost\\Ubuntu\\home\\timot\\twillby-work\\tw-wo004-authority\\secrets\\';
const tokens=Object.fromEntries(['observer','payer','invoice-manager'].map(role=>[role,readFileSync(root+role+'.biscuit','utf8').trim()]));
const identities={18314:'02a64b8993f33b2ebd37a4de1c9441f491291a4e779da8e519bcfb7c1f3f56c9c0',18315:'02bcbd0e0d811d13363af1e5998f56e74e6aab8a7aa44005e1ce7d696a4d3f10f6',18316:'03032b99943822e721a651c5a5b9621043017daa9dc3ec81d83215fd2e25121187'};
const results=[],channels=[];
async function rpc(port,role,method,params=[]){
 const response=await fetch('http://127.0.0.1:'+port,{method:'POST',headers:{'content-type':'application/json',...(role?{authorization:'Bearer '+tokens[role]}:{})},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(10000)});
 return await response.json();
}
for(const [port,key] of Object.entries(identities)){
 const info=await rpc(port,'observer','node_info');assert.equal(info.error,undefined);assert.equal(info.result.pubkey,key);assert.equal(info.result.chain_hash,'0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19');
 for(const [role,method,params] of [[null,'node_info',[]],['observer','send_payment_with_router',[{invoice:'invalid-denied-probe',router:[],keysend:false,dry_run:true}]],['observer','new_invoice',[]],['payer','node_info',[]],['payer','settle_invoice',[]],['invoice-manager','send_payment_with_router',[{invoice:'invalid-denied-probe',router:[],keysend:false,dry_run:true}]],...Object.keys(tokens).map(role=>[role,'shutdown_channel',[]])]){
  const denied=await rpc(port,role,method,params);assert.equal(denied.error?.code,-32999);results.push({port:Number(port),role:role??'unauthenticated',method,result:'denied',rpcCode:denied.error.code});
 }
 const observed=await rpc(port,'observer','list_channels',[{only_pending:false}]);assert.equal(observed.error,undefined);
 channels.push({port:Number(port),channels:observed.result.channels.map(channel=>({channelId:channel.channel_id,state:channel.state?.state_name,enabled:channel.enabled,localShannons:BigInt(channel.local_balance).toString(),remoteShannons:BigInt(channel.remote_balance).toString(),pendingHashes:(channel.pending_tlcs||[]).map(tlc=>tlc.payment_hash)}))});
}
const receipt={network:'isolated-devnet',checkedAt:new Date().toISOString(),scope:'Native signature/scope enforcement on three retained identities; no payment, invoice or channel mutation',results,channels};
writeFileSync('../../docs/evidence/receipts/payout-safety-native-rpc-isolation-r1.json',JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(receipt));
