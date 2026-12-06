import {test} from 'node:test'; import {strict as assert} from 'node:assert'; import {randomUUID} from 'node:crypto';
const origin=process.env.TWILLBY_TEST_ORIGIN||'';const safeTest=process.env.TWILLBY_TEST_DATABASE==='1'&&/(^|[_-])test([_-]|$)/i.test(process.env.PGDATABASE||'')&&/^http:\/\/127\.0\.0\.1:\d+$/.test(origin);
async function call(path,{method='GET',body,cookie,originHeader=origin}={}){const r=await fetch(origin+'/api'+path,{method,headers:{...(method==='POST'?{'content-type':'application/json','origin':originHeader}:{}),...(cookie?{cookie}:{})},body:method==='POST'?JSON.stringify(body||{}):undefined});const cookies=r.headers.getSetCookie?.()||[r.headers.get('set-cookie')||''];return {status:r.status,body:await r.json(),cookie:cookies.map(x=>x.split(';')[0]).filter(Boolean).join('; ')};}
test('organizer and fresh member can create, join and manage restricted pass',{skip:!safeTest},async()=>{
 const unique=randomUUID(); const owner=await call('/auth/sign-up/email',{method:'POST',body:{name:'Organizer',email:`o-${unique}@example.test`,password:'test-password-123'}}); assert.equal(owner.status,200,JSON.stringify(owner.body)); const oc=owner.cookie; assert.ok(owner.body.user.id);
 assert.equal((await call('/me',{cookie:oc})).body.display_name,'Organizer');
 const loggedOut=await call('/auth/sign-out',{method:'POST',cookie:oc,body:{}});assert.equal(loggedOut.status,200);
 assert.equal((await call('/me',{cookie:oc})).status,401);
 const signedIn=await call('/auth/sign-in/email',{method:'POST',body:{email:`o-${unique}@example.test`,password:'test-password-123'}});assert.equal(signedIn.status,200);const organizerCookie=signedIn.cookie;
 assert.equal((await call('/communities',{method:'POST',cookie:oc,originHeader:'https://evil.example',body:{name:'blocked'}})).status,403);
 const community=await call('/communities',{method:'POST',cookie:organizerCookie,body:{name:'Builders'}}); assert.equal(community.status,201);
 const programme=await call(`/communities/${community.body.id}/programmes`,{method:'POST',cookie:organizerCookie,body:{name:'Learning',allocation:'1000000000',custody:'Organizer controls test node'}}); assert.equal(programme.status,201);
 assert.equal((await call(`/programmes/${programme.body.id}/publish`,{method:'POST',cookie:organizerCookie})).status,200);
 const invitation=await call(`/programmes/${programme.body.id}/invitations`,{method:'POST',cookie:organizerCookie});assert.equal(invitation.status,201);
 const member=await call('/auth/sign-up/email',{method:'POST',body:{name:'Member',email:`m-${unique}@example.test`,password:'test-password-123'}});assert.equal(member.status,200);
 assert.equal((await call(`/invitations/${invitation.body.token}/join`,{method:'POST',cookie:member.cookie})).status,200);
 assert.equal((await call(`/communities/${community.body.id}/programmes`,{method:'POST',cookie:member.cookie,body:{name:'Unauthorized',allocation:'1',custody:'x'}})).status,403);
 const service=await call(`/programmes/${programme.body.id}/services`,{method:'POST',cookie:organizerCookie,body:{provider:'Reference',name:'Review',description:'Code review',endpoint:'https://example.invalid',destination:'test',price:'100000000'}});assert.equal(service.status,201);
 const pass=await call(`/programmes/${programme.body.id}/passes`,{method:'POST',cookie:organizerCookie,body:{memberId:member.body.user.id,offeringId:service.body.id,limit:'100000000',expiresAt:new Date(Date.now()+3600000).toISOString()}});assert.equal(pass.status,201);
 assert.equal((await call(`/programmes/${programme.body.id}/passes`,{cookie:member.cookie})).body.length,1);
 assert.equal((await call(`/passes/${pass.body.id}/revoke`,{method:'POST',cookie:organizerCookie})).status,200);
 assert.ok((await call(`/programmes/${programme.body.id}/passes`,{cookie:member.cookie})).body[0].revoked_at);
 assert.equal((await call('/payment-readiness',{cookie:member.cookie})).body.ready,false);assert.equal((await call('/orders',{method:'POST',cookie:member.cookie})).status,503);
});
