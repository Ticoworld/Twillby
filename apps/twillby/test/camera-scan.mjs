// Camera verification: Chrome's fake camera plays a video of the customer's pass QR, and the merchant's Scan button must read it.
// Needs the fixture dev server (npm run dev with fixtures) on UI_ORIGIN.  node test/camera-scan.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import qrcode from 'qrcode-generator';
import {chromium} from 'playwright-core';
const origin=process.env.UI_ORIGIN??'http://127.0.0.1:5199';
const pass='11111111-2222-4333-8444-555555555555',cycle='00000000-0000-4000-8000-000000000900';
const text=`${origin}/app/organizer?tab=benefits&cycle=${cycle}&pass=${pass}`;
// A raw y4m clip: the QR code, large with a quiet zone, on a white frame.
const W=640,H=480,q=qrcode(0,'M');q.addData(text);q.make();const n=q.getModuleCount(),cell=Math.floor(400/(n+8)),off=[(W-cell*n)>>1,(H-cell*n)>>1];
const y=Buffer.alloc(W*H,235);for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(q.isDark(r,c))for(let dy=0;dy<cell;dy++)for(let dx=0;dx<cell;dx++)y[(off[1]+r*cell+dy)*W+off[0]+c*cell+dx]=16;
const chroma=Buffer.alloc(W*H/2,128),frame=Buffer.concat([Buffer.from('FRAME\n'),y,chroma]);
const file=path.join(os.tmpdir(),'twillby-pass-qr.y4m');
fs.writeFileSync(file,Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\n`),...Array(30).fill(frame)]));
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-video-capture='+file]});
const p=await (await b.newContext({viewport:{width:390,height:844},permissions:['camera']})).newPage();
await p.goto(origin+'/app/organizer?tab=benefits&fixture=organizer');
// a published merchant programme must exist for the confirm panel
await p.getByRole('button',{name:'Create the first benefit'}).click();
await p.getByRole('button',{name:'Come back and use the product'}).click();
await p.getByLabel('Most each customer can use (CKB)').fill('0.002');await p.getByLabel('Customers who can unlock').fill('5');
await p.getByRole('button',{name:'Publish benefit'}).click();await p.getByText('Your benefit is live.').waitFor();await p.getByRole('button',{name:'Done'}).click();
await p.getByRole('button',{name:'Confirm a visit'}).first().click();
await p.getByRole('button',{name:'Scan'}).click();
const field=p.getByLabel('Customer’s pass');
await p.waitForFunction(([sel,id])=>[...document.querySelectorAll('input')].some(i=>i.value===id),['',pass],{timeout:15000}).catch(()=>{});
const got=await field.inputValue();console.log('scanned value:',got);
console.log(got===pass?'PASS camera scan':'FAIL camera scan (BarcodeDetector present: '+await p.evaluate(()=>'BarcodeDetector' in window)+')');
await p.screenshot({path:'../../docs/evidence/screenshots/merchant-real/camera-scan.png'});
await b.close();process.exit(got===pass?0:1);
