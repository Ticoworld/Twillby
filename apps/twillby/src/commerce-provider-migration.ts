import type {Pool} from 'pg';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {isDisposableTestDatabaseName} from './test-database-guard.js';
import {matchesAppliedMigration} from './migrate-test-database.js';

export async function migrateCommerceProvider(pool:Pool,{allowLocalLineEndings=false}={}){
 const client=await pool.connect();try{
  const name=(await client.query('SELECT current_database() AS name')).rows[0].name;if(!isDisposableTestDatabaseName(name))throw Error('Explicit test provider database required');
  await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(171969992,17)');
  await client.query('CREATE TABLE IF NOT EXISTS commerce_provider_migrations(name text PRIMARY KEY,sha256 text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())');
  const source=await readFile(new URL('../sql/commerce_provider_001.sql',import.meta.url),'utf8'),checksum=createHash('sha256').update(source).digest('hex');
  const previous=(await client.query("SELECT sha256 FROM commerce_provider_migrations WHERE name='commerce_provider_001.sql'")).rows[0];
  if(previous){if(previous.sha256!==checksum)throw Error('Applied provider schema checksum changed');}
  else{await client.query(source);await client.query("INSERT INTO commerce_provider_migrations(name,sha256) VALUES('commerce_provider_001.sql',$1)",[checksum]);}
  for(const name of ['commerce_provider_002.sql','commerce_provider_003.sql','commerce_provider_004.sql']){
   const additional=await readFile(new URL('../sql/'+name,import.meta.url),'utf8'),extraHash=createHash('sha256').update(additional).digest('hex');
   const extra=(await client.query('SELECT sha256 FROM commerce_provider_migrations WHERE name=$1',[name])).rows[0];
   if(extra){if(extra.sha256!==extraHash&&!(allowLocalLineEndings&&matchesAppliedMigration(name,additional,extra.sha256)))throw Error('Applied provider schema checksum changed: '+name);}
   else{await client.query(additional);await client.query('INSERT INTO commerce_provider_migrations(name,sha256) VALUES($1,$2)',[name,extraHash]);}
  }
  await client.query('COMMIT');return {applied:!previous,checksum};
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
