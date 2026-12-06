import {readFileSync} from 'node:fs';
import type {Pool} from 'pg';
import {fiberRpc,NativeFiberTreasury,NativeFiberRewardTreasury} from './native-treasury.js';
import {ReferenceProvider} from './reference-provider.js';
import {isDisposableTestDatabaseName} from './test-database-guard.js';

/** Opt-in only; the app cannot select a simulated adapter for a live checkout. */
export function liveConfig(pool:Pool){
 const network=process.env.TWILLBY_ENABLE_TESTNET_PAYMENTS;
 if(!network)return null;
 if(process.env.NODE_ENV==='production')throw Error('Testnet payment configuration is unavailable in production');
 if(!['explicit-pudge-only','explicit-devnet-only'].includes(network))throw Error('Explicit supported test network required');
 const currency=network==='explicit-devnet-only'?'Fibd':'Fibt';
 const chain=network==='explicit-devnet-only'?'0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19':'0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606';
 const {TWILLBY_FIBER_RPC:url,TWILLBY_FIBER_TOKEN_FILE:tokenFile,TWILLBY_TREASURY_CHANNEL:channel,TWILLBY_TREASURY_REF:reference,TWILLBY_PROVIDER_URL:providerUrl,TWILLBY_PROVIDER_KEY_FILE:providerKeyFile,TWILLBY_PROVIDER_PUBKEY:providerKey,TWILLBY_MAX_FEE_SHANNONS:fee,TWILLBY_TREASURY_OWNER_ID:ownerId,TWILLBY_TREASURY_OWNER_EMAIL:ownerEmail,TWILLBY_ENABLE_MEMBER_REWARD_PAYOUTS:rewardEnabled,TWILLBY_MEMBER_PAYOUT_CHANNEL:rewardChannel,TWILLBY_MEMBER_PAYOUT_PEER_KEY:rewardPeerKey}=process.env;
 const normalizedOwnerEmail=ownerEmail?.trim().toLowerCase();
 const testOwnerAllowed=process.env.TWILLBY_TEST_DATABASE==='1'&&isDisposableTestDatabaseName(process.env.PGDATABASE)&&['explicit-devnet-only','explicit-pudge-only'].includes(network);
 const ownerIdValid=!!ownerId&&/^[0-9a-f-]{36}$/i.test(ownerId);
 const ownerEmailValid=!!normalizedOwnerEmail&&/^[^\s@]+@[^\s@]+\.test\.invalid$/i.test(normalizedOwnerEmail);
 if(!url||!tokenFile||!channel||!reference||reference==='unconfigured'||!providerUrl||!providerKeyFile||!providerKey||!fee||!/^\d+$/.test(fee)||!/^0x[0-9a-f]{64}$/i.test(channel)||! /^(02|03)[0-9a-f]{64}$/i.test(providerKey))throw Error('Incomplete testnet configuration');
 if(ownerIdValid===ownerEmailValid||(!ownerIdValid&&(!testOwnerAllowed||!ownerEmailValid)))throw Error('Treasury owner must be one explicit user; test email binding is allowed only on the isolated devnet test database');

 const rpc=fiberRpc(url,readFileSync(tokenFile,'utf8').trim());
 const provider=new ReferenceProvider(providerUrl,readFileSync(providerKeyFile,'utf8').trim());
 const reserved=async()=>{const r=await pool.query('SELECT COALESCE(SUM(p.reserved+p.task_reserved),0)::text AS total FROM programmes p JOIN treasury_accounts t ON t.id=p.treasury_id WHERE t.adapter_reference=$1',[reference]);return r.rows[0].total as string;};
 const treasury=new NativeFiberTreasury(rpc,channel,providerKey,reserved,currency);
 let memberTreasury:NativeFiberRewardTreasury|null=null;
 const rewardRouteConfigured=Boolean(rewardChannel||rewardPeerKey||rewardEnabled);
 if(rewardRouteConfigured){
  if(rewardEnabled!=='explicit-testnet-only'||!rewardChannel||!/^0x[0-9a-f]{64}$/i.test(rewardChannel)||rewardChannel===channel||!rewardPeerKey||! /^(02|03)[0-9a-f]{64}$/i.test(rewardPeerKey))
   throw Error('Member reward route requires explicit isolated testnet configuration');
  memberTreasury=new NativeFiberRewardTreasury(rpc,rewardChannel,rewardPeerKey,reserved,currency);
 }
 const readiness=async()=>{const node=await rpc('node_info',[]);if(node?.chain_hash!==chain||String(node.pubkey).toLowerCase()===providerKey.toLowerCase())throw Error('Wrong chain or provider is treasury node');return treasury.capacity();};
 const memberReadiness=async()=>{if(!memberTreasury)throw Error('Member reward route is not configured');const node=await rpc('node_info',[]);if(node?.chain_hash!==chain||String(node.pubkey).toLowerCase()===normalize(rewardPeerKey!))throw Error('Wrong chain or member route peer');return memberTreasury.capacity();};
 return {reference,ownerId:ownerIdValid?ownerId:undefined,ownerEmail:ownerEmailValid?normalizedOwnerEmail:undefined,network:network==='explicit-devnet-only'?'isolated devnet':'Pudge testnet',networkCode:network==='explicit-devnet-only'?'isolated-devnet' as const:'pudge-testnet' as const,provider,providerUrl:providerUrl.replace(/\/$/,''),providerKey:providerKey.toLowerCase(),fee,treasury,memberTreasury,readiness,memberReadiness};
}

function normalize(value:string){return value.toLowerCase().replace(/^0x/,'');}
