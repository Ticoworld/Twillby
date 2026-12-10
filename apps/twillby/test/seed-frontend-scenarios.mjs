// Seeds realistic open scenarios on the isolated frontend review stack: one founder, one customer with an open problem,
// a review waiting for delivery, a live-session request, and a guide. Usage: node test/seed-frontend-scenarios.mjs <runtime.json>
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
const runtime=JSON.parse(readFileSync(process.argv[2],'utf8'));
const {origin,password,providerEmail,profileId,hostAccountId,resourceId}=runtime;
async function account(email,name){
 let cookie='';
 const call=async(path,data)=>{
  const response=await fetch(origin+'/api'+path,{method:data===undefined?'GET':'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},...(data===undefined?{}:{body:JSON.stringify(data)})});
  const cookies=response.headers.getSetCookie();if(cookies.length)cookie=cookies.map(v=>v.split(';')[0]).join('; ');
  const body=await response.json().catch(()=>({}));
  assert.ok(response.ok,path.replace(/invitations\/.+\/join/,'invitations/[token]/join')+' '+response.status+' '+JSON.stringify(body));
  return body;
 };
 if(name)await call('/auth/sign-up/email',{email,password,name});else await call('/auth/sign-in/email',{email,password});
 return call;
}
const tag=randomUUID().slice(0,6);
const founderEmail='dana-'+tag+'@twillby.test',customerEmail='sam-'+tag+'@twillby.test';
const [founder,expert,customer]=await Promise.all([account(founderEmail,'Dana Whitfield'),account(providerEmail),account(customerEmail,'Sam Rivera')]);
const name='Lumen Auth';
const community=(await founder('/communities',{name})).id,base='/communities/'+community;
const grant=(await founder(base+'/funding-options')).options.find(o=>o.kind==='testnet_grant');
const treasury=(await founder(base+'/funding-grants',{optionId:grant.id,allocation:grant.max_allocation_shannons,key:randomUUID()})).treasury_id;
const programme=(await founder(base+'/programmes',{treasuryId:treasury,name:name+' onboarding',allocation:'100000000000'})).id;
await founder('/programmes/'+programme+'/publish',{});
await expert('/invitations/'+(await founder('/programmes/'+programme+'/invitations',{})).token+'/join',{});
const offers={};
for(const [kind,title,price,extra] of [
 ['session','Live debugging session','100000000',{unitSeconds:30,maxUnits:10}],
 ['review','Configuration review','1500000000',{unitSeconds:5,maxUnits:1,requirements:['Explain why the sign-in loops and how to fix it']}],
 ['resource','Sign-in troubleshooting guide','500000000',{resourceId,unitSeconds:5,maxUnits:1}],
]){
 const offer=await expert('/commerce/offers',{programmeId:programme,profileId,hostAccountId,kind,title,
  brief:kind==='session'?'Share your screen and fix the redirect loop together.':kind==='review'?'Send your callback code and get a written review with the fix.':'A short guide to the common causes of sign-in redirect loops.',
  rate:price,reviewSeconds:300,authority:'requester',requirements:[],...extra});
 await founder('/commerce/offers/'+offer.id+'/publish',{});offers[kind]=offer.id;
}
const path='/commerce/programmes/'+programme+'/activation';
await founder(path+'/milestone',{definition:'A first successful sign-in on production'});
const invite=await founder(path+'/invitations',{spendingLimit:'20000000000',expiresAt:new Date(Date.now()+2*86400000).toISOString(),allowanceExpiresAt:new Date(Date.now()+10*86400000).toISOString(),offers:Object.values(offers).map(offerId=>({offerId}))});
await customer('/invitations/'+invite.token+'/join',{});
const blocker=await customer(path+'/blockers',{issue:'Sign-in loops after redirect\nAfter the OAuth callback the app sends me back to /login. The session cookie is set but never read.',ticketReference:'AUTH-214'});
const fee='5';
const auth=async(kind,units=1n)=>{const id=(await customer('/commerce/agreements',{offerId:offers[kind],funding:'sponsored',cap:String((BigInt({session:'100000000',review:'1500000000',resource:'500000000'}[kind])+BigInt(fee))*units),key:randomUUID(),confirm:true,blockerId:blocker.id})).id;return id;};
const review=await auth('review');
await customer('/commerce/agreements/'+review+'/start',{title:'Sign-in loops after redirect',question:blocker.issue,kind:'code',body:'app.get("/callback",(req,res)=>{\n  res.cookie("sid",session.id,{secure:false,sameSite:"strict"});\n  res.redirect("/login");\n});\n// The cookie is never read on /app, so every visit redirects back to /login.'});
const session=await auth('session',5n);
console.log(JSON.stringify({origin,password,founderEmail,customerEmail,expertEmail:providerEmail,community,programme,reviewAgreement:review,sessionAgreement:session,blocker:blocker.id,inviteToken:invite.token},null,1));
