import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {spawn} from 'node:child_process';
import {randomBytes, randomUUID, scryptSync} from 'node:crypto';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import pg from 'pg';

const {Pool}=pg;
const appOrigin='http://127.0.0.1:18783';
const database=`twillby_auth_test_${randomUUID().replaceAll('-','')}`;
const safeDatabaseName=/^twillby_auth_test_[0-9a-f]{32}$/;
const safeTestDatabase=process.env.TWILLBY_TEST_DATABASE==='1'&&/(^|[_-])test([_-]|$)/i.test(process.env.PGDATABASE||'');

test('Better Auth migration preserves legacy user IDs and accepts old password hashes',{skip:!safeTestDatabase},async()=>{
 assert.match(database,safeDatabaseName);
 const admin=new Pool({database:process.env.PGDATABASE||'postgres',max:2});
 let created=false,app,db;
 try{
  const exists=await admin.query('SELECT 1 FROM pg_database WHERE datname=$1',[database]);
  assert.equal(exists.rowCount,0,'generated qualification database must be new');
  await admin.query(`CREATE DATABASE "${database}"`);
  created=true;
  db=new Pool({database,max:4});
  const sqlDirectory=new URL('../sql/',import.meta.url);
  for(const file of ['001_initial.sql','002_auth.sql'])await db.query(await readFile(new URL(file,sqlDirectory),'utf8'));

  const legacyId=randomUUID(),legacyEmail=`legacy-${legacyId}@test.invalid`,legacyPassword='legacy-password-123';
  const salt=randomBytes(16);
  const legacyHash=`${salt.toString('hex')}:${scryptSync(legacyPassword,salt,64).toString('hex')}`;
  await db.query('INSERT INTO users(id,display_name) VALUES($1,$2)',[legacyId,'Legacy member']);
  await db.query('INSERT INTO credentials(user_id,email,password_hash) VALUES($1,$2,$3)',[legacyId,legacyEmail,legacyHash]);
  for(const file of ['003_fees.sql','004_treasury_unique.sql','005_pending_order.sql','006_better_auth.sql','008_auth_legacy_account_ids.sql'])await db.query(await readFile(new URL(file,sqlDirectory),'utf8'));

  const copied=await db.query("SELECT id,account_id,provider_id,user_id,password FROM auth_accounts WHERE user_id=$1",[legacyId]);
  assert.equal(copied.rowCount,1);
  assert.equal(copied.rows[0].user_id,legacyId);
  assert.equal(copied.rows[0].account_id,legacyId);
  assert.equal(copied.rows[0].password,legacyHash);
  assert.equal(copied.rows[0].provider_id,'credential');
  const secret=randomBytes(32).toString('base64url');
  app=spawn(process.execPath,['build/server.js'],{cwd:process.cwd(),env:{...process.env,PGDATABASE:database,PORT:'18783',TWILLBY_ORIGIN:appOrigin,BETTER_AUTH_URL:appOrigin,BETTER_AUTH_SECRET:secret},stdio:['ignore','pipe','pipe']});
  let startupLog='';
  app.stdout.on('data',chunk=>{startupLog=(startupLog+chunk.toString()).slice(-3000);});
  app.stderr.on('data',chunk=>{startupLog=(startupLog+chunk.toString()).slice(-3000);});
  let started=false;
  for(let attempt=0;attempt<100;attempt++){
   if(app.exitCode!==null)break;
   try{await fetch(`${appOrigin}/api/auth/ok`,{signal:AbortSignal.timeout(1000)});started=true;break;}
   catch{}
   await new Promise(resolve=>setTimeout(resolve,50));
  }
  assert.equal(started,true,`application did not start (exit ${app.exitCode}); ${startupLog}`);

  async function call(path,{method='GET',body,cookie,origin=appOrigin}={}){
   const response=await fetch(`${appOrigin}/api${path}`,{method,headers:{...(method==='POST'?{'content-type':'application/json',origin}:{}),...(cookie?{cookie}:{})},body:method==='POST'?JSON.stringify(body||{}):undefined});
   const text=await response.text();let data;try{data=JSON.parse(text)}catch{throw Error(`Invalid JSON response ${response.status}`)}
   const setCookies=response.headers.getSetCookie?.()||[response.headers.get('set-cookie')||''];
   return {status:response.status,data,cookie:setCookies.map(value=>value.split(';')[0]).filter(Boolean).join('; '),setCookies};
  }

  const login=await call('/auth/sign-in/email',{method:'POST',body:{email:legacyEmail,password:legacyPassword}});
  assert.equal(login.status,200,JSON.stringify(login.data));
  assert.ok(login.cookie);
  assert.ok(login.setCookies.some(value=>/HttpOnly/i.test(value)));
  const session=await call('/me',{cookie:login.cookie});
  assert.equal(session.status,200);
  assert.equal(session.data.id,legacyId);
  assert.equal(session.data.display_name,'Legacy member');

  const denied=await call('/auth/sign-in/email',{method:'POST',body:{email:legacyEmail,password:'wrong-password-123'}});
  assert.equal(denied.status,401);
  const newAccount=await call('/auth/sign-up/email',{method:'POST',body:{name:'Fresh member',email:`fresh-${randomUUID()}@test.invalid`,password:'fresh-password-123'}});
  assert.equal(newAccount.status,200,JSON.stringify(newAccount.data));
  assert.ok(newAccount.data.user.id);
  assert.ok(newAccount.cookie);
  const newRow=await db.query('SELECT password FROM auth_accounts WHERE user_id=$1',[newAccount.data.user.id]);
  assert.equal(newRow.rowCount,1);
  assert.match(newRow.rows[0].password,/^\$v1\$/);

  const csrf=await call('/auth/sign-in/email',{method:'POST',origin:'https://invalid.example',body:{email:legacyEmail,password:legacyPassword}});
  assert.equal(csrf.status,403);
  assert.equal((await call('/auth/sign-out',{method:'POST',cookie:login.cookie,body:{}})).status,200);
  assert.equal((await call('/me',{cookie:login.cookie})).status,401);
 }finally{
  if(app&&app.exitCode===null){app.kill('SIGTERM');await Promise.race([once(app,'exit'),new Promise(resolve=>setTimeout(resolve,3000))]);}
  if(db)await db.end();
  if(created)await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`);
  await admin.end();
 }
});
