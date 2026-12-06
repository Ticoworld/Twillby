// Adds isolated databases for automated integration suites; never resets existing roles or databases.
import pg from 'pg';
const env=process.env;
if(env.TWILLBY_TEST_DATABASE!=='1'||env.NODE_ENV==='production'||env.PGHOST!=='127.0.0.1'||env.PGPORT!=='55433'||env.PGDATABASE!=='postgres'||env.PGUSER!=='twillby_test_admin'||!env.PGPASSWORD){
 console.error('Refusing integration database setup outside the dedicated loopback test cluster.');process.exit(2);
}
const pool=new pg.Pool({max:1});
try{
 const role=await pool.query("SELECT rolcreatedb,rolsuper,rolcanlogin FROM pg_roles WHERE rolname='twillby_app'");
 if(!role.rowCount||role.rows[0].rolcreatedb||role.rows[0].rolsuper||!role.rows[0].rolcanlogin)throw Error('Expected restricted test application role was not found');
 const names=['twillby_integration_test','twillby_integration_provider_test'];
 const existing=await pool.query('SELECT datname FROM pg_database WHERE datname=ANY($1::text[])',[names]);
 if(existing.rowCount)throw Error('Integration databases already exist; preserving them');
 await pool.query('CREATE DATABASE twillby_integration_test OWNER twillby_app');
 await pool.query('CREATE DATABASE twillby_integration_provider_test OWNER twillby_app');
 console.log(JSON.stringify({created:names,owner:'twillby_app'}));
}catch(error){console.error(JSON.stringify({error:'Integration database setup stopped; details are suppressed.',code:error&&typeof error==='object'&&'code'in error?String(error.code):'guard'}));process.exitCode=1;}
finally{await pool.end();}
