import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:https';
import {test} from 'node:test';
import express from 'express';
import {commerceFixture} from './commerce-fixture.mjs';
import {commerceRoutes} from '../build/commerce-routes.js';
import {issueSponsoredSession,recordSponsorMilestone} from '../build/customer-activation.js';
import {sponsoredSessionRoutes} from '../build/sponsored-session-routes.js';
import {commitCommerceUnit} from '../build/commerce-engine.js';
import {tickCommerce} from '../build/commerce-worker.js';
import {externalPlanner} from '../build/external-planner-delivery.js';

const isolated=process.env.TWILLBY_TEST_DATABASE==='1'&&process.env.PGDATABASE==='twillby_wo009_activation_test';

test('scoped session and separate HTTPS Inspector checkout share permission and blocker attribution',{skip:!isolated},async()=>{
 const tls={
  cert:readFileSync(process.env.TWILLBY_PLANNER_TEST_CERT),
  key:readFileSync(process.env.TWILLBY_PLANNER_TEST_KEY),
 };
 const f=await commerceFixture('resource','pudge-testnet');
 const session=randomUUID(),review=randomUUID();
 const key=Buffer.alloc(32,7);
 let productServer,plannerServer;
 try{
  await f.pool.query(`INSERT INTO commerce_offers(id,programme_id,profile_id,host_id,host_account_id,kind,title,brief,
   rate_shannons,unit_seconds,max_units,review_seconds,outcome_authority,requirements,state)
   VALUES($1,$2,$3,$4,$5,'session','Integration help','Investigate and document the customer issue.',
   100,5,1,90,'requester','[]','published')`,[session,f.programme,f.profile,f.host,f.account]);
  await f.pool.query(`INSERT INTO commerce_offers(id,programme_id,profile_id,host_id,host_account_id,kind,title,brief,
   rate_shannons,unit_seconds,max_units,review_seconds,outcome_authority,requirements,state)
   VALUES($1,$2,$3,$4,$5,'review','Webhook policy review','Review the deduplication policy.',
   100,5,1,90,'requester','["Actionable steps"]','published')`,[review,f.programme,f.profile,f.host,f.account]);
  await f.pool.query('DELETE FROM memberships WHERE community_id=$1 AND user_id=$2',[f.community,f.member]);
  const app=express();
  app.use(express.json());
  productServer=app.listen(0,'127.0.0.1');
  await once(productServer,'listening');
  const productOrigin='http://127.0.0.1:'+productServer.address().port;
  const plannerConfig={origin:'',offerId:f.offer,resourceId:f.resource,key,diagnostics:true};
  plannerServer=createServer(tls,externalPlanner({
   assets:'../../examples/webhook-inspector',planner:plannerConfig,
   checkout:new URL('/services/'+f.offer,productOrigin),destination:f.destination,amount:'100',
   inspectReceipt:id=>f.service.inspect(id),
  })).listen(0,'127.0.0.1');
  await once(plannerServer,'listening');
  plannerConfig.origin='https://127.0.0.1:'+plannerServer.address().port;
  const routes=commerceRoutes(f.pool,{planner:plannerConfig,fee:'5',queue:()=>f.queue,
   capacity:()=>f.treasury.capacity(),provider:()=>f.provider});
  app.use('/api/sponsored',sponsoredSessionRoutes(f.pool,routes,routes.programmeOffers));
  app.use('/api/commerce',(req,_res,next)=>{req.userId=req.get('x-fixture-user');next();},routes);
  let customerCookie;
  const campaign='/commerce/programmes/'+f.programme+'/activation';
  const call=async(path,{user=f.member,body,status=body===undefined?200:201}={})=>{
   const response=await fetch(productOrigin+'/api'+(user===f.member&&customerCookie?'/sponsored':'')+path,{
    method:body===undefined?'GET':'POST',headers:{'x-fixture-user':user,...(user===f.member&&customerCookie?{cookie:customerCookie}:{}),'content-type':'application/json'},
    body:body===undefined?undefined:JSON.stringify(body),
   });
   const value=await response.json();
   assert.equal(response.status,status,JSON.stringify(value));
   return value;
  };
  await call(campaign+'/milestone',{user:f.organizer,body:{definition:'Complete the first API call.'}});
  const integration=await call(campaign+'/integrations',{user:f.organizer,body:{
   name:'Relay',spendingLimit:'315',offers:[{offerId:session},{offerId:f.offer},{offerId:review}],
  }});
  const request={requestKey:randomUUID(),subject:randomUUID(),issue:'First API call times out.'};
  const handoff=await issueSponsoredSession(f.pool,integration.secret,request,false);
  const exchange=await fetch(productOrigin+'/api/sponsored/exchange',{
   method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({code:handoff.code}),
  });
  assert.equal(exchange.status,200);
  customerCookie=exchange.headers.getSetCookie()[0].split(';')[0];
  const {blocker:{id:blockerId}}=await call('/case');
  const authorize=offerId=>call('/commerce/agreements',{body:{offerId,blockerId,funding:'sponsored',cap:'105',key:randomUUID(),confirm:true}});
  const deps={treasury:f.treasury,provider:()=>f.provider};
  const a=await authorize(session);
  await call('/commerce/agreements/'+a.id+'/start',{body:{},status:200});
  await commitCommerceUnit(f.pool,a.id,f.proof(),{},f.queue);
  await tickCommerce(f.pool,a.id,deps,f.queue);

  const checkout=await fetch(plannerConfig.origin+'/checkout?mode=sponsored',{redirect:'manual'});
  assert.equal(checkout.status,303);
  const browserCookie=checkout.headers.get('set-cookie');
  assert.match(browserCookie, /HttpOnly/i);
  assert.match(browserCookie, /Secure/i);
  const cookie=browserCookie.split(';')[0];
  const outbound=new URL(checkout.headers.get('location'));
  assert.equal(outbound.origin,productOrigin);
  assert.equal(outbound.pathname,'/app/sponsored');
  assert.equal(outbound.searchParams.get('offerId'),f.offer);
  const challenge=outbound.searchParams.get('planner');
  const plannerRequest=outbound.searchParams.get('planner_request');
  const contextPath='/commerce/external-checkout/context';
  const context={offerId:f.offer,challenge,plannerRequest};
  const verified=await call(contextPath,{body:context,status:200});
  assert.deepEqual(verified.external_app,{name:'Webhook Delivery Inspector',origin:plannerConfig.origin});
  await call(contextPath,{body:{...context,plannerRequest:plannerRequest.replace(/^./,'!')},status:404});
  await call(contextPath,{body:{...context,offerId:session},status:404});
  await call(contextPath,{body:{...context,challenge:'a'.repeat(43)},status:404});
  const b=await authorize(f.offer);
  const returnPath='/commerce/agreements/'+b.id+'/planner-return';
  await call(returnPath,{body:{challenge},status:409});
  await call('/commerce/agreements/'+b.id+'/start',{body:{},status:200});
  await tickCommerce(f.pool,b.id,deps,f.queue);
  const {url}=await call(returnPath,{body:{challenge},status:200});
  const returned=new URL(url);
  assert.equal(returned.origin,plannerConfig.origin);
  const purchase=returned.hash.slice('#purchase='.length);
  const redeem=(header,origin=plannerConfig.origin)=>fetch(plannerConfig.origin+'/api/redeem',{
   method:'POST',headers:{origin,cookie:header,'content-type':'application/json'},body:JSON.stringify({purchase}),
  });
  assert.equal((await redeem('__Host-planner=other')).status,403);
  assert.equal((await redeem(cookie,productOrigin)).status,403);
  const kit=await redeem(cookie);
  assert.equal(kit.status,200);
  assert.equal((await kit.json()).title,'Debugging checklist');
  const c=await authorize(review);
  await call('/commerce/agreements/'+c.id+'/start',{body:{
   title:'Review webhook deduplication',kind:'code',
   body:'The handler consumes signed inventory webhooks and stores every processed event ID.',
   question:'How can we keep the receipt and inventory update atomic?',
  },status:200});
  await tickCommerce(f.pool,c.id,deps,f.queue);
  const [reviewUnit]=(await call('/commerce/agreements/'+c.id)).units;
  assert.equal(reviewUnit.state,'held');
  await f.service.deliver(reviewUnit.id,f.host,{
   summary:'The event receipt and inventory update need a single transaction.',
   strengths:'The handler already has stable event IDs to identify retries.',
   actions:'Write the receipt and conditionally update the SKU revision in a single transaction.',
   criteria:[{requirement:'Actionable steps',met:true,note:'Test a duplicate after interruption.'},
    {requirement:'Verification plan',met:true,note:'Verify the final SKU count after replay.'}],
  });
  await tickCommerce(f.pool,c.id,deps,f.queue);
  await call('/commerce/units/'+reviewUnit.id+'/decision',{body:{decision:'settle'},status:200});
  for(let i=0;i<3;i++)await tickCommerce(f.pool,c.id,deps,f.queue);
  assert.equal((await call('/commerce/agreements/'+c.id)).units[0].state,'settled');
  assert.equal(f.metrics().sends,3);
  const [earnings]=await call('/commerce/provider-earnings',{user:f.host});
  assert.deepEqual([earnings.provider_principal_shannons,earnings.network_fee_shannons,earnings.sponsor_debit_shannons],['300','6','306']);
  assert.deepEqual(await call('/commerce/provider-earnings',{user:f.organizer}),[]);

  const {allowance}=await call('/case');
  assert.deepEqual([allowance.reserved,allowance.spent,allowance.remaining],['0','306','9']);
  const before=await call(campaign+'/metrics',{user:f.organizer});
  assert.equal(before.blocker_linked_spent_shannons,'306');
  assert.equal(before.confirmed_resolved_blockers,'0');
  assert.equal(before.blockers_with_achieved_milestone,'0');
  const outcomes='/commerce/activation/blockers/'+blockerId+'/outcomes';
  await call(outcomes,{body:{kind:'customer_report',status:'resolved',evidence:'The first API call now completes.'}});
  await call(outcomes,{user:f.organizer,body:{kind:'resolution',status:'resolved',evidence:'Confirmed using the initial request.'}});
  assert.equal((await call(campaign+'/metrics',{user:f.organizer})).cost_per_confirmed_resolution_shannons,'306.00');
  await call(outcomes,{user:f.organizer,body:{kind:'milestone',status:'achieved',evidence:'Observed the first successful API call.'}});
  assert.equal((await call(campaign+'/metrics',{user:f.organizer})).blockers_with_achieved_milestone,'1');
  await recordSponsorMilestone(f.pool,integration.secret,{...request,caseId:handoff.caseId,eventId:randomUUID(),evidence:'Relay inventory replay passed.'});
  const {blocker:record,verifiedAt}=await call('/case');
  assert.ok(verifiedAt);
  assert.deepEqual(record.assistance.map(row=>row.id),[a.id,b.id,c.id]);
  assert.ok(record.milestone_id);
  assert.ok(record.outcomes.every(event=>Number.isFinite(Date.parse(event.created_at))));
 }finally{
  await Promise.all([productServer,plannerServer].filter(Boolean).map(server=>new Promise(resolve=>server.close(resolve))));
  await f.cleanup();
 }
});
