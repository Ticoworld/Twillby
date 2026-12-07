import {readFileSync} from 'node:fs';
import pg from 'pg';
import {fiberRpc,NativeFiberTreasury,NativeFiberRewardTreasury} from './native-treasury.js';
import {treasuryGateway} from './treasury-gateway.js';
import type {TreasuryAdapter} from './treasury.js';
import {isUnresolvedFiberTlc} from './fiber-tlc-state.js';

// RC2 remains test-network-only. This private gateway is never a public admin RPC.
if(process.env.TWILLBY_GATEWAY_NETWORK!=='explicit-devnet-only'||process.env.NODE_ENV==='production')throw Error('Isolated devnet gateway opt-in required');
const required=(name:string)=>{const value=process.env[name];if(!value)throw Error('Incomplete treasury gateway configuration');return value;};
const ledger=new pg.Pool(),registry=new pg.Pool({database:required('TWILLBY_AUTHORITY_DATABASE'),user:required('TWILLBY_AUTHORITY_READER'),password:readFileSync(required('TWILLBY_AUTHORITY_PASSWORD_FILE'),'utf8').trim()});
const identity={genesis:'0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19',publicKey:required('TWILLBY_GATEWAY_NODE_KEY'),asset:'CKB' as const};
const physicalId=required('TWILLBY_PHYSICAL_TREASURY_ID');
const observation=fiberRpc(required('TWILLBY_GATEWAY_NATIVE_RPC'),readFileSync(required('TWILLBY_GATEWAY_NATIVE_OBSERVER_TOKEN_FILE'),'utf8').trim());
const payment=fiberRpc(required('TWILLBY_GATEWAY_NATIVE_RPC'),readFileSync(required('TWILLBY_GATEWAY_NATIVE_PAYER_TOKEN_FILE'),'utf8').trim());
const rpc=(method:string,params:unknown[])=>method==='send_payment_with_router'?payment(method,params):observation(method,params);
const reserved=async()=>String((await ledger.query('SELECT COALESCE(SUM(p.reserved::numeric+p.task_reserved::numeric),0)::text AS total FROM programmes p JOIN treasury_accounts t ON t.id=p.treasury_id WHERE t.physical_account_id=$1',[physicalId])).rows[0].total);
const legacySponsor=new NativeFiberTreasury(rpc,required('TWILLBY_GATEWAY_SPONSOR_CHANNEL'),required('TWILLBY_GATEWAY_PROVIDER_KEY'),reserved,'Fibd');
// The exact ledger claim supplies the provider; a caller cannot submit a router.
const sponsored:TreasuryAdapter={
 capacity:async()=>{const snapshot=await observe();return {available:snapshot.availableShannons,reserved:await reserved(),observedAt:snapshot.observedAt};},
 decodeInvoice:invoice=>legacySponsor.decodeInvoice(invoice),
 reconcile:(reference,hash)=>legacySponsor.reconcile(reference,hash),
 payAuthorized:async input=>{
  const response=await observation('list_channels',[{only_pending:false}]);
  const routes=response.channels.filter((c:any)=>String(c.pubkey).replace(/^0x/,'')===input.destination&&c.state?.state_name==='ChannelReady'&&c.enabled&&!c.udt_type_script&&!c.funding_udt_type_script&&!(c.pending_tlcs||[]).some(isUnresolvedFiberTlc)).sort((a:any,b:any)=>BigInt(a.local_balance)>BigInt(b.local_balance)?-1:1);
  if(!routes.length)return {state:'failed',evidence:{notDispatched:true,routeUnavailable:true}};
  return new NativeFiberTreasury(rpc,routes[0].channel_id,input.destination,reserved,'Fibd').payAuthorized(input);
 }
};
const rewardChannel=process.env.TWILLBY_GATEWAY_REWARD_CHANNEL,rewardPeer=process.env.TWILLBY_GATEWAY_REWARD_PEER;
if(Boolean(rewardChannel)!==Boolean(rewardPeer))throw Error('Incomplete reward route');
const reward=rewardChannel&&rewardPeer?new NativeFiberRewardTreasury(rpc,rewardChannel,rewardPeer,reserved,'Fibd'):undefined;
const observe=async()=>{
 const node=await observation('node_info',[]);
 if(node?.chain_hash!==identity.genesis||String(node.pubkey).toLowerCase().replace(/^0x/,'')!==identity.publicKey)throw Error('Wrong physical treasury');
 const response=await observation('list_channels',[{only_pending:false}]);
 if(!Array.isArray(response?.channels))throw Error('Channel observation unavailable');
 // Exclude every channel containing an unresolved TLC; never infer that old
 // failed/expired payments have released funds merely from their elapsed time.
 const available=response.channels.filter((c:any)=>c.state?.state_name==='ChannelReady'&&c.enabled&&!(c.pending_tlcs||[]).some(isUnresolvedFiberTlc)&&!c.udt_type_script&&!c.funding_udt_type_script)
  .reduce((sum:bigint,c:any)=>sum+BigInt(c.local_balance),0n);
 return {availableShannons:available.toString(),observedAt:new Date().toISOString()};
};
const port=Number(required('TWILLBY_GATEWAY_PORT'));
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid gateway port');
const server=treasuryGateway({ledger,registry,identity,physicalId,publicKey:required('TWILLBY_GATEWAY_BISCUIT_PUBLIC_KEY'),sponsored,reward,observe}).listen(port,'127.0.0.1',()=>console.log('Private treasury authority gateway listening'));
const close=()=>server.close(()=>{void Promise.all([ledger.end(),registry.end()]).then(()=>process.exit(0));});
process.once('SIGTERM',close);process.once('SIGINT',close);
