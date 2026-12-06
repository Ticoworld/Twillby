// Creates only the named roles/databases inside the separately initialized local test cluster.
import pg from 'pg';
const env=process.env;
if(env.TWILLBY_TEST_DATABASE!=='1'||env.NODE_ENV==='production'||env.PGHOST!=='127.0.0.1'||env.PGPORT!=='55433'||env.PGDATABASE!=='postgres'||env.PGUSER!=='twillby_test_admin'||!env.PGPASSWORD||!env.TWILLBY_TEST_APP_PASSWORD){
 console.error('Refusing database bootstrap outside the explicitly configured isolated PostgreSQL cluster.');process.exit(2);
}
const pool=new pg.Pool({max:1});
let stage='inspect existing test database names';
try{
 const [dbs,roles]=await Promise.all([pool.query("SELECT datname FROM pg_database WHERE datname=ANY($1::text[])",[['twillby_test','twillby_provider_test']]),pool.query("SELECT rolname FROM pg_roles WHERE rolname='twillby_app'")]);
 if(dbs.rowCount||roles.rowCount)throw Error('A target role or database already exists; preserving existing state');
 stage='create restricted application role';
 const role=(await pool.query("SELECT format('CREATE ROLE twillby_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT PASSWORD %L', $1::text) AS ddl",[env.TWILLBY_TEST_APP_PASSWORD])).rows[0].ddl;
 await pool.query(role);
 stage='create product test database';
 await pool.query('CREATE DATABASE twillby_test OWNER twillby_app');
 stage='create provider test database';
 await pool.query('CREATE DATABASE twillby_provider_test OWNER twillby_app');
 console.log(JSON.stringify({createdRole:'twillby_app',databases:['twillby_test','twillby_provider_test'],superuserApplicationRole:false}));
}catch(error){const code=error&&typeof error==='object'&&'code'in error?String(error.code):'non-postgres';console.error(JSON.stringify({error:'Database bootstrap failed; details are suppressed.',stage,code}));process.exitCode=1;}
finally{await pool.end();}
