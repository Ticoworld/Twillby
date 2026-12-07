import {readFileSync,writeFileSync,openSync,closeSync} from 'node:fs';
import assert from 'node:assert/strict';
const observer=readFileSync('//wsl.localhost/Ubuntu/home/timot/twillby-work/tw-wo004-authority/secrets/observer.biscuit','utf8').trim();
async function rpc(port,method,params=[]){const r=await fetch('http://127.0.0.1:'+port,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+observer},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(10000)});const b=await r.json();if(b.error)throw Error('RPC '+b.error.code);return b.result;}
const opening=JSON.parse(readFileSync('../../.runtime/transactions/TW-WO-005A-organizer-two-provider-b-opening-r2.json','utf8'));assert.equal(opening.state,'acknowledged');
let left,right;for(let i=0;i<18;i++){
 left=(await rpc(18316,'list_channels',[{only_pending:false}])).channels.find(c=>c.pubkey===opening.receiver);right=(await rpc(18415,'list_channels',[{only_pending:false}])).channels.find(c=>c.pubkey===opening.sender);
 if(left?.state.state_name==='ChannelReady'&&right?.state.state_name==='ChannelReady')break;
 await rpc(8114,'generate_block');await new Promise(r=>setTimeout(r,600));
}
assert.equal(left?.state.state_name,'ChannelReady');assert.equal(right?.state.state_name,'ChannelReady');assert.equal(left.channel_id,right.channel_id);
const path='../../.runtime/transactions/TW-WO-005A-organizer-two-provider-b-confirmation-r1.json';closeSync(openSync(path,'wx',0o600));const record={network:'isolated-devnet',state:'both-peers-ready',sender:opening.sender,receiver:opening.receiver,channelId:left.channel_id,channelOutpoint:left.channel_outpoint,senderLocal:BigInt(left.local_balance).toString(),receiverLocal:BigInt(right.local_balance).toString(),offered:BigInt(left.offered_tlc_balance).toString(),received:BigInt(right.received_tlc_balance).toString()};writeFileSync(path,JSON.stringify(record,null,2)+'\n');console.log(JSON.stringify(record));
