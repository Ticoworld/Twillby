// Adds isolated economy qualification state; never resets or migrates retained DBs.
import pg from 'pg';
const env=process.env;
if(env.TWILLBY_TEST_DATABASE!=='1'||env.NODE_ENV==='production'||env.PGHOST!=='127.0.0.1'||env.PGPORT!=='55433'||env.PGDATABASE!=='postgres'||env.PGUSER!=='twillby_test_admin')throw Error('Dedicated test cluster required');
const pool=new pg.Pool({max:1});
try{
 const expected=['twillby_economy_test','twillby_economy_provider_test','twillby_economy_provider_a_test','twillby_economy_member_test'];
 const created=[],preserved=[];
 for(const name of expected){
  const current=await pool.query('SELECT pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname=$1',[name]);
  if(current.rowCount){if(current.rows[0].owner!=='twillby_app')throw Error('Unexpected database owner');preserved.push(name);continue;}
  // Names are fixed literals above, never user input.
  await pool.query(`CREATE DATABASE ${name} OWNER twillby_app`);created.push(name);
 }
 console.log(JSON.stringify({created,preserved,retainedQualificationChanged:false}));
}finally{await pool.end();}
