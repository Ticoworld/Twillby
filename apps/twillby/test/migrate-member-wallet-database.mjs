import pg from 'pg';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
if(process.env.TWILLBY_TEST_DATABASE!=='1'||process.env.NODE_ENV==='production'||process.env.PGDATABASE!=='twillby_economy_member_test'||process.env.PGHOST!=='127.0.0.1'||process.env.PGPORT!=='55433')throw Error('Dedicated member wallet database required');
const pool=new pg.Pool();
try{
 await pool.query('CREATE TABLE IF NOT EXISTS external_wallet_migrations(name text PRIMARY KEY,sha256 text NOT NULL)');
 for(const name of ['001','002']){
  const sql=readFileSync('sql/member_wallet_'+name+'.sql','utf8'),hash=createHash('sha256').update(sql).digest('hex');
  const prior=await pool.query('SELECT sha256 FROM external_wallet_migrations WHERE name=$1',[name]);
  if(prior.rowCount){if(prior.rows[0].sha256!==hash)throw Error('Member wallet migration checksum changed');}
  else{await pool.query('BEGIN');try{await pool.query(sql);await pool.query('INSERT INTO external_wallet_migrations VALUES($1,$2)',[name,hash]);await pool.query('COMMIT');}catch(error){await pool.query('ROLLBACK');throw error;}}
 }
 console.log(JSON.stringify({memberWalletMigration:'verified-through-002'}));
}finally{await pool.end();}
