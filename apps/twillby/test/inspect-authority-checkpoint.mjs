// Post-cutover read/deny inspection. Every attempted SQL write rolls back.
import pg from 'pg';
import {chromium} from 'playwright-core';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {RemoteTreasury} from '../build/remote-treasury.js';
if(!process.argv.includes('--inspect-authority-checkpoint')||process.env.PGDATABASE!=='twillby_economy_test'||process.env.TWILLBY_TEST_DATABASE!=='1')throw Error('Explicit isolated checkpoint inspection required');
const root='../../.runtime/local/twillby-test-20261206/',origin='http://127.0.0.1:18884';
const commerce=JSON.parse(readFileSync('../../docs/evidence/receipts/payout-safety-authority-commerce-devnet-r1.json','utf8'));assert.equal(commerce.stage,'completed-authority-commerce-checkpoint');
const prior=JSON.parse(readFileSync('../../docs/evidence/receipts/payout-safety-economy-devnet-r1.json','utf8'));
const physicalId=commerce.accounting.canonicalPhysicalId;
const scopeRoot='\\\\wsl.localhost\\Ubuntu\\home\\timot\\twillby-work\\tw-wo004-authority\\secrets\\';
const observer=readFileSync(scopeRoot+'gateway-observer.biscuit','utf8').trim(),payer=readFileSync(scopeRoot+'gateway-payer.biscuit','utf8').trim();
const record={network:'isolated-devnet',checkedAt:new Date().toISOString(),scope:'Read-only and transaction-rolled-back verification after gateway audience attenuation and restart; no new payments.',checks:[],screenshots:[]};
const pool=new pg.Pool(),legacy=new pg.Pool({database:'twillby_test'}),registry=new pg.Pool({database:'twillby_treasury_authority_test'});let browser;
async function rejectedWrite(db,sql,parameters,expectedCode){const client=await db.connect();let rejected=false;try{await client.query('BEGIN');try{await client.query(sql,parameters);}catch(error){assert.equal(error.code,expectedCode);rejected=true;}}finally{await client.query('ROLLBACK');client.release();}assert.equal(rejected,true);}
try{
 for(const [role,token,method,params] of [['gateway-observer',observer,'node_info',[]],['gateway-payer',payer,'send_payment_with_router',[{invoice:'invalid-denied-probe',router:[],keysend:false,dry_run:true}]]]){
  const response=await fetch('http://127.0.0.1:18314',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});const body=await response.json();assert.equal(body.error?.code,-32999);record.checks.push({check:'gateway-credential-rejected-by-native-rpc',role,method,rpcCode:body.error.code});
 }
 const gateway=new RemoteTreasury('http://127.0.0.1:18887',observer,payer,'sponsored_order');record.capacity=await gateway.capacity();assert.equal(record.capacity.available,commerce.after.capacity.available);
 record.checks.push({check:'audience-restricted-observer-accepted-by-gateway',result:'pass'});
 const claim=(await pool.query('SELECT * FROM treasury_dispatch_claims WHERE physical_account_id=$1 AND state=$2 ORDER BY created_at LIMIT 1',[physicalId,'settled'])).rows[0];assert.ok(claim);
 const duplicate=await gateway.payAuthorized({invoice:claim.invoice,paymentHash:claim.payment_hash,reference:claim.reference,destination:claim.destination,asset:'CKB',amount:claim.amount,maxFee:claim.max_fee,expiresAt:new Date(claim.authorization_expires_at).toISOString()});assert.equal(duplicate.state,'ambiguous');record.checks.push({check:'audience-restricted-payer-cannot-redispatch-settled-claim',result:'pass'});
 await rejectedWrite(legacy,"UPDATE programmes SET reserved=reserved WHERE treasury_id='a2eb2996-fbb8-4172-9a03-3ddfb8a63d26'",[], '23514');record.checks.push({check:'original-independent-database-writer-still-fenced',result:'pass'});
 await rejectedWrite(pool,'UPDATE physical_treasury_accounts SET enabled=false WHERE id=$1',[physicalId],'42501');
 await rejectedWrite(pool,'UPDATE treasury_dispatch_claims SET state=state WHERE physical_account_id=$1',[physicalId],'42501');record.checks.push({check:'product-role-cannot-change-physical-authority-or-claims',result:'pass'});
 await assert.rejects(registry.query('SELECT 1'),error=>error.code==='42501');record.checks.push({check:'product-role-cannot-connect-to-operator-registry',result:'pass'});
 record.accounting=(await pool.query('SELECT SUM(p.reserved)::text AS reserved,SUM(p.task_reserved)::text AS task_reserved,SUM(p.spent)::text AS spent FROM programmes p JOIN treasury_accounts t ON t.id=p.treasury_id WHERE t.physical_account_id=$1',[physicalId])).rows[0];assert.deepEqual(record.accounting,{reserved:'0',task_reserved:'0',spent:'500000000'});
 browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
 for(const [role,width,height] of [['member',360,800],['organizer',1440,1000]]){
  const context=await browser.newContext({storageState:root+'economy-r1-'+role+'-browser-state.json',viewport:{width,height}});
  const response=await context.request.get(origin+'/api/payment-readiness?programmeId='+prior.programmeId);const readiness=await response.json();assert.equal(readiness.ready,true);assert.equal(readiness.reconciliationReady,true);record.checks.push({check:'product-readiness-after-service-restart',role,result:'pass'});
  const page=await context.newPage();await page.goto(origin,{waitUntil:'networkidle'});await page.getByRole('button',{name:'Economy qualification guild',exact:false}).click();
  if(role==='organizer')assert.equal(await page.getByLabel('Allocation (CKB)',{exact:true}).getAttribute('inputmode'),'decimal');
  await page.getByRole('button',{name:'Community learning programme',exact:false}).click();
  await page.getByText('Programme allocation is fully committed',{exact:true}).waitFor();
  if(role==='member'){
   await page.getByRole('button',{name:'External account not ready',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'External account not ready',exact:true}).isDisabled(),true);
   assert.equal(await page.getByText('Pass fully used',{exact:true}).count(),0,'used passes are summarized rather than repeated dead actions');
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const screenshot='../../docs/evidence/screenshots/payout-safety-authority-'+role+'-final-live.png';await page.screenshot({path:screenshot,fullPage:true});record.screenshots.push(screenshot);
  if(role==='member'){
   await page.getByRole('button',{name:'Tasks & rewards',exact:true}).click();await page.getByRole('heading',{name:'Your account and rewards',exact:true}).waitFor();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   assert.equal(await page.locator('details.account-details[open]').count(),0);
   const accountScreenshot='../../docs/evidence/screenshots/payout-safety-authority-member-account-final-live.png';await page.screenshot({path:accountScreenshot,fullPage:true});record.screenshots.push(accountScreenshot);
  }
  await context.close();
 }
 record.result='completed-authority-checkpoint-final-inspection';record.finishedAt=new Date().toISOString();
 writeFileSync('../../docs/evidence/receipts/payout-safety-authority-final-inspection-r1.json',JSON.stringify(record,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(record));
}finally{await browser?.close();await pool.end();await legacy.end();await registry.end();}
