import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

export async function seedProductReview(runtime){
 const {origin,password,dedicatedEmail,enrollmentCode,providerEmail,profileId,hostAccountId,resourceId}=runtime;
 async function account(email,name){
  let cookie='';
  const call=async(path,data)=>{
   const response=await fetch(origin+'/api'+path,{
    method:data===undefined?'GET':'POST',
    headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},
    ...(data===undefined?{}:{body:JSON.stringify(data)})
   });
   const cookies=response.headers.getSetCookie();
   if(cookies.length)cookie=cookies.map(value=>value.split(';')[0]).join('; ');
   const body=await response.json();
   assert.ok(response.ok,path.replace(/invitations\/.+\/join/,'invitations/[token]/join')+' '+response.status+' '+JSON.stringify(body));
   return body;
  };
  if(name)await call('/auth/sign-up/email',{email,password,name});
  else await call('/auth/sign-in/email',{email,password});
  return call;
 }
 const sharedEmail='founder-'+randomUUID().slice(0,8)+'@twillby.test';
 const customerEmail='customer-'+randomUUID().slice(0,8)+'@twillby.test';
 const [sponsorA,sponsorB,expert,customer]=await Promise.all([
  account(sharedEmail,'Maya Okafor'),account(dedicatedEmail,'Jordan Lee'),account(providerEmail),account(customerEmail,'Priya Nair')
 ]);
 const expiresAt=new Date(Date.now()+2*86400000).toISOString();
 const allowanceExpiresAt=new Date(Date.now()+10*86400000).toISOString();
 for(const [sponsor,name,independent,rate] of [
  [sponsorA,'Northwind API',false,'500000000'],[sponsorB,'Harbor Webhooks',true,'800000000']
 ]){
  const community=(await sponsor('/communities',{name})).id;
  const base='/communities/'+community;
  let treasury;
  if(independent){
   treasury=(await sponsor(base+'/treasury-enrollments',{routeId:'local-dedicated',code:enrollmentCode})).treasury_id;
   assert.equal((await sponsor(base+'/treasuries/'+treasury+'/funding')).availableShannons,'500000000000');
  }else{
   const grant=(await sponsor(base+'/funding-options')).options.find(option=>option.kind==='testnet_grant');
   assert.equal(grant.max_allocation_shannons,'100000000000');
   const request={optionId:grant.id,allocation:grant.max_allocation_shannons,key:randomUUID()};
   const first=await sponsor(base+'/funding-grants',request);
   assert.equal((await sponsor(base+'/funding-grants',request)).treasury_id,first.treasury_id);
   treasury=first.treasury_id;
  }
  const programme=(await sponsor(base+'/programmes',{treasuryId:treasury,name:name+' onboarding',allocation:independent?'250000000000':'100000000000'})).id;
  await sponsor('/programmes/'+programme+'/publish',{});
  const expertInvite=await sponsor('/programmes/'+programme+'/invitations',{});
  await expert('/invitations/'+expertInvite.token+'/join',{});
  const services=[];
  for(const [kind,title,price] of [['resource','Webhook recovery guide',rate],['review','Configuration review','1500000000']]){
   const offer=await expert('/commerce/offers',{programmeId:programme,profileId,hostAccountId,kind,title,
    ...(kind==='resource'?{resourceId}:{}),
    brief:'Recover a failing webhook integration and verify the expected inventory state.',rate:price,unitSeconds:5,maxUnits:1,
    reviewSeconds:300,authority:'requester',requirements:kind==='review'?['Explain the failing delivery and recommend a fix']:[]});
   await sponsor('/commerce/offers/'+offer.id+'/publish',{});
   services.push({offerId:offer.id});
  }
  const path='/commerce/programmes/'+programme+'/activation';
  await sponsor(path+'/milestone',{definition:'Apply duplicate and stale webhook handling and verify inventory totals.'});
  const permissions={spendingLimit:'7500000000',expiresAt,allowanceExpiresAt,offers:services};
  const invite=await sponsor(path+'/invitations',permissions);
  await customer('/invitations/'+invite.token+'/join',{});
  const agreement=(await customer('/commerce/agreements',{offerId:services[0].offerId,funding:'sponsored',cap:String(BigInt(rate)+5n),key:randomUUID(),confirm:true})).id;
  const receiptPath='/commerce/agreements/'+agreement;
  await customer(receiptPath+'/start',{});
  let receipt;
  for(let attempt=0;attempt<30;attempt++){
   receipt=await customer(receiptPath);
   if(receipt.state==='finished')break;
   await new Promise(resolve=>setTimeout(resolve,500));
  }
  assert.equal(receipt.units[0]?.state,'settled');
  assert.equal(receipt.spent_shannons,String(BigInt(rate)+2n));
  assert.equal(receipt.reserved_shannons,'0');
  const freshInvite=await sponsor(path+'/invitations',permissions);
  console.log(name+' new-customer invitation: '+origin+'/app/join/'+freshInvite.token);
 }
 console.log([
  '\nTwillby product review (simulated payments): '+origin,
  'Password for these local accounts: '+password,
  'Shared grant founder: '+sharedEmail,
  'Dedicated funding founder: '+dedicatedEmail,
  'Expert: '+providerEmail+'  '+origin+'/app/provider',
  'Customer: '+customerEmail+'  '+origin+'/app',
  'Use separate browser profiles for simultaneous roles. Review the two sponsor payments in Expert desk and request another review as the customer.'
 ].join('\n'));
}
