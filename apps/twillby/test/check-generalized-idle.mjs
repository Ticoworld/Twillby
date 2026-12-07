import pg from 'pg';import assert from 'node:assert/strict';
if(process.env.PGUSER!=='twillby_test_admin'||process.env.PGPORT!=='55433')throw Error('Private operator preflight required');
for(const database of ['twillby_economy_test','twillby_owner_authority_test']){const pool=new pg.Pool({database});try{for(const a of (await pool.query('SELECT id FROM physical_treasury_accounts')).rows)assert.equal((await pool.query('SELECT held::text AS held FROM physical_budget_totals($1)',[a.id])).rows[0].held,'0');console.log(JSON.stringify({database,liabilities:'0'}));}finally{await pool.end();}}
