import {launch,R,APP,text} from './ui-cutover-lib.mjs';
const {b,mk}=await launch('d');const p=await mk();
await p.goto(R+'/');await p.locator('details.pass summary').click();await p.locator('#code').fill(process.env.CODE);
await p.getByRole('button',{name:'Use invitation'}).click();await p.waitForURL(/\/repair/);
console.log('relay repair status text:',(await text(p)).match(/Sponsored review status.*?Back/)?.[0]);
await p.getByRole('button',{name:/sponsored expert help/}).click();await p.waitForURL(u=>u.href.startsWith(APP));await p.waitForTimeout(3000);
console.log((await text(p)).slice(0,1200));await p.screenshot({path:process.env.OUT+'/resume-d.png',fullPage:true});
await p.getByRole('button',{name:'Request'}).click().catch(e=>console.log('no Request button'));await p.waitForTimeout(2500);console.log('--- after click');console.log((await text(p)).slice(0,900));
await p.screenshot({path:process.env.OUT+'/resume-after-d.png',fullPage:true});await b.close();
