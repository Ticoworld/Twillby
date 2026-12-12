// Warehouse cutover journey against the isolated cutover stack (test/real-api-cutover.mjs + test/relay-cutover.mjs).
// CUTOVER_RUNTIME=<runtime.json> CODE=<qualification code> OUT=<dir> VN=d|m CASE=settle|cancel|fail node test/ui-cutover-journey.mjs
import {launch,signIn,runtime,R,APP,text} from './ui-cutover-lib.mjs';
const out=process.env.OUT,code=process.env.CODE,vn=process.env.VN??'d',mode=process.env.CASE??'settle';
const {b,mk}=await launch(vn);const rt=runtime();
let f=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)f++;};
const customer=await mk();
const shot=async(p,n)=>{await p.waitForTimeout(800);await p.screenshot({path:`${out}/${mode}-${n}-${vn}.png`,fullPage:true});};
const patch=JSON.stringify({inventoryKey:['shop','warehouse','sku'],receiptKey:['shop','warehouse','id'],eventTypes:['inventory.snapshot'],revision:'increasing'},null,2);
// 1 business before
const owner=await mk();await signIn(owner,rt.sponsorEmail,rt.password);
// 2 customer enters Relay
await customer.goto(R+'/');await customer.locator('details.pass summary').click();await customer.locator('#code').fill(code);
await customer.getByRole('button',{name:'Use invitation'}).click();await customer.waitForURL(/\/repair/);await shot(customer,'1-relay-incident');
// replay the broken configuration first
await customer.getByRole('button',{name:'Replay and verify'}).click();await customer.waitForLoadState('networkidle');await shot(customer,'2-relay-replay-fails');
const failText=await text(customer);ok(/Fail/.test(failText),'initial configuration fails replay checks');
await customer.getByRole('button',{name:'Open sponsored expert help in Twillby'}).click();await customer.waitForURL(u=>u.href.startsWith(APP));await customer.waitForTimeout(2000);await shot(customer,'3-twillby-offer');
await customer.getByRole('button',{name:'Request'}).click();await customer.getByLabel(/Paste the code/).waitFor();
await customer.getByLabel(/Paste the code/).fill('Current consumer configuration:\n{"inventoryKey":["sku"],"receiptKey":["id"],"eventTypes":["inventory.snapshot","catalog.updated"],"revision":"arrival"}\n\nReplay result: North ends at 5? South missing, catalog update counted.');
await shot(customer,'4-twillby-request');
await customer.getByRole('button',{name:'Send to the expert'}).click();await customer.waitForTimeout(3000);await shot(customer,'5-twillby-waiting');
console.log('customer waiting:',(await text(customer)).slice(0,700));
// 3 expert
const expert=await mk();await signIn(expert,rt.providerEmail,rt.password);await expert.goto(APP+'/app/provider');await expert.waitForTimeout(2500);
await shot(expert,'6-expert-desk');
await expert.getByText('Open and deliver').first().click();await expert.waitForTimeout(2500);await shot(expert,'7-expert-case');
console.log('expert case:',(await text(expert)).slice(0,900));
const deliver=async()=>{
 await expert.getByLabel('Main findings').fill('Three separate faults. North and South share a SKU but are separate stock records. Delivery 105 is valid in both warehouses. Revision 4 arrived after 5, and the catalog update must not change stock.');
 await expert.getByLabel('What works well').fill('The trace is complete and the retry is easy to reproduce.');
 await expert.getByLabel('Next steps and verification').fill('Scope stock by shop, warehouse and SKU. Scope receipts by shop, warehouse and delivery ID. Keep inventory snapshots only and apply increasing revisions. Paste the configuration below into Relay and replay.');
 const notes=expert.getByLabel('Supporting explanation');for(let i=0;i<await notes.count();i++)await notes.nth(i).fill('Addressed in the configuration patch below.');
 const met=expert.getByLabel('Requirement addressed');for(let i=0;i<await met.count();i++)await met.nth(i).check();
 await expert.getByLabel(/I accept/).check();
 await shot(expert,'8-expert-delivery-form');
 await expert.getByRole('button',{name:'Publish delivery'}).click();await expert.waitForTimeout(2500);await shot(expert,'9-expert-delivered');
 console.log('expert after delivery:',(await text(expert)).slice(0,700));
};
await deliver();
await customer.reload();await customer.waitForTimeout(3000);await shot(customer,'10-customer-delivery');
console.log('customer after delivery:',(await text(customer)).slice(0,1100));
// customer applies the patch in Relay
await customer.goto(R+'/repair');
await customer.locator('#config').fill(patch);
if(mode==='fail')await customer.locator('#config').fill(patch.replace('"increasing"','"arrival"'));
if(mode==='cancel'){await customer.goto(customer.url());}
await customer.getByRole('button',{name:'Replay and verify'}).click();await customer.waitForLoadState('networkidle');await customer.waitForTimeout(3000);await shot(customer,'11-relay-replay');
console.log('relay after replay:',(await text(customer)).slice(0,900));
await customer.goto(R+'/repair');await customer.waitForTimeout(6000);await customer.reload();await shot(customer,'12-relay-status');
const relayStatus=(await text(customer)).match(/Sponsored review status.*?Back/)?.[0];console.log('relay status:',relayStatus);
await customer.goto(APP+'/app/sponsored');await customer.waitForTimeout(3500);await shot(customer,'13-customer-after');
console.log('customer after:',(await text(customer)).slice(0,1200));
await owner.goto(APP+'/app/organizer?tab=outcomes');await owner.waitForTimeout(3500);await shot(owner,'14-business-outcomes');
console.log('business:',(await text(owner)).slice(0,1800));
await expert.goto(APP+'/app/provider');await expert.waitForTimeout(3000);await shot(expert,'15-expert-after');
console.log('expert after:',(await text(expert)).slice(0,700));
if(mode==='settle'){ok(/settled payment/.test(relayStatus??''),'Relay reports a settled payment');}
if(mode==='fail'){ok(!/settled payment for this case\./.test(relayStatus??'')||/has not reported/.test(relayStatus??''),'failed repair is not reported as paid');}
await b.close();process.exit(f?1:0);
