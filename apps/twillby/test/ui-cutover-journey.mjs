// Warehouse cutover journey against the isolated cutover stack (test/real-api-cutover.mjs + test/relay-cutover.mjs).
// CUTOVER_RUNTIME=<runtime.json> CODE=<qualification code> OUT=<dir> VN=d|m CASE=settle|cancel|fail node test/ui-cutover-journey.mjs
import {launch,signIn,runtime,R,APP,text} from './ui-cutover-lib.mjs';
const out=process.env.OUT,code=process.env.CODE,vn=process.env.VN??'d',mode=process.env.CASE??'settle';
const {b,mk}=await launch(vn);const rt=runtime();
let f=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)f++;};
const customer=await mk();
const shot=async(p,n)=>{await p.waitForTimeout(800);await p.screenshot({path:`${out}/${mode}-${n}-${vn}.png`,fullPage:true});};
const fence='`'.repeat(3);
const patch=JSON.stringify({inventoryKey:['shop','warehouse','sku'],receiptKey:['shop','warehouse','id'],eventTypes:['inventory.snapshot'],revision:'increasing'},null,2);
const wrong=patch.replace('"increasing"','"arrival"');
const owner=await mk();await signIn(owner,rt.sponsorEmail,rt.password);
const waitText=async(p,re,label,ms=40000)=>{try{await p.getByText(re).first().waitFor({timeout:ms});ok(true,label);}catch{ok(false,label);}};
// customer: Relay incident, failing replay, then ask for help (the replay becomes the expert's context)
await customer.goto(R+'/');await customer.locator('details.pass summary').click();await customer.locator('#code').fill(code);
await customer.getByRole('button',{name:'Use invitation'}).click();await customer.waitForURL(/\/repair/);await shot(customer,'1-relay-incident');
await customer.getByRole('button',{name:'Replay and verify'}).click();await customer.waitForLoadState('networkidle');await shot(customer,'2-relay-replay-fails');
ok(/Fail/.test(await text(customer)),'initial configuration fails replay checks');
await customer.getByRole('button',{name:'Open sponsored expert help in Twillby'}).click();await customer.waitForURL(u=>u.href.startsWith(APP));await customer.getByText('Request').first().waitFor();await shot(customer,'3-twillby-offer');
const seen=await text(customer);ok(/Inventory sync broke after the warehouse cutover/.test(seen),'request screen shows the problem title');ok(/Fail: /.test(seen)&&/inventoryKey/.test(seen),'request screen shows the replay failures and configuration');
await customer.getByRole('button',{name:'Request'}).click();await customer.getByLabel(/Paste the/).waitFor();
await customer.getByLabel(/Paste the/).fill('Current consumer configuration:\n{"inventoryKey":["sku"],"receiptKey":["id"],"eventTypes":["inventory.snapshot","catalog.updated"],"revision":"arrival"}\nReplay: North 5, South missing, catalog update counted.');
await shot(customer,'4-twillby-request');
await customer.getByRole('button',{name:'Send to the expert'}).click();await customer.getByText(/The expert is working on it/).waitFor();await shot(customer,'5-twillby-waiting');
// expert
const expert=await mk();await signIn(expert,rt.providerEmail,rt.password);await expert.goto(APP+'/app/provider');
await expert.getByText('Open and deliver').first().waitFor();await shot(expert,'6-expert-desk');
const desk=await text(expert);ok(vn==='m'||/Inventory sync broke/.test(desk)&&/Fail: /.test(desk),'expert desk (desktop list) shows the customer problem and replay failures');
await expert.getByText('Open and deliver').first().click();await expert.getByLabel('Main findings').waitFor();await shot(expert,'7-expert-case');
const caseText=await text(expert);ok(/What the customer sent/.test(caseText)&&/arrival/.test(caseText),'expert case shows the customer material');
await expert.getByLabel('Main findings').fill('Three faults. Stock and receipts were keyed by SKU and ID alone, so North and South collided. The catalog update was counted as inventory. Revision 4 arrived after 5 and rolled North back.');
await expert.getByLabel('What works well').fill('The trace is complete and the retry is easy to reproduce.');
await expert.getByLabel(/The fix to apply/).fill('Key stock by shop, warehouse and SKU, receipts by shop, warehouse and delivery ID, apply inventory snapshots only and order by revision. Apply this configuration, then replay:\n\n'+fence+'json\n'+patch+'\n'+fence);
const notes=expert.getByLabel('Supporting explanation');for(let i=0;i<await notes.count();i++)await notes.nth(i).fill('Addressed in the configuration patch.');
const met=expert.getByLabel('Requirement addressed');for(let i=0;i<await met.count();i++)await met.nth(i).check();
// the form must refuse an unticked terms box
await expert.getByRole('button',{name:'Publish delivery'}).click();await expert.waitForTimeout(600);
ok(await expert.getByLabel('Main findings').isVisible(),'delivery form does not submit without accepting the terms');
await expert.getByLabel(/I accept/).check();await shot(expert,'8-expert-delivery-form');
await expert.getByRole('button',{name:'Publish delivery'}).click();await expert.getByText(/Delivered|waiting for|verif/i).first().waitFor();await shot(expert,'9-expert-delivered');
// customer sees the delivery WITHOUT reloading
await waitText(customer,/The review is ready|Your review/,'customer sees delivery without reload');await shot(customer,'10-customer-delivery');
const delivered=await text(customer);ok(/inventoryKey/.test(delivered),'delivered review contains the configuration');
if(mode==='cancel'){
 await customer.getByRole('button',{name:'Cancel the review'}).click();
 const confirm=customer.getByRole('button',{name:/Cancel (the )?review|Yes|Confirm/});if(await confirm.count()>1)await confirm.last().click();
 await waitText(customer,/Cancelled|released|Nothing was paid/,'cancellation shown without reload',60000);await shot(customer,'11-customer-cancelled');
 console.log('customer cancelled:',(await text(customer)).slice(0,600));
}else{
 const code2=await customer.locator('pre').first().innerText().catch(()=>patch);
 await customer.goto(R+'/repair');await customer.locator('#config').fill(mode==='fail'?wrong:code2);
 await customer.getByRole('button',{name:'Replay and verify'}).click();await customer.waitForLoadState('networkidle');await shot(customer,'11-relay-replay');
 if(mode==='settle'){await waitText(customer,/Twillby reports a settled payment/,'Relay status turns settled without refresh',60000);}
 else{await customer.waitForTimeout(8000);ok(!/Twillby reports a settled payment/.test(await text(customer)),'failed repair is not reported as paid');}
 await shot(customer,'12-relay-status');
 console.log('relay status:',((await text(customer)).match(/Sponsored review status.*?Back/)||[''])[0]);
}
await customer.goto(APP+'/app/sponsored');await customer.waitForTimeout(3500);await shot(customer,'13-customer-after');
console.log('customer after:',(await text(customer)).slice(0,900));
await owner.goto(APP+'/app/organizer?tab=outcomes');await owner.waitForTimeout(3500);await shot(owner,'14-business-outcomes');
console.log('business:',(await text(owner)).slice(0,1000));
await expert.goto(APP+'/app/provider');await expert.waitForTimeout(3000);await shot(expert,'15-expert-after');
console.log('expert after:',(await text(expert)).slice(0,500));
console.log(f?'FAILURES '+f:'ALL PASS');await b.close();process.exit(f?1:0);
