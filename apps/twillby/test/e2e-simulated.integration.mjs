// Isolated integration test only: every Fiber response below is simulated.
import {test} from 'node:test';import {strict as assert} from 'node:assert';import {createServer} from 'node:http';import {spawn} from 'node:child_process';import {randomUUID,createHash,randomBytes} from 'node:crypto';import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import pg from 'pg';
import {biscuitRuntime} from '../build/biscuit-runtime.js';
import {treasuryGateway} from '../build/treasury-gateway.js';
import {fiberRpc,NativeFiberTreasury,NativeFiberRewardTreasury} from '../build/native-treasury.js';
import {ledgerIdentity} from '../build/treasury-admission.js';
const appOrigin='http://127.0.0.1:18780',providerUrl='http://127.0.0.1:18781',fiberUrl='http://127.0.0.1:18782',providerKey='02'+'12'.repeat(32),treasuryKey='03'+randomBytes(32).toString('hex'),channel='0x'+'56'.repeat(32),channelOutpoint='0x'+'56'.repeat(32)+'00000000',pudge='0x10639e0895502b5688a6be8cf69460d76541bfa4821629d86d62ba0aae3f9606';
const safeTestDatabase=process.env.TWILLBY_TEST_DATABASE==='1'&&/(^|[_-])test([_-]|$)/i.test(process.env.PGDATABASE||'');
test('simulated end-to-end sponsored access retains accounting and delivers once',{skip:!safeTestDatabase},async()=>{
 const providerDatabase=process.env.PROVIDER_PGDATABASE;
 assert.ok(providerDatabase && /(^|[_-])test([_-]|$)/i.test(providerDatabase) && providerDatabase !== process.env.PGDATABASE,
  'Set PROVIDER_PGDATABASE to a separate disposable test database.');
 const providerSetup=new pg.Pool({database:providerDatabase});
 try{
  const {rows:[schema]}=await providerSetup.query("SELECT current_database() AS name,to_regclass('provider_orders') AS orders");
  assert.equal(schema.name,providerDatabase);
  assert.ok(schema.orders,'Apply sql/provider_001.sql to the disposable provider database before running test:e2e.');
 }finally{await providerSetup.end();}
 const ownerEmail=`owner-${randomUUID()}@twillby.test.invalid`;
 const temp=mkdtempSync(join(tmpdir(),'twillby-e2e-'));const key='test-only-provider-key-12345678901234567890';writeFileSync(join(temp,'key'),key,{mode:0o600});writeFileSync(join(temp,'rpc'),'test-rpc-token',{mode:0o600});let stored,paid=false,sends=0,rewardSends=0;
 const memberKey='02'+randomBytes(32).toString('hex'),rewardChannel='0x'+'89'.repeat(32),rewardOutpoint=rewardChannel+'00000000',rewardHash='0x'+randomBytes(32).toString('hex');
 const receiverRoutes=join(temp,'reward-receivers.json');
 writeFileSync(receiverRoutes,JSON.stringify([{destination:memberKey,genesis:pudge,currency:'Fibt',endpoint:fiberUrl+'/member',observerFile:join(temp,'rpc')}]),{mode:0o600});
 let proofInvoice;
 const rewardInvoice={currency:'Fibt',amount:'0x2faf080',signature:'simulated',data:{timestamp:'0x'+Date.now().toString(16),payment_hash:rewardHash,attrs:[{expiry_time:'0xe10'},{payee_public_key:memberKey}]}};
 const mock=createServer(async(req,res)=>{let body='';for await(const c of req)body+=c;const j=JSON.parse(body),p=j.params?.[0]||{};let result;
  if(j.method==='node_info')result={pubkey:req.url==='/member'?memberKey:treasuryKey,chain_hash:pudge};
  else if(j.method==='list_channels')result={channels:[{channel_id:channel,channel_outpoint:channelOutpoint,pubkey:providerKey,state:{state_name:'ChannelReady'},enabled:true,pending_tlcs:[],local_balance:'0x2540be400',remote_balance:'0x2540be400'},{channel_id:rewardChannel,channel_outpoint:rewardOutpoint,pubkey:providerKey,state:{state_name:'ChannelReady'},enabled:true,pending_tlcs:[],local_balance:'0x2540be400',remote_balance:'0x2540be400'}]};
  else if(j.method==='build_router')result={router_hops:p.hops_info?.[0]?.channel_outpoint===rewardOutpoint?[{amount_received:p.amount,target:providerKey,channel_outpoint:rewardOutpoint},{amount_received:p.amount,target:memberKey,channel_outpoint:'0x'+'90'.repeat(32)+'00000000'}]:[{amount_received:p.amount,target:providerKey,channel_outpoint:channelOutpoint}]};
  else if(j.method==='new_invoice'){paid=false;const hash='0x'+createHash('sha256').update(Buffer.from(p.payment_preimage.slice(2),'hex')).digest('hex');stored={invoice_address:'fake-invoice-'+hash,invoice:{currency:'Fibt',amount:p.amount,signature:'simulated',data:{timestamp:'0x'+Date.now().toString(16),payment_hash:hash,attrs:[{expiry_time:'0xe10'},{payee_public_key:providerKey}]}}};result=stored;}
  else if(j.method==='parse_invoice')result={invoice:p.invoice==='simulated-account-proof'?proofInvoice:p.invoice==='simulated-member-reward'?rewardInvoice:stored.invoice};
  else if(j.method==='send_payment_with_router'){if(p.invoice==='simulated-member-reward'){rewardSends++;result={payment_hash:rewardHash,status:'Success',fee:'0x0'};}else{sends++;paid=true;result={payment_hash:stored.invoice.data.payment_hash,status:'Success',fee:'0x2'};}}
  else if(j.method==='get_payment')result={payment_hash:p.payment_hash,status:p.payment_hash===rewardHash?(rewardSends?'Success':'Inflight'):(paid?'Success':'Inflight'),fee:p.payment_hash===rewardHash?'0x0':'0x2'};
  else if(j.method==='get_invoice')result=req.url==='/member'&&p.payment_hash===rewardHash
   ?{invoice:rewardInvoice,status:rewardSends?'Paid':'Open'}
   :{...stored,status:paid?'Paid':'Open'};
  res.setHeader('content-type','application/json');res.end(JSON.stringify({jsonrpc:'2.0',id:1,result}));});await new Promise(r=>mock.listen(18782,'127.0.0.1',r));
 const poolAuthority=new pg.Pool(),registryAuthority=await poolAuthority.connect(),physicalId=randomUUID();
 const identity={genesis:pudge,publicKey:treasuryKey,asset:'CKB'},localIdentity=await ledgerIdentity(poolAuthority);
 await registryAuthority.query('CREATE TEMP TABLE treasury_ledger_admissions(network_genesis text,node_public_key text,asset text,ledger_id uuid,database_fingerprint text,state text)');
 await registryAuthority.query("INSERT INTO treasury_ledger_admissions VALUES($1,$2,'CKB',$3,$4,'active')",[pudge,treasuryKey,localIdentity.ledgerId,localIdentity.databaseFingerprint]);
 await poolAuthority.query("INSERT INTO physical_treasury_accounts(id,network_genesis,node_public_key,asset,observed_available,observed_at,enabled) VALUES($1,$2,$3,'CKB',20000000000,now(),true)",[physicalId,pudge,treasuryKey]);
 const wasm=await biscuitRuntime(),keys=new wasm.KeyPair(0),secret=keys.getPrivateKey(),publicKey=keys.getPublicKey();
 for(const [role,code] of [['observer','read("node"); read("channels"); read("payments"); read("invoices");'],['payer','write("payments");']]){const builder=new wasm.BiscuitBuilder();builder.addCode(code);const token=builder.build(secret);try{writeFileSync(join(temp,role),token.toBase64(),{mode:0o600});}finally{token.free();}}
 const rpcFixture=fiberRpc(fiberUrl,'test-rpc-token'),held=async()=>String((await poolAuthority.query('SELECT COALESCE(SUM(p.reserved+p.task_reserved),0)::text AS total FROM programmes p JOIN treasury_accounts t ON t.id=p.treasury_id WHERE t.physical_account_id=$1',[physicalId])).rows[0].total);
 const authorityServer=treasuryGateway({ledger:poolAuthority,registry:registryAuthority,identity,physicalId,publicKey:publicKey.toString(),sponsored:new NativeFiberTreasury(rpcFixture,channel,providerKey,held,'Fibt'),reward:new NativeFiberRewardTreasury(rpcFixture,rewardChannel,providerKey,held,'Fibt'),observe:async()=>({availableShannons:'20000000000',observedAt:new Date().toISOString()})}).listen(18783,'127.0.0.1');
 secret.free();publicKey.free();keys.free();
 const env={...process.env,PROVIDER_NETWORK:'explicit-pudge-only',PROVIDER_PORT:'18781',PROVIDER_FIBER_RPC:fiberUrl,PROVIDER_API_KEY_FILE:join(temp,'key'),PROVIDER_FIBER_TOKEN_FILE:join(temp,'rpc'),PGDATABASE:process.env.PROVIDER_PGDATABASE};const provider=spawn(process.execPath,['build/provider.js'],{cwd:process.cwd(),env,stdio:'ignore'});
 const app=spawn(process.execPath,['build/server.js'],{cwd:process.cwd(),env:{...process.env,TWILLBY_TREASURY_GATEWAY_URL:'http://127.0.0.1:18783',TWILLBY_GATEWAY_OBSERVER_TOKEN_FILE:join(temp,'observer'),TWILLBY_GATEWAY_PAYER_TOKEN_FILE:join(temp,'payer'),PORT:'18780',TWILLBY_ORIGIN:appOrigin,BETTER_AUTH_URL:appOrigin,BETTER_AUTH_SECRET:randomBytes(32).toString('base64url'),TWILLBY_TEST_DISABLE_AUTH_RATE_LIMIT:'1',TWILLBY_ENABLE_TESTNET_PAYMENTS:'explicit-pudge-only',TWILLBY_FIBER_RPC:fiberUrl,TWILLBY_FIBER_TOKEN_FILE:join(temp,'rpc'),TWILLBY_TREASURY_CHANNEL:channel,TWILLBY_TREASURY_REF:'simulated-'+randomUUID(),TWILLBY_TREASURY_OWNER_EMAIL:ownerEmail,TWILLBY_PROVIDER_URL:providerUrl,TWILLBY_PROVIDER_KEY_FILE:join(temp,'key'),TWILLBY_PROVIDER_PUBKEY:providerKey,TWILLBY_MAX_FEE_SHANNONS:'10',TWILLBY_ENABLE_MEMBER_REWARD_PAYOUTS:'explicit-testnet-only',TWILLBY_REWARD_RECEIVERS_FILE:receiverRoutes,TWILLBY_MEMBER_PAYOUT_CHANNEL:rewardChannel,TWILLBY_MEMBER_PAYOUT_PEER_KEY:providerKey,TWILLBY_EXTERNAL_MEMBER_OBSERVER_RPC:fiberUrl+'/member',TWILLBY_EXTERNAL_MEMBER_OBSERVER_TOKEN_FILE:join(temp,'rpc'),TWILLBY_PERSONAL_PROVIDER_URL:providerUrl,TWILLBY_PERSONAL_PROVIDER_PUBKEY:providerKey,TWILLBY_PERSONAL_PROVIDER_KEY_FILE:join(temp,'key')},stdio:['ignore','ignore','pipe']});let appErrors='';app.stderr.on('data',chunk=>{appErrors=(appErrors+chunk.toString()).slice(-6000);});
 async function call(path,{method='GET',body,cookie}={}){const r=await fetch(appOrigin+'/api'+path,{method,headers:{...(method==='POST'?{'content-type':'application/json',origin:appOrigin}:{}),...(cookie?{cookie}:{})},body:method==='POST'?JSON.stringify(body||{}):undefined});const text=await r.text();let data;try{data=JSON.parse(text)}catch{throw Error(`Invalid response ${r.status}`)}const cookies=r.headers.getSetCookie?.()||[r.headers.get('set-cookie')||''];return {status:r.status,data,cookie:cookies.map(x=>x.split(';')[0]).filter(Boolean).join('; ')};}
 try{let started=false;for(let i=0;i<80;i++){try{await fetch(appOrigin+'/api/me');started=true;break}catch{if(app.exitCode!==null)break;await new Promise(r=>setTimeout(r,50));}}assert.equal(started,true,`simulated application failed to start (exit ${app.exitCode})`);
  const id=randomUUID(),owner=await call('/auth/sign-up/email',{method:'POST',body:{name:'Organizer',email:ownerEmail,password:'test-password-123'}});assert.equal(owner.status,200,JSON.stringify(owner.data));const oc=owner.cookie;
  const c=await call('/communities',{method:'POST',cookie:oc,body:{name:'Simulated builders'}});const p=await call(`/communities/${c.data.id}/programmes`,{method:'POST',cookie:oc,body:{name:'Simulated learning',allocation:'200000000',custody:'Test operator'}});assert.equal(p.status,201);await poolAuthority.query('UPDATE treasury_accounts SET physical_account_id=$2 WHERE id=(SELECT treasury_id FROM programmes WHERE id=$1)',[p.data.id,physicalId]);await call(`/programmes/${p.data.id}/publish`,{method:'POST',cookie:oc});const inv=await call(`/programmes/${p.data.id}/invitations`,{method:'POST',cookie:oc});
  const m=await call('/auth/sign-up/email',{method:'POST',body:{name:'Member',email:`e2em-${id}@test.invalid`,password:'test-password-123'}});assert.equal(m.status,200);await call(`/invitations/${inv.data.token}/join`,{method:'POST',cookie:m.cookie});const outsiderCommunity=await call('/communities',{method:'POST',cookie:m.cookie,body:{name:'Outsider'}});const outsiderProgramme=await call(`/communities/${outsiderCommunity.data.id}/programmes`,{method:'POST',cookie:m.cookie,body:{name:'Unfunded',allocation:'100000000',custody:'Outsider'}});assert.equal(outsiderProgramme.status,201);assert.equal((await call(`/payment-readiness?programmeId=${outsiderProgramme.data.id}`,{cookie:m.cookie})).data.ready,false);
  const s=await call(`/programmes/${p.data.id}/services`,{method:'POST',cookie:oc,body:{provider:'Local reference',name:'Debugging guide',description:'Practical guide',endpoint:providerUrl,destination:providerKey,price:'100000000'}});const pass=await call(`/programmes/${p.data.id}/passes`,{method:'POST',cookie:oc,body:{memberId:m.data.user.id,offeringId:s.data.id,limit:'100000000',expiresAt:new Date(Date.now()+86400000).toISOString()}});assert.equal(pass.status,201);
  const task=await call('/programmes/'+p.data.id+'/tasks',{method:'POST',cookie:oc,body:{title:'Write a useful guide',description:'Create a practical resource with tested examples.',rewardEach:'50000000',maxAwards:1}});assert.equal(task.status,201,JSON.stringify(task.data));
  const taskPublished=await call('/tasks/'+task.data.id+'/publish',{method:'POST',cookie:oc});assert.equal(taskPublished.status,200,JSON.stringify(taskPublished.data));assert.equal(taskPublished.data.state,'published');
  const unfundedTask=await call('/programmes/'+p.data.id+'/tasks',{method:'POST',cookie:oc,body:{title:'Over budget',description:'This task should remain an unfunded draft.',rewardEach:'150000001',maxAwards:1}});assert.equal(unfundedTask.status,201);
  const overBudget=await call('/tasks/'+unfundedTask.data.id+'/publish',{method:'POST',cookie:oc});assert.equal(overBudget.status,409);
  const contribution=await call('/tasks/'+task.data.id+'/submissions',{method:'POST',cookie:m.cookie,body:{idempotencyKey:randomUUID(),contribution:'A practical guide with concrete tested examples for new learners.'}});assert.equal(contribution.status,201,JSON.stringify({response:contribution.data,serverErrors:appErrors}));
  const approved=await call('/task-submissions/'+contribution.data.id+'/review',{method:'POST',cookie:oc,body:{decision:'approve'}});assert.equal(approved.data.state,'approved');assert.equal(approved.data.reward.state,'approved_unpaid');
  const taskClosed=await call('/tasks/'+task.data.id+'/close',{method:'POST',cookie:oc});assert.equal(taskClosed.data.reservedForUnpaidRewards,'50000000');assert.equal(taskClosed.data.releasedShannons,'0');
  const memberRewards=await call('/member/rewards',{cookie:m.cookie});assert.equal(memberRewards.data[0].state,'approved_unpaid');assert.equal(memberRewards.data[0].amount_shannons,'50000000');
  const request={passId:pass.data.id,offeringId:s.data.id,idempotencyKey:randomUUID(),confirm:true};let order;for(let i=0;i<80;i++){order=await call('/orders',{method:'POST',cookie:m.cookie,body:request});if(order.status!==503||order.data.error!=='Payment reconciliation is unavailable')break;await new Promise(r=>setTimeout(r,100));}assert.equal(order.status,202,JSON.stringify(order.data));const oid=order.data.id;assert.equal(sends,1);const retried=await call('/orders',{method:'POST',cookie:m.cookie,body:request});assert.equal(retried.status,202);assert.equal(retried.data.id,oid);assert.equal(sends,1);
  let recon=await call(`/orders/${oid}/reconcile`,{method:'POST',cookie:m.cookie});assert.equal(recon.data.state,'delivered');const item=await call(`/orders/${oid}`,{cookie:m.cookie});assert.equal(JSON.parse(item.data.provider_reference).title,'The debugging field guide');
  order=await call('/orders',{method:'POST',cookie:m.cookie,body:request});assert.equal(order.status,200);assert.equal(order.data.id,oid);assert.equal(order.data.state,'delivered');assert.equal(sends,1);const programmes=await call(`/communities/${c.data.id}/programmes`,{cookie:oc});assert.equal(programmes.data[0].reserved,'0');assert.equal(programmes.data[0].task_reserved,'50000000');assert.equal(programmes.data[0].spent,'100000002');
  // Explicit mock account fixture: this exercises payout HTTP authorization only,
  // and is never evidence of cryptographic ownership or live receiving readiness.
  const pool=new pg.Pool();
  try{
   const rewardId=memberRewards.data[0].id;
   const challenge=await call('/member/account/challenges',{method:'POST',cookie:m.cookie,body:{publicKey:memberKey}});
   assert.equal(challenge.status,201,JSON.stringify(challenge.data));
   proofInvoice={...rewardInvoice,amount:'0x1',data:{timestamp:'0x'+Date.now().toString(16),payment_hash:'0x'+randomBytes(32).toString('hex'),attrs:[{expiry_time:'0x258'},{payee_public_key:memberKey},{description:challenge.data.description}]}};
   const proof={challengeId:challenge.data.id,invoice:'simulated-account-proof'};
   assert.equal((await call('/member/account/connect',{method:'POST',cookie:oc,body:proof})).status,400);
   proofInvoice.data.attrs[2].description='wrong challenge';
   assert.equal((await call('/member/account/connect',{method:'POST',cookie:m.cookie,body:proof})).status,400);
   proofInvoice.data.attrs[2].description=challenge.data.description;
   const connected=await call('/member/account/connect',{method:'POST',cookie:m.cookie,body:proof});
   assert.equal(connected.status,201,JSON.stringify(connected.data));assert.equal(connected.data.receivingReady,false);
   assert.equal((await call('/member/account/connect',{method:'POST',cookie:m.cookie,body:proof})).status,400);
   const accountId=connected.data.id;
   // Receiving readiness is deliberately a simulated fixture, never inferred from control proof.
   const readiness=await call('/member/account/refresh',{method:'POST',cookie:m.cookie});assert.equal(readiness.status,200,JSON.stringify(readiness.data));assert.equal(readiness.data.state,'ready');
   await pool.query('UPDATE member_rewards SET member_account_id=$1 WHERE id=$2',[accountId,rewardId]);
   const payoutBody={idempotencyKey:randomUUID(),invoice:'simulated-member-reward'};
   assert.equal((await call(`/member/rewards/${rewardId}/payout`,{method:'POST',body:payoutBody})).status,401);
   assert.equal((await call(`/member/rewards/${rewardId}/payout`,{method:'POST',cookie:oc,body:payoutBody})).status,400);
   const payout=await call(`/member/rewards/${rewardId}/payout`,{method:'POST',cookie:m.cookie,body:payoutBody});
   assert.equal(payout.status,202,JSON.stringify(payout.data));assert.equal(rewardSends,1);
   assert.equal((await call(`/member/rewards/${rewardId}/payout`,{method:'POST',cookie:oc,body:payoutBody})).status,400);
   const replay=await call(`/member/rewards/${rewardId}/payout`,{method:'POST',cookie:m.cookie,body:payoutBody});
   assert.equal(replay.data.attemptId,payout.data.attemptId);assert.equal(rewardSends,1);
   const foreign=await call(`/member/reward-payouts/${payout.data.attemptId}/reconcile`,{method:'POST',cookie:oc});
   assert.ok([400,404].includes(foreign.status),JSON.stringify(foreign));
   assert.equal((await call(`/member/reward-payouts/${payout.data.attemptId}/reconcile`,{method:'POST',cookie:m.cookie})).data.state,'settled');
   assert.equal((await call('/member/rewards',{cookie:m.cookie})).data[0].state,'paid');
   const final=(await call(`/communities/${c.data.id}/programmes`,{cookie:oc})).data[0];
   assert.equal(final.spent,'150000002');assert.equal(final.reserved,'0');assert.equal(final.task_reserved,'0');
   assert.equal(rewardSends,1);
   const personalBody={offeringId:s.data.id,idempotencyKey:randomUUID()};
   assert.equal((await call('/member/purchases',{method:'POST',cookie:oc,body:personalBody})).status,400);
   const personal=await call('/member/purchases',{method:'POST',cookie:m.cookie,body:personalBody});assert.equal(personal.status,201,JSON.stringify(personal.data));
   assert.equal((await call('/member/purchases',{method:'POST',cookie:m.cookie,body:personalBody})).data.id,personal.data.id);
   assert.equal(sends,1,'creating a personal purchase never dispatches from treasury');
   assert.equal((await call('/member/purchases/'+personal.data.id+'/reconcile',{method:'POST',cookie:oc})).status,400);
   assert.equal((await call('/member/purchases/'+personal.data.id+'/reconcile',{method:'POST',cookie:m.cookie})).data.state,'pending');
   paid=true; // External wallet receipt simulation; no Twillby send operation.
   const ownDelivery=await call('/member/purchases/'+personal.data.id+'/reconcile',{method:'POST',cookie:m.cookie});
   assert.equal(ownDelivery.data.state,'delivered',JSON.stringify(ownDelivery.data));
   assert.equal(ownDelivery.data.delivery.title,'The debugging field guide');
   assert.equal((await call(`/communities/${c.data.id}/programmes`,{cookie:oc})).data[0].spent,'150000002','personal purchases do not debit community treasury');
   assert.equal(sends,1);
  }finally{await pool.end();}

 }finally{app.kill();provider.kill();mock.close();await new Promise(resolve=>authorityServer.close(resolve));registryAuthority.release();await poolAuthority.query('UPDATE physical_treasury_accounts SET enabled=false WHERE id=$1',[physicalId]);await poolAuthority.end();rmSync(temp,{recursive:true,force:true});}
});
