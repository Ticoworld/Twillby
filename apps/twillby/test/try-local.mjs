// Starts a loopback-only product sandbox against the disposable qualification database.
import {spawn, spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import pg from 'pg';
import {seedProductReview} from './seed-product-review.mjs';

const frontend=process.argv.includes('--frontend');
const portable=process.argv.includes('--portable');
if(portable&&frontend)throw Error('Choose one local review mode');
const database=frontend?'twillby_frontend_review_test':'twillby_product_review_test';
const providerDatabase=frontend?'twillby_frontend_review_provider_test':'twillby_product_review_provider_test';
const folder=mkdtempSync(join(tmpdir(),'twillby-product-review-'));
const info=join(folder,'runtime.json');
const portableEnv={
 PATH:process.env.PATH, SystemRoot:process.env.SystemRoot,
 TEMP:process.env.TEMP, TMP:process.env.TMP, TMPDIR:process.env.TMPDIR,
 PGHOST:'127.0.0.1',PGPORT:'55446',PGDATABASE:'twillby_submission_review_test',
 PGUSER:'postgres',PGPASSWORD:process.env.TWILLBY_REVIEW_PG_PASSWORD,
 TWILLBY_TEST_DATABASE:'1',NODE_ENV:'test',
};
if(portable&&!portableEnv.PGPASSWORD)throw Error('Set TWILLBY_REVIEW_PG_PASSWORD for the dedicated review database');

async function prepareLegacyDatabase(){
 const postgres='/home/timot/.local/opt/twillby-postgres16-16.15-20261206/usr/lib/postgresql/16/bin';
 const started=spawnSync('wsl.exe',['-d','Ubuntu','-e','bash','-lc',
  `install -d -m 700 /tmp/uiqual && cd ~/.local/share/twillby-ui-qual && (${postgres}/pg_ctl -D data status >/dev/null 2>&1 || ${postgres}/pg_ctl -D data -l pg.log -w start)`],
  {stdio:'inherit'});
 if(started.status!==0)throw Error('Start the disposable WSL qualification database first');
 const admin={...process.env,PGHOST:'127.0.0.1',PGPORT:'55440',PGUSER:'uiqual',PGPASSWORD:'uiqual-local-only',
  PGDATABASE:database,TWILLBY_TEST_DATABASE:'1',NODE_ENV:'test'};
 delete admin.DATABASE_URL;
 async function connectToQualificationCluster(){
  const deadline=Date.now()+30000;
  while(true){
   const client=new pg.Client({host:admin.PGHOST,port:Number(admin.PGPORT),user:admin.PGUSER,
    password:admin.PGPASSWORD,database:'postgres',connectionTimeoutMillis:2000});
   try{
    await client.connect();
    return client;
   }catch(error){
    await client.end().catch(()=>{});
    const transient=['ECONNREFUSED','ECONNRESET','ETIMEDOUT','57P03'].includes(error.code)||
     error.message==='timeout expired'||error.message==='Connection terminated unexpectedly';
    if(!transient||Date.now()>=deadline)throw Error('Windows could not connect to the WSL qualification database on 127.0.0.1:55440',{cause:error});
    await delay(250);
   }
  }
 }
 const cluster=await connectToQualificationCluster();
 try{
  for(const [name,owner] of [[admin.PGDATABASE,'uiqual'],[providerDatabase,'twillby_app']]){
   const result=await cluster.query('SELECT 1 FROM pg_database WHERE datname=$1',[name]);
   if(!result.rowCount)await cluster.query('CREATE DATABASE '+name+' OWNER '+owner);
  }
 }finally{await cluster.end();}
 return admin;
}

const admin=portable?portableEnv:await prepareLegacyDatabase();
const migration=spawnSync(process.execPath,['node_modules/tsx/dist/cli.mjs','src/migrate-test-database.ts'],{env:admin,stdio:'inherit'});
if(migration.error)throw Error('Could not start the local database migration',{cause:migration.error});
if(migration.status!==0)throw Error('Local database migration failed (see migration output above)');
if(!portable){
 const db=new pg.Client({host:admin.PGHOST,port:Number(admin.PGPORT),user:admin.PGUSER,password:admin.PGPASSWORD,database:admin.PGDATABASE});
 await db.connect();
 try{
  await db.query('GRANT CREATE ON DATABASE '+database+' TO twillby_app');
  await db.query('GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO twillby_app');
  await db.query('GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO twillby_app');
 }finally{await db.end();}
}
const databaseEnv=portable?portableEnv:{...admin,PGUSER:'twillby_app',PGPASSWORD:'uiqual-app-local'};
const env={...databaseEnv,TWILLBY_TEST_DISABLE_AUTH_RATE_LIMIT:'1',
 TWILLBY_PORTABLE_REVIEW:portable?'1':'0',TWILLBY_LOCAL_PRODUCT_FIXTURE:'1',
 TWILLBY_FRONTEND_REVIEW:frontend?'1':'0',REAL_API_INFO:info};
const child=spawn(process.execPath,['test/real-api-local.mjs'],{env,stdio:['ignore','ignore','inherit']});
const stopped=new Promise(resolve=>child.once('exit',resolve));
const shutdown=()=>child.kill();
process.on('SIGINT',shutdown);
process.on('SIGTERM',shutdown);
try{
 const runtime=await Promise.race([
  stopped.then(code=>{throw Error('Local API exited during startup with status '+code);}),
  (async()=>{
   for(let attempt=0;attempt<100;attempt++){
    try{return JSON.parse(readFileSync(info,'utf8'));}catch{}
    await new Promise(resolve=>setTimeout(resolve,250));
   }
   throw Error('Local API did not become ready');
  })()
 ]);
 await seedProductReview(runtime);
 if(portable && process.argv.includes('--smoke')){
  shutdown();
  await stopped;
  process.exitCode=0;
 } else {
  process.exitCode=(await stopped)??0;
 }
}catch(error){
 shutdown();
 throw error;
}
