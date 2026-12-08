import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:https';
import {test} from 'node:test';
import express from 'express';
import {commerceFixture} from './commerce-fixture.mjs';
import {commerceRoutes} from '../build/commerce-routes.js';
import {redeemActivationInvite} from '../build/customer-activation.js';
import {commitCommerceUnit} from '../build/commerce-engine.js';
import {tickCommerce} from '../build/commerce-worker.js';
import {externalPlanner} from '../build/external-planner-delivery.js';

const isolated=process.env.TWILLBY_TEST_DATABASE==='1'&&process.env.PGDATABASE==='twillby_wo009_activation_test';

test('walletless Session and separate HTTPS Planner checkout share permission and blocker attribution',{skip:!isolated},async()=>{
 const tls={
  cert:readFileSync(process.env.TWILLBY_PLANNER_TEST_CERT),
  key:readFileSync(process.env.TWILLBY_PLANNER_TEST_KEY),
 };
 const f=await commerceFixture('resource','pudge-testnet');
 const session=randomUUID();
 const key=Buffer.alloc(32,7);
 let productServer,plannerServer;
 try{
  await f.pool.query(`INSERT INTO commerce_offers(id,programme_id,profile_id,host_id,host_account_id,kind,title,brief,
   rate_shannons,unit_seconds,max_units,review_seconds,outcome_authority,requirements,state)
   VALUES($1,$2,$3,$4,$5,'session','Integration help','Investigate and document the customer issue.',
   100,5,1,90,'requester','[]','published')`,[session,f.programme,f.profile,f.host,f.account]);
  await f.pool.query('DELETE FROM memberships WHERE community_id=$1 AND user_id=$2',[f.community,f.member]);
  const app=express();
  app.use(express.json());
  productServer=app.listen(0,'127.0.0.1');
  await once(productServer,'listening');
  const productOrigin='http://127.0.0.1:'+productServer.address().port;
  const plannerConfig={origin:'',offerId:f.offer,resourceId:f.resource,key};
  plannerServer=createServer(tls,externalPlanner({
   assets:'../../examples/workshop-planner/checkout',planner:plannerConfig,
   checkout:new URL('/services/'+f.offer,productOrigin),destination:f.destination,amount:'100',
   inspectReceipt:id=>f.service.inspect(id),
  })).listen(0,'127.0.0.1');
  await once(plannerServer,'listening');
  plannerConfig.origin='https://127.0.0.1:'+plannerServer.address().port;
  app.post('/api/invitations/:token/join',async(req,res)=>{
   const user=req.get('x-fixture-user');
   if(!user)return res.sendStatus(401);
   return res.json(await redeemActivationInvite(f.pool,user,req.params.token));
  });
  app.use('/api/commerce',(req,_res,next)=>{req.userId=req.get('x-fixture-user');next();},
   commerceRoutes(f.pool,{planner:plannerConfig,fee:'5',queue:()=>f.queue,capacity:()=>f.treasury.capacity()}));
  const campaign='/commerce/programmes/'+f.programme+'/activation';
  const call=async(path,{user=f.member,body,status=body===undefined?200:201}={})=>{
   const response=await fetch(productOrigin+'/api'+path,{
    method:body===undefined?'GET':'POST',headers:{'x-fixture-user':user,'content-type':'application/json'},
    body:body===undefined?undefined:JSON.stringify(body),
   });
   const value=await response.json();
   assert.equal(response.status,status,JSON.stringify(value));
   return value;
  };
  await call(campaign+'/milestone',{user:f.organizer,body:{definition:'Complete the first API call.'}});
  const invitation=await call(campaign+'/invitations',{user:f.organizer,body:{
   spendingLimit:'210',expiresAt:new Date(Date.now()+60000).toISOString(),allowanceExpiresAt:new Date(Date.now()+120000).toISOString(),
   offers:[{offerId:session},{offerId:f.offer}],
  }});
  const invitationPath='/invitations/'+invitation.token+'/join';
  const joined=await call(invitationPath,{body:{},status:200});
  assert.equal((await call(invitationPath,{body:{},status:200})).allowanceId,joined.allowanceId);
  const {id:blockerId}=await call(campaign+'/blockers',{body:{issue:'First API call times out.'}});
  const authorize=offerId=>call('/commerce/agreements',{body:{offerId,blockerId,funding:'sponsored',cap:'105',key:randomUUID(),confirm:true}});
  const deps={treasury:f.treasury,provider:()=>f.provider};
  const a=await authorize(session);
  await call('/commerce/agreements/'+a.id+'/start',{body:{},status:200});
  await commitCommerceUnit(f.pool,a.id,f.proof(),{},f.queue);
  await tickCommerce(f.pool,a.id,deps,f.queue);

  const checkout=await fetch(plannerConfig.origin+'/checkout',{redirect:'manual'});
  assert.equal(checkout.status,303);
  const browserCookie=checkout.headers.get('set-cookie');
  assert.match(browserCookie, /HttpOnly/i);
  assert.match(browserCookie, /Secure/i);
  const cookie=browserCookie.split(';')[0];
  const outbound=new URL(checkout.headers.get('location'));
  assert.equal(outbound.origin,productOrigin);
  const challenge=outbound.searchParams.get('planner');
  const plannerRequest=outbound.searchParams.get('planner_request');
  const contextPath='/commerce/external-checkout/context';
  const context={offerId:f.offer,challenge,plannerRequest};
  const verified=await call(contextPath,{body:context,status:200});
  assert.deepEqual(verified.external_app,{name:'Workshop Planner',origin:plannerConfig.origin});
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
  assert.equal(f.metrics().sends,2);

  const access=await call(campaign);
  assert.deepEqual([access.allowances[0].reserved,access.allowances[0].spent,access.allowances[0].remaining],['0','204','6']);
  const before=await call(campaign+'/metrics',{user:f.organizer});
  assert.equal(before.blocker_linked_spent_shannons,'204');
  assert.equal(before.confirmed_resolved_blockers,'0');
  assert.equal(before.blockers_with_achieved_milestone,'0');
  const outcomes='/commerce/activation/blockers/'+blockerId+'/outcomes';
  await call(outcomes,{body:{kind:'customer_report',status:'resolved',evidence:'The first API call now completes.'}});
  await call(outcomes,{user:f.organizer,body:{kind:'resolution',status:'resolved',evidence:'Confirmed using the initial request.'}});
  assert.equal((await call(campaign+'/metrics',{user:f.organizer})).cost_per_confirmed_resolution_shannons,'204.00');
  await call(outcomes,{user:f.organizer,body:{kind:'milestone',status:'achieved',evidence:'Observed the first successful API call.'}});
  assert.equal((await call(campaign+'/metrics',{user:f.organizer})).blockers_with_achieved_milestone,'1');
  const [record]=await call(campaign+'/blockers');
  assert.deepEqual(record.assistance.map(row=>row.id),[a.id,b.id]);
  assert.ok(record.milestone_id);
  assert.ok(record.outcomes.every(event=>Number.isFinite(Date.parse(event.created_at))));
 }finally{
  await Promise.all([productServer,plannerServer].filter(Boolean).map(server=>new Promise(resolve=>server.close(resolve))));
  await f.cleanup();
 }
});
