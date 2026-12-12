// Read-only review of the hosted candidate: no codes, no trial places, no accounts.
import {chromium} from 'playwright-core';
const T=process.env.TWILLBY||'https://twillby-founder.getmatterkeep.com', R=process.env.RELAY||'https://twillby-founder-relay.getmatterkeep.com', OUT=process.env.OUT;
const b=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
for(const [vn,vp] of [['d',{width:1280,height:900}],['m',{width:390,height:844}]]){
  const ctx=await b.newContext({viewport:vp,isMobile:vn==='m',hasTouch:vn==='m'});const p=await ctx.newPage();
  const errs=[];p.on('pageerror',e=>errs.push(String(e)));
  const shot=n=>p.screenshot({path:`${OUT}/${n}-${vn}.png`,fullPage:true});
  await p.goto(R);await shot('relay-1-home');
  await p.getByRole('button',{name:/replay/i}).first().click();await p.waitForTimeout(800);await shot('relay-2-fail');
  console.log(vn,'RELAY fail text:',(await p.locator('main').innerText()).split('Replay deliveries')[1]?.slice(0,500));
  await p.locator('select').nth(0).selectOption('event');await p.locator('select').nth(1).selectOption('revision');
  const third=p.locator('select').nth(2);await third.selectOption({index:1}).catch(()=>{});
  await p.getByRole('button',{name:/replay/i}).first().click();await p.waitForTimeout(800);await shot('relay-3-pass');
  console.log(vn,'RELAY pass text:',(await p.locator('main').innerText()).split('Replay deliveries')[1]?.slice(0,500));
  await p.goto(T);await shot('twillby-1-landing');
  for(const [n,u] of [['2-tour-customer','/app/sponsored?tour=sponsored'],['3-tour-expert','/app/provider?tour=provider'],['4-tour-business','/app/organizer?tab=outcomes&tour=organizer']]){
    await p.goto(T+u);await p.waitForTimeout(1500);await shot('twillby-'+n);}
  await p.goto(T+'/?evidence');await p.waitForTimeout(1500);await shot('twillby-5-evidence');
  console.log(vn,'errors',errs);await ctx.close();
}
await b.close();
