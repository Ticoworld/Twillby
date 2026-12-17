// Status-only visual follow-up to the retained live journey. No send/close RPC.
import {chromium} from 'playwright-core';
import {readFileSync,renameSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
const local=resolve('../../.runtime/local/twillby-test-20261206');
const browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'});
try{
 const context=await browser.newContext({storageState:resolve(local,'economy-r1-member-browser-state.json'),viewport:{width:430,height:932}});
 await context.addInitScript(value=>sessionStorage.setItem('twillby:external-wallet-session',value),readFileSync(resolve(local,'economyMemberWalletKey.txt'),'utf8').trim());
 const page=await context.newPage();await page.goto('http://127.0.0.1:18884',{waitUntil:'networkidle'});
 await page.getByRole('button',{name:'Economy qualification guild',exact:false}).click();await page.getByRole('button',{name:'Community learning programme',exact:false}).click();await page.getByRole('button',{name:'Tasks & rewards',exact:true}).click();
 await page.getByText('Account closed',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Review account closure',exact:true}).click();
 await page.getByRole('button',{name:'Verify returned funds on CKB',exact:true}).click();
 await page.getByText('Account closure and returned outputs independently verified on CKB.',{exact:false}).waitFor();
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth);if(overflow){console.log(JSON.stringify(await page.evaluate(()=>Array.from(document.querySelectorAll('*')).filter(element=>element.getBoundingClientRect().right>innerWidth+1).map(element=>({tag:element.tagName,className:element.className,width:element.getBoundingClientRect().width,right:element.getBoundingClientRect().right})).slice(-15))));throw Error('Closed account page overflows the mobile viewport');}
 const target=resolve('../../docs/evidence/screenshots/payout-safety-member-closed-live.png'),pending=resolve('../../docs/evidence/screenshots/payout-safety-member-close-pending-live.png');
 if(!existsSync(pending))renameSync(target,pending);
 await page.screenshot({path:target,fullPage:true});
 console.log(JSON.stringify({statusOnlyScreenshot:'closed account and live returned outputs',mobileOverflow:false,financialDispatches:0}));
}finally{await browser.close();}
