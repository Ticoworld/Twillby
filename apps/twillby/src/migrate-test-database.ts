import {createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import pg,{type Pool} from 'pg';
import {isDisposableTestDatabaseName} from './test-database-guard.js';

const migrationName=/^\d{3}_[a-z0-9_]+\.sql$/i;
const historicalLineEndings=new Set([
  '006_better_auth.sql','007_tasks_and_member_rewards.sql','008_auth_legacy_account_ids.sql',
  '009_reward_payout_safety.sql','024_treasury_enrollment.sql','025_provider_enrollment.sql',
  '026_digital_resources.sql','027_enrollment_bindings.sql','028_browser_owner_approval.sql',
  '029_browser_wallet_enrollment.sql','030_browser_product_admission.sql',
  '031_browser_wallet_provisioning.sql','032_browser_opening_reconciliation.sql',
  '033_browser_opening_response_recovery.sql','034_browser_wallet_generations.sql',
  '035_abandoned_browser_opening.sql',
  'commerce_provider_002.sql','commerce_provider_003.sql',
]);
const sha256=(source:string)=>createHash('sha256').update(source).digest('hex');

export function matchesAppliedMigration(name:string,source:string,stored:string):boolean {
  if(sha256(source)===stored)return true;
  const lf=source.replace(/\r\n/g,'\n');
  if(historicalLineEndings.has(name))return [lf,lf.replace(/\n/g,'\r\n')].some(bytes=>sha256(bytes)===stored);
  // These files were applied with LF statements and a CRLF at EOF.
  const mixed=sha256(lf.replace(/\n$/,'\r\n'));
  if(name==='003_fees.sql')return [
    '06cbb93b10d1bd67e92f4eed7d1adc561117af22a9a4ca373b4a33b9fb0d527c',
    '1e0ecb6a82a7417602254bcc4e949f1090b3a66eb31d242bc6a812d8140acba6',
  ].includes(stored)&&[mixed,sha256(lf.replace(/\n/g,'\r\n'))].includes(stored);
  if(name==='042_sponsored_sessions.sql')return stored==='51866c50513619944e4cdcf63eac09686468d2b8315cbb99c5fabbf1e58ae8b5'
    && mixed===stored;
  return name==='041_testnet_funding_grants.sql'
    && stored==='2f5e7547e9a1b6a815f4f25c9532335c1caf632f4bb4706ecba516899aa07ad6'
    && mixed===stored;
}

export function unwrapMigrationTransaction(sql:string):string {
  const lines=sql.trim().split(/\r?\n/);
  let first=0,last=lines.length-1;
  while(first<lines.length&&(!lines[first].trim()||lines[first].trim().startsWith('--')))first++;
  while(last>=0&&!lines[last].trim())last--;
  const begins=/^BEGIN\s*;$/i.test(lines[first]?.trim()??'');
  const commits=/^COMMIT\s*;$/i.test(lines[last]?.trim()??'');
  if(begins!==commits)throw new Error('Migration transaction wrapper is incomplete');
  if(begins){lines.splice(last,1);lines.splice(first,1);}
  return lines.join('\n').trim();
}

export function configuredDatabaseName(env:NodeJS.ProcessEnv):string {
  try {
    if(env.DATABASE_URL)return decodeURIComponent(new URL(env.DATABASE_URL).pathname.replace(/^\/+/,''));
    return env.PGDATABASE??'';
  } catch {
    return '';
  }
}

export async function applyTestMigrations(pool:Pool,databaseName:string,directory:string):Promise<{applied:string[];alreadyApplied:string[]}> {
  if(!isDisposableTestDatabaseName(databaseName))throw new Error('A disposable test database is required');
  const files=(await readdir(directory)).filter((name)=>migrationName.test(name)).sort();
  if(!files.length)throw new Error('No product migrations were found');
  const client=await pool.connect();
  const applied:string[]=[],alreadyApplied:string[]=[];
  let lockHeld=false;
  try {
    const target=await client.query<{name:string}>('SELECT current_database() AS name');
    if(target.rows[0]?.name!==databaseName)throw new Error('Configured and connected database names differ');
    await client.query('SELECT pg_advisory_lock(171969992,1)');
    lockHeld=true;
    await client.query(`CREATE TABLE IF NOT EXISTS twillby_schema_migrations (
      name text PRIMARY KEY,
      sha256 char(64) NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);

    for(const name of files){
      const raw=await readFile(join(directory,name),'utf8');
      const checksum=sha256(raw);
      const previous=await client.query<{sha256:string}>('SELECT sha256 FROM twillby_schema_migrations WHERE name=$1',[name]);
      if(previous.rowCount){
        if(!matchesAppliedMigration(name,raw,previous.rows[0].sha256.trim()))throw new Error(`Applied migration checksum changed: ${name}`);
        alreadyApplied.push(name);
        continue;
      }

      await client.query('BEGIN');
      try {
        await client.query(unwrapMigrationTransaction(raw));
        await client.query('INSERT INTO twillby_schema_migrations(name,sha256) VALUES($1,$2)',[name,checksum]);
        await client.query('COMMIT');
        applied.push(name);
      } catch {
        await client.query('ROLLBACK');
        throw new Error(`Migration failed and was rolled back: ${name}`);
      }
    }
    return {applied,alreadyApplied};
  } finally {
    if(lockHeld)try{await client.query('SELECT pg_advisory_unlock(171969992,1)');}catch{}
    client.release();
  }
}

async function main(){
  if(process.env.TWILLBY_TEST_DATABASE!=='1'||process.env.NODE_ENV==='production'){
    console.error('Refusing migrations: explicitly opt into a non-production test database first.');
    process.exitCode=2;
    return;
  }
  const databaseName=configuredDatabaseName(process.env);
  if(!isDisposableTestDatabaseName(databaseName)){
    console.error('Refusing migrations: the configured database name must contain a delimited test segment.');
    process.exitCode=2;
    return;
  }

  const pool=process.env.DATABASE_URL?new pg.Pool({connectionString:process.env.DATABASE_URL}):new pg.Pool();
  try {
    const directory=resolve(dirname(fileURLToPath(import.meta.url)),'../sql');
    const result=await applyTestMigrations(pool,databaseName,directory);
    console.log(JSON.stringify({database:databaseName,applied:result.applied,alreadyApplied:result.alreadyApplied}));
  } catch(error) {
    console.error(error instanceof Error&&/^(Migration failed and was rolled back|Applied migration checksum changed):/.test(error.message)
      ?error.message:'Migration stopped; database connection details are suppressed.');
    process.exitCode=1;
  } finally {
    await pool.end().catch(()=>undefined);
  }
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)void main();
