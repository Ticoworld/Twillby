/** Observe a Pudge UDT hold until the native TLC resolves. Use dedicated test signers. */
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {fiberRpc,isMissingFiberPayment} from '../build/native-treasury.js';
import {encodeFiberTypeScript,settlementUnits,udtSettlementAsset} from '../build/settlement-assets.js';
import {testNetwork} from '../build/test-network.js';

const [phase,configPath,evidencePath]=process.argv.slice(2);
assert.ok(['start','observe'].includes(phase)&&configPath&&evidencePath,'Use start|observe CONFIG EVIDENCE');
const config=JSON.parse(readFileSync(configPath,'utf8'));
const network=testNetwork('explicit-pudge-only');
const resolve=({url,observerFile},credential=observerFile)=>fiberRpc(url,readFileSync(credential,'utf8').trim());
const payer=resolve(config.payer), receiver=resolve(config.receiver);
const [source,target]=await Promise.all([payer('node_info',[]),receiver('node_info',[])]);
assert.equal(source.chain_hash,network.genesis);
assert.equal(target.chain_hash,network.genesis);
assert.equal(source.pubkey,config.payer.publicKey);
assert.equal(target.pubkey,config.receiver.publicKey);
assert.notEqual(source.pubkey,target.pubkey);
const asset=udtSettlementAsset(network.genesis,config.typeScript);
const exact=c=>c.funding_udt_type_script&&encodeFiberTypeScript(c.funding_udt_type_script)===asset.encodedScript;
const channels=async rpc=>(await rpc('list_channels',[{only_pending:false}])).channels;
const routeChannels=async()=>{
 const [outbound,inbound]=await Promise.all([channels(payer),channels(receiver)]);
 const a=outbound.find(c=>c.channel_id===config.channelId), b=inbound.find(c=>c.channel_id===config.channelId);
 assert.ok(a&&b&&exact(a)&&exact(b),'Exact dedicated channel is required on both peers');
 assert.equal(a.pubkey,target.pubkey);
 assert.equal(b.pubkey,source.pubkey);
 assert.equal(a.channel_outpoint,b.channel_outpoint);
 return [a,b];
};
const [outbound,inbound]=await routeChannels();
const evidence=phase==='start'?{
 network:network.code,asset:asset.id,channelId:config.channelId,payer:source.pubkey,receiver:target.pubkey,
 paymentHash:'0x'+createHash('sha256').update(randomBytes(32)).digest('hex'),
 amount:settlementUnits(config.amountUnits).toString(),observations:[],
}:JSON.parse(readFileSync(evidencePath,'utf8'));
assert.equal(evidence.asset,asset.id);
assert.equal(evidence.channelId,config.channelId);
assert.equal(evidence.payer,source.pubkey);
assert.equal(evidence.receiver,target.pubkey);
const save=(flag='w')=>writeFileSync(evidencePath,JSON.stringify(evidence,null,2)+'\n',{flag,mode:0o600});
const hex=x=>'0x'+BigInt(x).toString(16);
if(phase==='start'){
 assert.ok(BigInt(evidence.amount)>0n&&BigInt(outbound.local_balance)>=BigInt(evidence.amount));
 for(const channel of [outbound,inbound]){
  assert.equal(channel.state.state_name,'ChannelReady');
  assert.equal(channel.pending_tlcs?.length??0,0);
 }
 save('wx');
 const expiry=settlementUnits(config.finalTlcDeltaMs);
 const createInvoice=resolve(config.receiver,config.receiver.invoiceFile);
 const invoice=await createInvoice('new_invoice',[{
  amount:hex(evidence.amount),currency:network.currency,payment_hash:evidence.paymentHash,
  udt_type_script:asset.script,hash_algorithm:'sha256',allow_mpp:false,allow_trampoline_routing:false,
  expiry:'0xf',final_expiry_delta:hex(expiry),
 }]);
 const send=resolve(config.payer,config.payer.paymentFile);
 const route=await send('build_router',[{amount:hex(evidence.amount),udt_type_script:asset.script,
  final_tlc_expiry_delta:hex(expiry+60000n),hops_info:[{pubkey:target.pubkey,channel_outpoint:outbound.channel_outpoint}],
 }]);
 const [hop]=route.router_hops;
 assert.equal(route.router_hops.length,1);
 assert.equal(hop.target,target.pubkey);
 assert.equal(hop.channel_outpoint,outbound.channel_outpoint);
 assert.equal(BigInt(hop.amount_received),BigInt(evidence.amount));
 evidence.dispatchStartedAt=new Date().toISOString();
 save();
 const result=await send('send_payment_with_router',[{invoice:invoice.invoice_address,router:route.router_hops,keysend:false,dry_run:false}]);
 assert.equal(result.payment_hash,evidence.paymentHash);
}
const [a,b]=await routeChannels();
const params=[{payment_hash:evidence.paymentHash}];
const [invoice,payment]=await Promise.all([receiver('get_invoice',params),payer('get_payment',params).catch(error=>{
 if(isMissingFiberPayment(error,evidence.paymentHash))return {status:'NotFound'};
 throw error;
})]);
const ownTlcs=c=>(c.pending_tlcs??[]).filter(tlc=>tlc.payment_hash===evidence.paymentHash);
const snapshot={at:new Date().toISOString(),invoice:invoice.status,payment:payment.status,senderTlcs:ownTlcs(a),receiverTlcs:ownTlcs(b)};
evidence.observations.push(snapshot);
save();
console.log(JSON.stringify(snapshot));
