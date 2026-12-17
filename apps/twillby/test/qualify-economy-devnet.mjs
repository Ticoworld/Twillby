// Live, explicit isolated-devnet product qualification. Never runs in npm test.
import {chromium} from 'playwright-core';
import pg from 'pg';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,openSync,closeSync,fsyncSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import assert from 'node:assert/strict';
import {testDatabaseFingerprint} from '../build/test-database-guard.js';
const origin='http://127.0.0.1:18884';
if(!process.argv.includes('--execute-isolated-devnet-economy')||process.env.TWILLBY_TEST_DATABASE!=='1'||process.env.PGDATABASE!=='twillby_economy_test')throw Error('Explicit isolated economy qualification required');
const receiptPath=process.env.TWILLBY_ECONOMY_RECEIPT,credentialPath=process.env.TWILLBY_ECONOMY_CREDENTIALS,profile=process.env.TWILLBY_ECONOMY_BROWSER_PROFILE;
if(!receiptPath||!credentialPath||!profile||existsSync(receiptPath)||existsSync(credentialPath)||existsSync(profile))throw Error('Fresh exclusive qualification paths required; preserve earlier state');
mkdirSync(dirname(receiptPath),{recursive:true});mkdirSync(dirname(credentialPath),{recursive:true});
closeSync(openSync(receiptPath,'wx'));
const credentials={organizer:{email:process.env.TWILLBY_TREASURY_OWNER_EMAIL,password:randomBytes(32).toString('base64url')},member:{email:'economy-'+randomUUID()+'@test.invalid',password:randomBytes(32).toString('base64url')}};
writeFileSync(credentialPath,JSON.stringify(credentials),{flag:'wx',mode:0o600});
const record={network:'isolated-devnet',chainHash:'0x94ace61b1135ccfeafe58addfbf55b9135e661f79cc1c24fe897f76ad824ef19',accountArchitecture:'External native account with separate keys and constrained owner-operated connector; NOT built-in browser account qualification',stage:'preflight',startedAt:new Date().toISOString(),events:[],screenshots:[]};
function save(){writeFileSync(receiptPath,JSON.stringify(record,null,2)+'\n');const fd=openSync(receiptPath,'r+');fsyncSync(fd);closeSync(fd);}
function event(stage,details={}){record.stage=stage;record.events.push({stage,at:new Date().toISOString(),...details});save();console.log(JSON.stringify({stage}));}
const pool=new pg.Pool();let browser,memberContext,organizerContext;
const shotDir=resolve('../../docs/evidence/screenshots');mkdirSync(shotDir,{recursive:true});
async function screenshot(page,name){const path=resolve(shotDir,'payout-safety-'+name+'.png');await page.screenshot({path,fullPage:true});record.screenshots.push(path);save();}
async function rpc(port,method,params=[]){const response=await fetch('http://127.0.0.1:'+port,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(15000)});const body=await response.json();if(body.error)throw Error('Native RPC inspection rejected: '+method);return body.result;}
async function balances(){const result={};for(const [name,port] of [['treasury',18314],['providerA',18315],['member',18414],['providerB',18415]]){const info=await rpc(port,'node_info');assert.equal(info.chain_hash,record.chainHash);result[name]={publicKey:info.pubkey,channels:(await rpc(port,'list_channels',[{include_closed:true}])).channels.map(c=>({channelId:c.channel_id,peer:c.pubkey,state:c.state,localShannons:BigInt(c.local_balance).toString(),remoteShannons:BigInt(c.remote_balance).toString(),pendingCount:(c.pending_tlcs||[]).length,channelOutpoint:c.channel_outpoint,closeTransactionHash:c.shutdown_transaction_hash||null}))};}return result;}
async function call(context,path,body){const response=await context.request.fetch(origin+'/api'+path,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{origin,'content-type':'application/json'},...(body===undefined?{}:{data:body})});const result=await response.json();if(!response.ok())throw Error('Application request rejected '+path+' HTTP '+response.status()+': '+(result.error||result.message||''));return result;}
async function poll(fn,done,max=40){for(let n=0;n<max;n++){const result=await fn();if(done(result))return result;await new Promise(resolve=>setTimeout(resolve,500));}throw Error('Qualification status did not reach required terminal state');}
async function navigate(page,tab){await page.goto(origin,{waitUntil:'networkidle'});await page.getByRole('button',{name:'Economy qualification guild',exact:false}).click();await page.getByRole('button',{name:'Community learning programme',exact:false}).click();if(tab)await page.getByRole('button',{name:tab,exact:true}).click();}
try{
 const db=(await pool.query("SELECT current_database() AS name,inet_server_addr()::text AS address,inet_server_port() AS port")).rows[0];
 const guard=await (await fetch(origin+'/api/qualification/test-database')).json();assert.equal(guard.databaseFingerprint,testDatabaseFingerprint(db.name,db.address,db.port));
 assert.equal((await pool.query('SELECT count(*)::int AS count FROM users')).rows[0].count,0,'fresh economy fixture required');
 record.balancesBefore=await balances();save();
 browser=await chromium.launch({headless:true,executablePath:process.env.TWILLBY_CHROME||'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
 organizerContext=await browser.newContext({viewport:{width:1440,height:1000}});memberContext=await browser.newContext({viewport:{width:430,height:932}});
 // Persist disposable contexts on failure without exporting any signing material.
 for(const [role,context] of [['organizer',organizerContext],['member',memberContext]]){
  const result=await call(context,'/auth/sign-up/email',{name:role==='organizer'?'Community organizer':'Community contributor',...credentials[role]});credentials[role].id=result.user.id;
 }
 writeFileSync(credentialPath,JSON.stringify(credentials),{mode:0o600});
 const oc=organizerContext,mc=memberContext;
 const community=await call(oc,'/communities',{name:'Economy qualification guild'});record.communityId=community.id;
 const programme=await call(oc,'/communities/'+community.id+'/programmes',{name:'Community learning programme',allocation:'500000000',custody:'Organizer-operated isolated-devnet treasury. Member funds use a separate external native account.'});record.programmeId=programme.id;
 await call(oc,'/programmes/'+programme.id+'/publish',{});
 const invitation=await call(oc,'/programmes/'+programme.id+'/invitations',{});await call(mc,'/invitations/'+invitation.token+'/join',{});
 assert.equal((await call(mc,'/member/account')).accounts.length,0);event('member-joined-without-connected-account',{preprovisionedExternalAccount:true});
 const serviceA=await call(oc,'/programmes/'+programme.id+'/services',{provider:'Debugging reference provider',name:'The debugging field guide',description:'A practical debugging checklist for community contributors.',endpoint:'http://127.0.0.1:18886',destination:record.balancesBefore.providerA.publicKey,price:'100000000'});
 const serviceB=await call(oc,'/programmes/'+programme.id+'/services',{provider:'Community lab reference provider',name:'Community experiment planning kit',description:'A repeatable learning experiment and peer-review planning kit.',endpoint:'http://127.0.0.1:18885',destination:record.balancesBefore.providerB.publicKey,price:'100000000'});record.serviceA=serviceA.id;record.serviceB=serviceB.id;
 const pass=await call(oc,'/programmes/'+programme.id+'/passes',{memberId:credentials.member.id,offeringId:serviceA.id,limit:'100000000',expiresAt:new Date(Date.now()+86400000).toISOString()});record.passId=pass.id;
 const task=await call(oc,'/programmes/'+programme.id+'/tasks',{title:'Publish a reproducible community learning exercise',description:'Create a practical learning exercise with a concrete deliverable, verification conditions and a peer-review checklist.',rewardEach:'200000000',maxAwards:1});record.taskId=task.id;await call(oc,'/tasks/'+task.id+'/publish',{});save();
 const memberPage=await mc.newPage(),organizerPage=await oc.newPage();
 await navigate(memberPage,'Services');await memberPage.getByRole('button',{name:'Review sponsored access',exact:true}).click();event('sponsored-dispatch-about-to-be-authorized');await memberPage.getByRole('button',{name:'Confirm sponsored request',exact:true}).click();
 const order=await poll(()=>call(mc,'/activity'),rows=>rows.length>0);record.sponsoredOrderId=order[0].id;save();await poll(()=>call(mc,'/orders/'+record.sponsoredOrderId+'/reconcile',{}),r=>r.state==='delivered');
 record.sponsoredPayment=(await pool.query('SELECT pa.payment_hash,o.actual_fee::text AS fee_shannons FROM payment_attempts pa JOIN orders o ON o.id=pa.order_id WHERE pa.order_id=$1',[record.sponsoredOrderId])).rows[0];record.sponsoredSenderStatus=(await rpc(18314,'get_payment',[{payment_hash:record.sponsoredPayment.payment_hash}])).status;record.sponsoredReceiverStatus=(await rpc(18315,'get_invoice',[{payment_hash:record.sponsoredPayment.payment_hash}])).status;event('sponsored-service-delivered');await navigate(memberPage,'Overview');await memberPage.getByRole('button',{name:'Check request',exact:true}).click();await screenshot(memberPage,'sponsored-mobile-live');
 await navigate(memberPage,'Tasks & rewards');await memberPage.getByLabel('Your contribution').fill('A reproducible 30-minute community learning exercise: state one testable goal, produce a working example, record independent peer reproduction, and publish the result with limitations.');await memberPage.getByRole('button',{name:'Submit contribution',exact:true}).click();
 await navigate(organizerPage,'Tasks & rewards');await organizerPage.getByRole('button',{name:'Review submissions',exact:true}).click();await organizerPage.getByRole('button',{name:'Approve reward',exact:true}).click();
 const rewards=await poll(()=>call(mc,'/member/rewards'),rows=>rows.some(r=>r.state==='approved_unpaid'));record.rewardId=rewards[0].id;event('funded-contribution-approved');await screenshot(organizerPage,'organizer-approved-live');
 await navigate(memberPage,'Tasks & rewards');const walletToken=readFileSync(process.env.TWILLBY_ECONOMY_WALLET_TOKEN_FILE,'utf8').trim();await memberPage.getByLabel('External account session authorization').fill(walletToken);await memberPage.getByRole('button',{name:'Connect local external account',exact:true}).click();
 await poll(()=>call(mc,'/member/account'),r=>r.accounts.some(a=>a.state==='ready'));await memberPage.getByLabel('External account session authorization').fill('');
 record.controlProof=(await pool.query('SELECT network,fiber_public_key,account_kind,control_verified_at,verification_evidence FROM member_payment_accounts WHERE member_id=$1',[credentials.member.id])).rows[0];event('external-account-control-and-liquidity-verified');await screenshot(memberPage,'owned-account-before-reward-live');
 event('reward-dispatch-about-to-be-authorized');const rewardStarted=Date.now();await memberPage.getByRole('button',{name:'Receive reward in external account',exact:true}).click();
 const pending=await poll(()=>call(mc,'/member/rewards'),rows=>rows.some(r=>r.payout_attempt_id));record.rewardAttemptId=pending[0].payout_attempt_id;save();await poll(()=>call(mc,'/member/reward-payouts/'+record.rewardAttemptId+'/reconcile',{}),r=>r.state==='settled');
 record.rewardPayment=(await pool.query('SELECT payment_hash,amount_shannons::text,fee_shannons::text,state,evidence FROM reward_payout_attempts WHERE id=$1',[record.rewardAttemptId])).rows[0];record.rewardElapsedMs=Date.now()-rewardStarted;record.rewardReceiverStatus=(await rpc(18414,'get_invoice',[{payment_hash:record.rewardPayment.payment_hash}])).status;assert.equal(record.rewardReceiverStatus,'Paid');record.balancesAfterReward=await balances();event('real-member-reward-settled');
 await navigate(memberPage,'Tasks & rewards');await memberPage.getByRole('button',{name:'Check original payment',exact:true}).click();await screenshot(memberPage,'member-earned-live');
 await navigate(memberPage,'Services');await memberPage.getByRole('button',{name:'Review personal purchase',exact:true}).click();const personal=await poll(()=>call(mc,'/member/purchases'),rows=>rows.length>0);record.personalOrderId=personal[0].id;record.personalPaymentHash=personal[0].payment_hash;event('personal-purchase-invoice-bound');
 const purchaseStarted=Date.now();await memberPage.getByRole('button',{name:'Pay 1 CKB from external account',exact:true}).click();const purchased=await poll(()=>call(mc,'/member/purchases/'+record.personalOrderId+'/reconcile',{}),r=>r.state==='delivered');record.personalDelivery=purchased;record.purchaseElapsedMs=Date.now()-purchaseStarted;record.personalReceiverStatus=(await rpc(18415,'get_invoice',[{payment_hash:record.personalPaymentHash}])).status;assert.equal(record.personalReceiverStatus,'Paid');record.balancesAfterPurchase=await balances();event('earned-funds-purchase-delivered');
 await memberPage.getByRole('button',{name:'Check personal purchase',exact:true}).click();await screenshot(memberPage,'personal-provider-delivery-live');
 await memberPage.reload({waitUntil:'networkidle'});await navigate(memberPage,'Tasks & rewards');await memberPage.getByRole('button',{name:'Refresh receiving readiness',exact:true}).click();await screenshot(memberPage,'member-remaining-funds-live');
 const original=await call(mc,'/member/reward-payouts/'+record.rewardAttemptId+'/reconcile',{});assert.equal(original.state,'settled');assert.equal((await pool.query('SELECT count(*)::int AS count FROM reward_payout_attempts WHERE reward_id=$1',[record.rewardId])).rows[0].count,1);event('reload-and-idempotency-verified');
 await memberPage.getByRole('button',{name:'Review account closure',exact:true}).click();event('cooperative-withdrawal-about-to-be-authorized');
 const closeButtons=memberPage.getByRole('button',{name:'Confirm cooperative closure to my CKB key',exact:true});await closeButtons.nth(0).click();await memberPage.getByRole('button',{name:'Review account closure',exact:true}).click();await memberPage.getByRole('button',{name:'Confirm cooperative closure to my CKB key',exact:true}).last().click();
 for(let round=0;round<4;round++){
  await new Promise(resolve=>setTimeout(resolve,1500));
  const chain=await rpc(8114,'get_block_hash',['0x0']);assert.equal(chain,record.chainHash);
  for(let block=0;block<8;block++)await rpc(8114,'generate_block');
  const response=await mc.request.post(origin+'/api/member/account/confirm-closure',{headers:{origin},data:{}});
  if(response.ok()){record.exit=await response.json();break;}
 }
 assert.equal(record.exit?.state,'closed','independent closure verification required');event('withdrawal-confirmed-on-ckb');
 await memberPage.getByRole('button',{name:'Verify returned funds on CKB',exact:true}).click();await memberPage.getByText('Account closure and returned outputs independently verified on CKB.',{exact:false}).waitFor();await screenshot(memberPage,'member-closed-live');
 record.finalProgramme=(await call(oc,'/communities/'+community.id+'/programmes'))[0];assert.equal(record.finalProgramme.spent,'300000000');assert.equal(record.finalProgramme.reserved,'0');assert.equal(record.finalProgramme.task_reserved,'0');
 record.finalMemberSummary=await call(mc,'/member/account');assert.equal(record.finalMemberSummary.rewards.settled_lifetime_shannons,'200000000');record.balancesAfterClosure=await balances();
 await navigate(organizerPage,'Overview');await screenshot(organizerPage,'organizer-final-accounting-live');
 for(const [role,port,keyFile] of [['provider-a',18886,process.env.TWILLBY_ECONOMY_PROVIDER_A_KEY_FILE],['provider-b',18885,process.env.TWILLBY_ECONOMY_PROVIDER_B_KEY_FILE]]){
  const page=await oc.newPage();await page.goto('http://127.0.0.1:'+port,{waitUntil:'networkidle'});await page.getByLabel('Provider console authorization').fill(readFileSync(keyFile,'utf8').trim());await page.getByRole('button',{name:'Open provider workspace',exact:true}).click();await page.getByRole('button',{name:'Verify settlement and delivery',exact:true}).first().click();await page.getByText('Provider independently verified Fiber invoice Paid.',{exact:true}).waitFor();await screenshot(page,role+'-receipt-live');
 }
 record.finishedAt=new Date().toISOString();record.result='COMPLETE_EXTERNAL_ACCOUNT_JOURNEY_ON_ISOLATED_DEVNET';event('integrated-journey-complete');
}catch(error){record.failure={stage:record.stage,errorName:error?.name||'Error',message:String(error?.message||'').split('\n')[0].replace(/(?:0x)?[0-9a-f]{64,}/gi,'[hash]').slice(0,400)};record.result='PARTIAL';save();process.exitCode=1;console.error(JSON.stringify(record.failure));}
finally{if(memberContext)await memberContext.storageState({path:resolve(dirname(credentialPath),'economy-r1-member-browser-state.json')}).catch(()=>{});if(organizerContext)await organizerContext.storageState({path:resolve(dirname(credentialPath),'economy-r1-organizer-browser-state.json')}).catch(()=>{});await browser?.close();await pool.end();save();}
