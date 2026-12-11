import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import express from 'express';
import pg from 'pg';
import {platformAdmin} from '../build/platform-admin.js';

test('platform reads require a separate identity and persist an audit before serving financial data', {
 skip:process.env.TWILLBY_TEST_DATABASE!=='1'||process.env.PGDATABASE!=='twillby_integration_test',
},async()=>{
 const pool=new pg.Pool();
 const directory=await mkdtemp(join(tmpdir(),'twillby-admin-test-'));
 const operator=randomUUID(), outsider=randomUUID();
 const allowlistFile=join(directory,'admins.json'), trialConfigFile=join(directory,'trial.json');
 await writeFile(allowlistFile,JSON.stringify([operator]));
 await writeFile(trialConfigFile,JSON.stringify({publicTrial:{
  directory,slots:3,aggregateCapShannons:'330000',endsAt:new Date(Date.now()+60000).toISOString(),
 }}));
 await writeFile(join(directory,'0'),'interrupted claim');
 const app=express();
 app.use('/admin',platformAdmin(pool,{
  allowlistFile,trialConfigFile,authenticate:async req=>req.get('fixture-user'),
  health:()=>({network:'isolated-devnet',paymentWorker:true,commerceWorker:true}),
 }));
 const server=app.listen(0,'127.0.0.1'); await once(server,'listening');
 const request=(path,actor,method='GET')=>fetch('http://127.0.0.1:'+server.address().port+'/admin/'+path,{
  method,headers:actor?{'fixture-user':actor}:{},
 });
 try {
  assert.equal((await request('overview')).status,401);
  assert.equal((await request('overview',outsider)).status,403);
  assert.equal((await request('health',operator,'POST')).status,404);
  assert.equal((await request('businesses?after=bad',operator)).status,400);
  for(const section of ['overview','businesses','exceptions','health']){
   const response=await request(section,operator);
   assert.equal(response.status,200,section);
   assert.equal(response.headers.get('cache-control'),'no-store');
   const body=await response.json();
   const audit=await pool.query('SELECT section FROM platform_admin_reads WHERE id=$1 AND actor_id=$2',[body.auditId,operator]);
   assert.equal(audit.rows[0].section,section);
   if(section==='health')assert.equal(body.trial.remaining,2);
  }
  await writeFile(allowlistFile,'[]');
  assert.equal((await request('health',operator)).status,403);
 }finally{
  server.close();
  await pool.query('DELETE FROM platform_admin_reads WHERE actor_id=$1',[operator]);
  await pool.end();
  await rm(directory,{recursive:true,force:true});
 }
});

