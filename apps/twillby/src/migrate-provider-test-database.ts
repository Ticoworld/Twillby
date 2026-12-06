import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import pg,{type Pool} from 'pg';

export function providerTestDatabaseAllowed(env:NodeJS.ProcessEnv):boolean {
  return env.TWILLBY_TEST_DATABASE==='1'&&env.NODE_ENV!=='production'&&
    ['twillby_provider_test','twillby_integration_provider_test','twillby_economy_provider_test','twillby_economy_provider_a_test'].includes(env.PGDATABASE??'')&&env.PGHOST==='127.0.0.1'&&env.PGPORT==='55433';
}

export async function applyProviderTestMigration(pool:Pool,directory:string):Promise<{applied:boolean;sha256:string}> {
  const client=await pool.connect();let locked=false;
  try {
    const current=await client.query<{name:string}>('SELECT current_database() AS name');
    if(!['twillby_provider_test','twillby_integration_provider_test','twillby_economy_provider_test','twillby_economy_provider_a_test'].includes(current.rows[0]?.name??''))throw new Error('Connected to an unexpected provider database');
    await client.query('SELECT pg_advisory_lock(171969992,2)');locked=true;
    await client.query(`CREATE TABLE IF NOT EXISTS twillby_provider_schema_migrations(
      name text PRIMARY KEY,sha256 char(64) NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())`);
    const name='provider_001.sql',sql=await readFile(resolve(directory,name),'utf8');
    const sha256=createHash('sha256').update(sql).digest('hex');
    const prior=await client.query<{sha256:string}>('SELECT sha256 FROM twillby_provider_schema_migrations WHERE name=$1',[name]);
    if(prior.rowCount){if(prior.rows[0].sha256.trim()!==sha256)throw new Error('Applied provider migration checksum changed');return {applied:false,sha256};}
    await client.query('BEGIN');
    try {await client.query(sql);await client.query('INSERT INTO twillby_provider_schema_migrations(name,sha256) VALUES($1,$2)',[name,sha256]);await client.query('COMMIT');}
    catch {await client.query('ROLLBACK');throw new Error('Provider migration failed and was rolled back');}
    return {applied:true,sha256};
  } finally {if(locked)try{await client.query('SELECT pg_advisory_unlock(171969992,2)');}catch{}client.release();}
}

async function main(){
  if(!providerTestDatabaseAllowed(process.env)){console.error('Refusing provider migration outside the dedicated loopback test database.');process.exitCode=2;return;}
  const pool=new pg.Pool();
  try {const directory=resolve(dirname(fileURLToPath(import.meta.url)),'../sql');console.log(JSON.stringify(await applyProviderTestMigration(pool,directory)));}
  catch(error){console.error(error instanceof Error&&error.message==='Provider migration failed and was rolled back'?error.message:'Provider migration stopped; database connection details are suppressed.');process.exitCode=1;}
  finally {await pool.end().catch(()=>undefined);}
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)void main();
