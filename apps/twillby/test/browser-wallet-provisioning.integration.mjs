// Disposable PostgreSQL; native opening/funding is explicitly simulated.
import {test} from 'node:test';import assert from 'node:assert/strict';import pg from 'pg';import {randomBytes,randomUUID,createECDH,generateKeyPairSync,sign} from 'node:crypto';
import {WalletAdmissionIssuer} from '../build/hosted-wallet-admission.js';import {HostedWalletEnrollment,WalletEnrollmentSigner} from '../build/hosted-wallet-enrollment.js';import {BrowserWalletProvisioning} from '../build/browser-wallet-provisioning.js';import {testNetwork} from '../build/test-network.js';
const eligible=process.env.TWILLBY_TEST_DATABASE==='1'&&process.env.PGDATABASE==='twillby_integration_test',key=()=>{const x=createECDH('secp256k1');x.generateKeys();return x.getPublicKey('hex','compressed');},hash=()=>'0x'+randomBytes(32).toString('hex');
test('bounded member opening, signed exit readiness and exact funding claim are durable and exclusive',{skip:!eligible},async()=>{
 const pool=new pg.Pool(),issuer=new WalletAdmissionIssuer(randomBytes(32),'https://product.example','https://wallet.example','isolated-devnet'),lsp=key(),script={code_hash:'0x9bd7e06f3ecf4be0f2fcd2188b23f1b9fcc88e5d4b65a8637b17723bbda3cce8',hash_type:'type',args:'0x'+randomBytes(20).toString('hex')},channelId=hash(),fundingHash=hash();let nativeCalls=0;
 const enroll=async(member,exitScript=script)=>{const root=key(),tenant=randomBytes(32).toString('hex'),receiptKey=generateKeyPairSync('ed25519'),proposal={rootPublicKey:root,requestId:hash(),receiptKey:receiptKey.publicKey.export({type:'spki',format:'der'}).toString('base64url'),exitScript},issued=issuer.issue(member,proposal),proof={root_signer_pubkey:root,request_id:proposal.requestId,signed_at:Date.now(),signature:'1'.repeat(128)},broker=new HostedWalletEnrollment(pool,issuer,new WalletEnrollmentSigner(randomBytes(32)),randomBytes(32),lsp,testNetwork('explicit-devnet-only').genesis,async()=>({tenant:{tenant_id:tenant,root_signer_pubkey:root,invoice_pubkey:key()},access_token:'explicit-simulated-tenant-capability'}));await broker.enroll(issued.ticket,proof);return {tenant,id:issued.admission.id,receiptKey};};
 try{const account=await enroll(randomUUID()),request={pubkey:lsp,public:false,funding_amount:'0x2540be400',funding_udt_type_script:null,shutdown_script:script,funding_lock_script:script,funding_lock_script_cell_deps:null,commitment_delay_epoch:'0x10000000001',commitment_fee_rate:'0x3e8',funding_fee_rate:null,tlc_expiry_delta:null,tlc_min_value:null,tlc_fee_proportional_millionths:null,max_tlc_value_in_flight:null,max_tlc_number_in_flight:null,external_channel_signer:{public_fixture:true}};
 const another=await enroll(randomUUID()),unapproved=await enroll(randomUUID());
 const admission={lifetimeBudgetShannons:'10001000000',approvedEnrollments:[account.id,another.id]};
 const service=new BrowserWalletProvisioning(pool,lsp,script,3,async(method)=>{nativeCalls++;await new Promise(r=>setTimeout(r,30));return method==='open_channel_with_external_funding'?{channel_id:channelId,unsigned_funding_tx:{fixture:'not-a-real-transaction'}}:{funding_tx_hash:fundingHash};},admission);
 for(const changed of [{...request,public:true},{...request,pubkey:key()},{...request,funding_amount:'0x4a817c800'},{...request,shutdown_script:{...script,args:'0x'+'0'.repeat(40)}},{...request,endpoint:'http://169.254.169.254'}])await assert.rejects(service.open(account.tenant,changed,'fixture'));
 assert.equal(nativeCalls,0);const opened=await Promise.allSettled([service.open(account.tenant,request,'fixture'),service.open(account.tenant,request,'fixture')]);assert.ok(opened.some(r=>r.status==='fulfilled'));assert.equal(nativeCalls,1);assert.equal((await service.open(account.tenant,request,'fixture')).channel_id,channelId);assert.equal(nativeCalls,1);
 await assert.rejects(service.open(unapproved.tenant,request,'fixture'),/subsidy approval/);
 await assert.rejects(service.open(another.tenant,request,'fixture'),/budget/);assert.equal(nativeCalls,1);
 const payload=Buffer.from(JSON.stringify({domain:'twillby-member-opening-exit-v1',tenantId:account.tenant,channelId,fundingTxHash:fundingHash,localExitVerified:true,localVersion:1})).toString('base64url'),message={payload,signature:sign(null,Buffer.from(payload),account.receiptKey.privateKey).toString('base64url')};
 await assert.rejects(service.ready(account.tenant,{...message,signature:'1'.repeat(86)}));await service.ready(account.tenant,message);await service.ready(account.tenant,message);
 await assert.rejects(pool.query("UPDATE browser_wallet_provisionings SET state='funding_approved' WHERE enrollment_id=$1",[account.id]));
 const signed={fixture:'explicit-simulated-public-transaction'};await pool.query("UPDATE browser_wallet_provisionings SET state='funding_approved',signed_funding_tx=$2,funding_tx_hash=$3 WHERE enrollment_id=$1",[account.id,JSON.stringify(signed),fundingHash]);
 await assert.rejects(service.submit(account.tenant,{channel_id:channelId,signed_funding_tx:{fixture:'substituted'}},'fixture'));
 const submitted=await Promise.allSettled([service.submit(account.tenant,{channel_id:channelId,signed_funding_tx:signed},'fixture'),service.submit(account.tenant,{channel_id:channelId,signed_funding_tx:signed},'fixture')]);assert.equal(submitted.filter(r=>r.status==='fulfilled').length,1);assert.equal(nativeCalls,2);
 assert.equal((await service.ready(account.tenant,message)).recorded,true);assert.equal(nativeCalls,2);
 await assert.rejects(pool.query("UPDATE browser_wallet_provisionings SET state='funding_approved',funding_claimed_at=NULL WHERE enrollment_id=$1",[account.id]),/regress|immutable/);
 let recoveries=0;const recoveredId=hash(),recovery=new BrowserWalletProvisioning(pool,lsp,script,3,async(method,params)=>{assert.equal(method,'open_channel_with_external_funding');assert.deepEqual(params,[request]);recoveries++;if(recoveries===1)throw Error('Simulated lost opening response');return {channel_id:recoveredId,unsigned_funding_tx:{fixture:'original cached opening'}};},{...admission,lifetimeBudgetShannons:'20002000000'});
 assert.equal((await recovery.open(another.tenant,request,'fixture')).channel_id,recoveredId);assert.equal(recoveries,2);
 assert.equal((await recovery.open(another.tenant,request,'fixture')).channel_id,recoveredId);assert.equal(recoveries,2);
 await assert.rejects(pool.query('UPDATE browser_wallet_provisionings SET response_recovery_claimed_at=NULL WHERE enrollment_id=$1',[another.id]),/immutable/);
 for(const participantCount of [20,50]){
  const accounts=await Promise.all(Array.from({length:participantCount},()=>enroll(randomUUID())));
  const attempts=[another,...accounts];
  const approved=attempts.slice(0,6);
  let dispatches=0;
  const trial=new BrowserWalletProvisioning(pool,lsp,script,100,async()=>{
   dispatches++;
   return {channel_id:hash(),unsigned_funding_tx:{fixture:'simulated workload'}};
  },{lifetimeBudgetShannons:'50005000000',approvedEnrollments:approved.map(x=>x.id)});
  const admitted=await Promise.allSettled(accounts.map(x=>trial.open(x.tenant,request,'fixture')));
  const expected=participantCount===20?3:0;
  assert.equal(admitted.filter(x=>x.status==='fulfilled').length,expected);
  assert.equal(dispatches,expected);
  assert.equal(admitted.filter(x=>x.status==='rejected'&&/budget/.test(x.reason.message)).length,5-expected);
  assert.equal(admitted.filter(x=>x.status==='rejected'&&/subsidy approval/.test(x.reason.message)).length,participantCount-5);
 }
 const fundingLock={...script,args:'0x'+randomBytes(20).toString('hex')};
 const fundedByMember=await enroll(randomUUID(),fundingLock);
 const memberChannel=hash(),memberFundingHash=hash(),unsigned={version:'0x0',witnesses:['0x'],inputs:[],outputs:[]};
 let memberDispatches=0;
 const replacement=hash(),close=hash();
 let cooperative=false,committed=false,ready=false,opens=0;
 const memberService=new BrowserWalletProvisioning(pool,lsp,script,100,async method=>{
  if(method==='open_channel_with_external_funding')return {channel_id:opens++?replacement:memberChannel,unsigned_funding_tx:unsigned};
  if(method==='list_channels')return {channels:[{channel_id:memberChannel,channel_outpoint:memberFundingHash+'00000000',pubkey:lsp,enabled:true,local_balance:'0x100',
   shutdown_transaction_hash:close,state:{state_name:ready?'ChannelReady':'Closed',state_flags:cooperative?'COOPERATIVE':'UNCOOPERATIVE'},pending_tlcs:[]}]};
  memberDispatches++;
  return {funding_tx_hash:memberFundingHash};
 },undefined,{},async()=>({
  tx_status:{status:committed?'committed':'pending'},
  transaction:{inputs:[{previous_output:{tx_hash:memberFundingHash,index:'0x0'}}],outputs:[{lock:fundingLock}]},
 }),2);
 assert.deepEqual((await memberService.status(fundedByMember.tenant)).memberFundingLock,fundingLock);
 await assert.rejects(memberService.open(fundedByMember.tenant,{...request,shutdown_script:fundingLock},'fixture'),/subsidy approval/);
 await memberService.open(fundedByMember.tenant,{...request,shutdown_script:fundingLock,funding_lock_script:fundingLock},'fixture');
 assert.equal((await memberService.status(fundedByMember.tenant)).funding_mode,'member');
 const submission={channel_id:memberChannel,signed_funding_tx:{...unsigned,witnesses:['0xab']}};
 await assert.rejects(memberService.submit(fundedByMember.tenant,submission,'fixture'));
 const exitPayload=Buffer.from(JSON.stringify({domain:'twillby-member-opening-exit-v1',tenantId:fundedByMember.tenant,channelId:memberChannel,fundingTxHash:memberFundingHash,localExitVerified:true,localVersion:1})).toString('base64url');
 await memberService.ready(fundedByMember.tenant,{payload:exitPayload,signature:sign(null,Buffer.from(exitPayload),fundedByMember.receiptKey.privateKey).toString('base64url')});
 await assert.rejects(memberService.submit(fundedByMember.tenant,{...submission,signed_funding_tx:unsigned},'fixture'));
 await assert.rejects(memberService.submit(fundedByMember.tenant,{...submission,signed_funding_tx:{...submission.signed_funding_tx,version:'0x1'}},'fixture'));
 const results=await Promise.allSettled([1,2].map(()=>memberService.submit(fundedByMember.tenant,submission,'fixture')));
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(memberDispatches,1);
 assert.equal((await memberService.status(fundedByMember.tenant,'fixture')).fundingPhase,'observing');
 committed=true;
 assert.equal((await memberService.status(fundedByMember.tenant,'fixture')).fundingPhase,'committed');
 ready=true;
 const observed=await memberService.status(fundedByMember.tenant,'fixture');
 assert.equal(observed.fundingPhase,'ready');
 assert.equal(observed.availableUnits,'256');
 committed=false;ready=false;
 const retirement={channelId:memberChannel,closingHash:close};
 await assert.rejects(memberService.retire(fundedByMember.tenant,retirement,'fixture'),/cooperative/);
 cooperative=true;
 await assert.rejects(memberService.retire(fundedByMember.tenant,retirement,'fixture'),/committed/);
 committed=true;
 await memberService.retire(fundedByMember.tenant,retirement,'fixture');
 await memberService.retire(fundedByMember.tenant,retirement,'fixture');
 await assert.rejects(memberService.open(fundedByMember.tenant,{...request,shutdown_script:fundingLock},'fixture'),/member funding/);
 await assert.rejects(memberService.open(fundedByMember.tenant,{...request,shutdown_script:fundingLock,funding_lock_script:fundingLock},'fixture'),/fresh/);
 await assert.rejects(memberService.submit(fundedByMember.tenant,submission,'fixture'));
 const next={...request,shutdown_script:fundingLock,funding_lock_script:fundingLock,external_channel_signer:{next_generation:true}};
 assert.equal((await memberService.open(fundedByMember.tenant,next,'fixture')).channel_id,replacement);
 const rows=await pool.query('SELECT generation,state,verified_close_hash FROM browser_wallet_provisionings WHERE tenant_id=$1 ORDER BY generation',[fundedByMember.tenant]);
 assert.deepEqual(rows.rows,[{generation:1,state:'funding_claimed',verified_close_hash:close},{generation:2,state:'acknowledged',verified_close_hash:null}]);
 }finally{await pool.end();}
});
