import {udtSettlementAsset, encodeFiberTypeScript} from './settlement-assets.js';
import {testNetwork,allowTestDeployment} from './test-network.js';
import {readFileSync} from 'node:fs';
import pg from 'pg';
import {fiberRpc,NativeFiberTreasury,NativeFiberRewardTreasury} from './native-treasury.js';
import {treasuryGateway} from './treasury-gateway.js';
import type {TreasuryAdapter} from './treasury.js';
import {dispatchSponsorRoute,verifiedSponsorRoutes} from './verified-sponsor-routes.js';
import {DedicatedHostedRewardTreasury} from './dedicated-hosted-reward-treasury.js';
import {HostedRewardTreasury} from './hosted-reward-treasury.js';

// RC2 remains test-network-only. This private gateway is never a public admin RPC.
const network=testNetwork(process.env.TWILLBY_GATEWAY_NETWORK);allowTestDeployment(network,process.env);
const required=(name:string)=>{const value=process.env[name];if(!value)throw Error('Incomplete treasury gateway configuration');return value;};
const ledger=new pg.Pool(),registry=new pg.Pool({database:required('TWILLBY_AUTHORITY_DATABASE'),user:required('TWILLBY_AUTHORITY_READER'),password:readFileSync(required('TWILLBY_AUTHORITY_PASSWORD_FILE'),'utf8').trim()});
const assetFile=process.env.TWILLBY_GATEWAY_ASSET_FILE;
const asset=assetFile?udtSettlementAsset(network.genesis,JSON.parse(readFileSync(assetFile,'utf8'))):undefined;
const identity={genesis:network.genesis,publicKey:required('TWILLBY_GATEWAY_NODE_KEY'),asset:asset?.id??'CKB'};
const physicalId=required('TWILLBY_PHYSICAL_TREASURY_ID');
const observation=fiberRpc(required('TWILLBY_GATEWAY_NATIVE_RPC'),readFileSync(required('TWILLBY_GATEWAY_NATIVE_OBSERVER_TOKEN_FILE'),'utf8').trim());
const payment=fiberRpc(required('TWILLBY_GATEWAY_NATIVE_RPC'),readFileSync(required('TWILLBY_GATEWAY_NATIVE_PAYER_TOKEN_FILE'),'utf8').trim());
const rpc=(method:string,params:unknown[])=>['send_payment_with_router','send_payment'].includes(method)?payment(method,params):observation(method,params);
const hostedConfig=process.env.TWILLBY_GATEWAY_BROWSER_WALLET_CONFIG_FILE?JSON.parse(readFileSync(process.env.TWILLBY_GATEWAY_BROWSER_WALLET_CONFIG_FILE,'utf8')):undefined;
if(hostedConfig&&(!/^(02|03)[0-9a-f]{64}$/.test(hostedConfig.lspKey)||!hostedConfig.walletOrigin?.startsWith('https://')))throw Error('Enrolled wallet route configuration required');
const reserved=async()=>String((await ledger.query('SELECT COALESCE(SUM(p.reserved::numeric+p.task_reserved::numeric),0)::text AS total FROM programmes p JOIN treasury_accounts t ON t.id=p.treasury_id WHERE t.physical_account_id=$1',[physicalId])).rows[0].total);
const dedicatedChannel=process.env.TWILLBY_GATEWAY_DEDICATED_REWARD_CHANNEL;
if(dedicatedChannel&&(!hostedConfig||process.env.TWILLBY_GATEWAY_COMMERCE_CHANNEL||process.env.TWILLBY_GATEWAY_COMMERCE_CHANNELS||
 process.env.TWILLBY_GATEWAY_REWARD_CHANNEL||process.env.TWILLBY_GATEWAY_REWARD_PEER))
 throw Error('Dedicated hosted rewards require exclusive gateway configuration');
if(asset&&(hostedConfig||dedicatedChannel||process.env.TWILLBY_GATEWAY_REWARD_CHANNEL||
 process.env.TWILLBY_GATEWAY_COMMERCE_CHANNEL||process.env.TWILLBY_GATEWAY_COMMERCE_CHANNELS))
 throw Error('UDT treasury requires one pinned sponsored route');
const admittedRelay=process.env.TWILLBY_GATEWAY_ADMITTED_PUDGE_RELAY;
if(admittedRelay&&(!asset||network.code!=='pudge-testnet'||process.env.NODE_ENV!=='production'||process.env.TWILLBY_PUBLIC_ACCESS!=='explicit-testnet-only'))throw Error('Public relay requires explicit Pudge UDT deployment');
const routedUdt=process.env.TWILLBY_GATEWAY_QUALIFICATION_RELAY;
if(routedUdt&&(process.env.NODE_ENV!=='test'||process.env.TWILLBY_TEST_DATABASE!=='1'||process.env.PGDATABASE!=='twillby_gate_test'))throw Error('Pinned relay requires the isolated qualification ledger');
if(admittedRelay&&routedUdt)throw Error('Configure one relay authority');
const relayPolicy=admittedRelay||routedUdt;
const legacySponsor=new NativeFiberTreasury(rpc,dedicatedChannel||required('TWILLBY_GATEWAY_SPONSOR_CHANNEL'),dedicatedChannel?hostedConfig.lspKey:required('TWILLBY_GATEWAY_PROVIDER_KEY'),asset?async()=>'0':reserved,network.currency,asset,relayPolicy?JSON.parse(relayPolicy):undefined);
const firstCommerceChannel=process.env.TWILLBY_GATEWAY_COMMERCE_CHANNEL;
const additionalCommerceChannels=process.env.TWILLBY_GATEWAY_COMMERCE_CHANNELS;
if(additionalCommerceChannels&&!firstCommerceChannel)throw Error('Additional commerce channels require a primary commerce channel');
const configuredCommerceChannels=[...(firstCommerceChannel?[firstCommerceChannel]:[]),
 ...(additionalCommerceChannels?additionalCommerceChannels.split(','):[])];
const commerceChannels=new Set(configuredCommerceChannels);
if(commerceChannels.size!==configuredCommerceChannels.length||
 configuredCommerceChannels.some(channel=>!/^0x[0-9a-f]{64}$/.test(channel)))throw Error('Invalid dedicated commerce channels');
const dedicated=dedicatedChannel?new DedicatedHostedRewardTreasury(
 legacySponsor,rpc,dedicatedChannel,hostedConfig.lspKey,network.genesis,identity.publicKey,reserved
):undefined;
const commerceRoutes=(channels:Parameters<typeof verifiedSponsorRoutes>[0],destination?:string)=>
 verifiedSponsorRoutes(channels,destination).filter(channel=>!commerceChannels.size||commerceChannels.has(channel.channel_id));
// The exact ledger claim supplies the provider; a caller cannot submit a router.
const sponsored:TreasuryAdapter={
 capacity:async destination=>{
  if(dedicated)return {...await dedicated.capacity(),available:'0'};
  const snapshot=await observe();
  const routes=commerceRoutes(snapshot.channels,destination);
  const available=destination?routes[0]?.local_balance??'0':commerceChannels.size
   ?routes.reduce((total,channel)=>total+BigInt(channel.local_balance),0n):snapshot.availableShannons;
  return {available:BigInt(available).toString(),reserved:await reserved(),observedAt:snapshot.observedAt};
 },
 decodeInvoice:invoice=>legacySponsor.decodeInvoice(invoice),
 reconcile:(reference,hash)=>legacySponsor.reconcile(reference,hash),
 payAuthorized:async input=>{
  if(dedicated)return {state:'failed',evidence:{notDispatched:true,routeUnavailable:true}};
  const response=await observation('list_channels',[{only_pending:false}]);
  const routes=commerceRoutes(response.channels,input.destination);
  return dispatchSponsorRoute(routes,BigInt(input.amount)+BigInt(input.maxFee),route=>
    new NativeFiberTreasury(rpc,route.channel_id,input.destination,reserved,network.currency).payAuthorized(input)
  );
 }
};
const rewardChannel=process.env.TWILLBY_GATEWAY_REWARD_CHANNEL,rewardPeer=process.env.TWILLBY_GATEWAY_REWARD_PEER;
if(Boolean(rewardChannel)!==Boolean(rewardPeer))throw Error('Incomplete reward route');
const reward:TreasuryAdapter={
 capacity:async()=>{
  if(dedicated)return dedicated.capacity();
  const snapshot=await observe();
  const available=verifiedSponsorRoutes(snapshot.channels).filter(channel=>!commerceChannels.has(channel.channel_id))
   .reduce((total,channel)=>total+BigInt(channel.local_balance),0n);
  return {available:available.toString(),reserved:await reserved(),observedAt:snapshot.observedAt};
 },decodeInvoice:sponsored.decodeInvoice,reconcile:sponsored.reconcile,
 payAuthorized:async input=>{
  if(hostedConfig){const browser=(await ledger.query(`SELECT 1 FROM reward_payout_attempts p JOIN member_rewards r ON r.id=p.reward_id JOIN member_payment_accounts a ON a.id=r.member_account_id JOIN browser_member_connections b ON b.account_id=a.id WHERE p.reference=$1 AND p.payment_hash=$2 AND p.destination=$3 AND a.member_id=r.member_id AND a.account_kind='hosted_browser' AND b.member_id=r.member_id AND b.lsp_key=$4 AND b.wallet_origin=$5 AND b.network_genesis=$6`,[input.reference,input.paymentHash,input.destination,hostedConfig.lspKey,hostedConfig.walletOrigin,network.genesis])).rowCount;
   // RC2 does not expose an exact first-hop selector for this trampoline dispatch.
   if(dedicated)return browser?dedicated.payAuthorized(input):{state:'failed',evidence:{notDispatched:true,routeUnavailable:true}};
   if(browser&&commerceChannels.size)return {state:'failed',evidence:{notDispatched:true,routeUnavailable:true}};
   if(browser)return new HostedRewardTreasury(sponsored,rpc,hostedConfig.lspKey).payAuthorized(input);
  }
  const response=await observation('list_channels',[{only_pending:false}]);
  const routes=verifiedSponsorRoutes(response.channels).filter(c=>!commerceChannels.has(c.channel_id)).sort((a,b)=>{
   const directA=String(a.pubkey).replace(/^0x/,'')===input.destination,directB=String(b.pubkey).replace(/^0x/,'')===input.destination;
   return Number(directB)-Number(directA);
  });
  // Try route construction only until an adapter reports possible dispatch.
  // Definitive pre-dispatch rejection permits trying another ready first hop.
  for(const c of routes){const result=await new NativeFiberRewardTreasury(rpc,c.channel_id,String(c.pubkey).replace(/^0x/,''),reserved,network.currency).payAuthorized(input);if(result.state!=='failed'||!(result.evidence as any)?.notDispatched)return result;}
  return {state:'failed',evidence:{notDispatched:true,routeUnavailable:true}};
 }
};
const observe=async()=>{
 if(asset){
  const node=await observation('node_info',[]);
  if(node?.chain_hash!==identity.genesis||String(node.pubkey).replace(/^0x/,'')!==identity.publicKey||
     !node.udt_cfg_infos?.some((entry:any)=>encodeFiberTypeScript(entry.script)===asset.encodedScript))
   throw Error('Wrong physical UDT treasury');
  const view=await legacySponsor.capacity();
  return {availableShannons:view.available,observedAt:view.observedAt,channels:[]};
 }
 if(dedicated){const view=await dedicated.capacity();return {availableShannons:view.available,observedAt:view.observedAt,channels:[]};}
 const node=await observation('node_info',[]);
 if(node?.chain_hash!==identity.genesis||String(node.pubkey).toLowerCase().replace(/^0x/,'')!==identity.publicKey)throw Error('Wrong physical treasury');
 const response=await observation('list_channels',[{only_pending:false}]);
 if(!Array.isArray(response?.channels))throw Error('Channel observation unavailable');
 // Exclude every channel containing an unresolved TLC; never infer that old
 // failed/expired payments have released funds merely from their elapsed time.
 const available=verifiedSponsorRoutes(response.channels).reduce((sum,c)=>sum+BigInt(c.local_balance),0n);
 return {availableShannons:available.toString(),observedAt:new Date().toISOString(),channels:response.channels};
};
const port=Number(required('TWILLBY_GATEWAY_PORT'));
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid gateway port');
const server=treasuryGateway({ledger,registry,identity,physicalId,publicKey:required('TWILLBY_GATEWAY_BISCUIT_PUBLIC_KEY'),sponsored:asset?legacySponsor:sponsored,reward:asset?undefined:reward,observe}).listen(port,'127.0.0.1',()=>console.log('Private treasury authority gateway listening'));
const close=()=>server.close(()=>{void Promise.all([ledger.end(),registry.end()]).then(()=>process.exit(0));});
process.once('SIGTERM',close);process.once('SIGINT',close);
