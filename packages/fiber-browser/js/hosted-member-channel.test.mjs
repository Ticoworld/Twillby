import {test,mock} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('./hosted-member-channel.mjs',import.meta.url),'utf8')
 .replace("from '/pkg/twillby_fiber_browser.js'","from 'data:text/javascript,export const ckbTransactionHash=()=>%22verified-anchor%22;export const decodeSignedInvoice=()=>%7B%7D;'")
 .replaceAll("from './", "from '"+new URL('./',import.meta.url).href);
const {hostedMemberChannel}=await import('data:text/javascript,'+encodeURIComponent(source));

test('an acknowledged activation resumes with the original request and no new signer allocation',async()=>{
 const request={funding_lock_script:{args:'approved-lock'}};
 const vault={};
 const openTenantChannel=mock.fn(async input=>{
  assert.deepEqual(JSON.parse(input),request);
  return JSON.stringify({channel_id:'original-channel',unsigned_funding_tx:{}});
 });
 const allocatePendingChannel=mock.fn(async()=>{throw Error('The retained opening already has a signer');});
 const save=mock.fn(async()=>{});
 const channel=hostedMemberChannel({
  vault:()=>vault, config:()=>({provisioningEnabled:true,openingNetwork:{}}),
  signer:()=>({openTenantChannel,allocatePendingChannel,processChannelSigningStatus:async()=>JSON.stringify({result:'idle'}),
   openingRecoveryState:async()=>JSON.stringify([]),hasVerifiedOpeningExit:async()=>false}),
  provision:async()=>({state:'acknowledged',opening_request:request,funding_mode:'member',channel_id:'original-channel'}),
  rpc:async method=>method==='list_channels'?{channels:[]}:{status:{}},
  onState:()=>{},onCancellation:()=>{},save,
 });
 await channel.open();
 assert.equal(allocatePendingChannel.mock.callCount(),0);
 assert.equal(openTenantChannel.mock.callCount(),1);
 assert.equal(vault.fundingMode,'member');
 assert.deepEqual(vault.fundingAnchor,{tx_hash:'verified-anchor',index:'0x0'});
 assert.equal(vault.openingIntent,undefined);
});

test('an interrupted activation retains the exact request before the broker is called',async()=>{
 const vault={exitScript:{}};
 const material={base_public_keys:{tlc_base_key:'original'}};
 const allocatePendingChannel=mock.fn(async()=>JSON.stringify(material));
 const openTenantChannel=mock.fn(async input=>{
  assert.deepEqual(JSON.parse(input),vault.openingIntent.request);
  throw Error('Transport interrupted');
 });
 const channel=hostedMemberChannel({
  vault:()=>vault,config:()=>({provisioningEnabled:true,lspKey:'lsp',openingNetwork:{}}),
  signer:()=>({allocatePendingChannel,openTenantChannel}),
  provision:async()=>({state:'not-requested',memberFundingLock:{args:'approved-lock'}}),
  save:async()=>{},
 });
 await assert.rejects(channel.open('member'),/Transport interrupted/);
 await assert.rejects(channel.open('member'),/Transport interrupted/);
 assert.equal(allocatePendingChannel.mock.callCount(),1);
 assert.equal(openTenantChannel.mock.callCount(),2);
 assert.equal(vault.openingIntent.mode,'member');
});
