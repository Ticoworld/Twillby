import {chromium} from 'playwright-core';
const o=process.env.UI_ORIGIN??'http://127.0.0.1:5399';let f=0;const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)f++;};
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const p=await (await b.newContext({viewport:{width:1280,height:900}})).newPage();p.setDefaultTimeout(30000);
await p.goto(o+'/app/sponsored?tour=sponsored');await p.waitForTimeout(2500);
await p.getByRole('link',{name:'Try it live in the Relay demo'}).click();await p.waitForLoadState('domcontentloaded');await p.waitForTimeout(2500);
ok(new URL(p.url()).hostname==='twillby-relay.getmatterkeep.com','click reaches the Relay origin ('+p.url()+')');
const t=await p.locator('body').innerText();ok(/Relay/.test(t)&&/places left|no monetary value|test/i.test(t),'Relay entry page renders ('+t.replace(/\s+/g,' ').slice(0,90)+')');
await p.goBack();await p.waitForTimeout(3000);
ok(new URL(p.url()).origin===o,'Back returns to Twillby');
ok(await p.locator('.tour-bar').count()===1||await p.locator('.fixture-bar').count()===0,'back state: '+(await p.locator('.tour-bar').count()?'sample tour restored':'real app, no stale sample'));
for(const bad of ['//evil.example/x','https://evil.example','/'+String.fromCharCode(92)+'evil','/app/provider?tour=member']){
 await p.goto(o+'/?exit-tour=1&next='+encodeURIComponent(bad));await p.waitForTimeout(1500);const u=new URL(p.url());ok(u.origin===o&&(u.pathname==='/'),'unsafe next ignored: '+bad+' -> '+u.pathname+u.search);}
await p.goto(o+'/?exit-tour=1&next='+encodeURIComponent('/app/provider?x=1'));await p.waitForTimeout(1500);ok(new URL(p.url()).pathname==='/app/provider'&&new URL(p.url()).search==='?x=1','safe next with query is preserved');
console.log(f+' failures');await b.close();process.exit(f?1:0);
