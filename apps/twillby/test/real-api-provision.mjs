// Creates an isolated PostgreSQL pair for exercising the real API with the UI (loopback only, own cluster).
import pg from 'pg';
if(process.env.PGHOST!=='127.0.0.1'||process.env.TWILLBY_TEST_DATABASE!=='1'||process.env.PGDATABASE!=='postgres')throw Error('Refusing: loopback test cluster only');
const admin=new pg.Pool({max:1});
const app=process.env.TWILLBY_APP_PASSWORD;
if(!app)throw Error('TWILLBY_APP_PASSWORD required');
await admin.query(`CREATE ROLE twillby_app LOGIN PASSWORD '${app.replace(/'/g,"''")}'`).catch(e=>{if(e.code!=='42710')throw e;});
for(const name of ['twillby_activation_test','twillby_activation_provider_test'])
 if(!(await admin.query('SELECT 1 FROM pg_database WHERE datname=$1',[name])).rowCount)await admin.query(`CREATE DATABASE ${name} OWNER twillby_app`);
console.log('ready');await admin.end();
