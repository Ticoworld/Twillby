import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {configuredDatabaseName,matchesAppliedMigration,unwrapMigrationTransaction} from './migrate-test-database.js';

test('retained fee checksum matches only the reconstructed historical bytes',async()=>{
  const raw=await readFile(new URL('../sql/003_fees.sql',import.meta.url),'utf8');
  const retained='06cbb93b10d1bd67e92f4eed7d1adc561117af22a9a4ca373b4a33b9fb0d527c';
  assert.equal(matchesAppliedMigration('003_fees.sql',raw,retained),true);
  assert.equal(matchesAppliedMigration('003_fees.sql',raw.replace('DEFAULT 0','DEFAULT 1'),retained),false);
  assert.equal(matchesAppliedMigration('036_customer_activation.sql',raw,retained),false);
});

test('line ending compatibility is limited to reviewed historical files',()=>{
  const text='SELECT 1;\n';
  const crlf=createHash('sha256').update('SELECT 1;\r\n').digest('hex');
  assert.equal(matchesAppliedMigration('006_better_auth.sql',text,crlf),true);
  assert.equal(matchesAppliedMigration('006_better_auth.sql','SELECT 2;\n',crlf),false);
  assert.equal(matchesAppliedMigration('036_customer_activation.sql',text,crlf),false);
});

test('migration transaction wrapper is stripped for the runner-owned transaction',()=>{
  assert.equal(unwrapMigrationTransaction('\nBEGIN;\nCREATE TABLE sample(id int);\nCOMMIT;\n'),'CREATE TABLE sample(id int);');
  assert.equal(unwrapMigrationTransaction('-- migration note\n\nBEGIN;\nCREATE TABLE sample(id int);\nCOMMIT;'),'-- migration note\n\nCREATE TABLE sample(id int);');
  assert.equal(unwrapMigrationTransaction('-- migration without a wrapper\nCREATE TABLE sample(id int);'),'-- migration without a wrapper\nCREATE TABLE sample(id int);');
  assert.throws(()=>unwrapMigrationTransaction('BEGIN;\nCREATE TABLE sample(id int);'),/incomplete/);
});

test('every product migration has a valid transaction wrapper for atomic application',async()=>{
  const directory=join(dirname(fileURLToPath(import.meta.url)),'../sql');
  const files=(await readdir(directory)).filter((name)=>/^\d{3}_[a-z0-9_]+\.sql$/i.test(name));
  assert.ok(files.length>=7);
  for(const name of files){const sql=await readFile(join(directory,name),'utf8');assert.doesNotThrow(()=>unwrapMigrationTransaction(sql),name);}
});

test('configured database name is extracted without exposing URL credentials',()=>{
  assert.equal(configuredDatabaseName({DATABASE_URL:'postgres://user:private-value@127.0.0.1:5432/twillby_test'}),'twillby_test');
  assert.equal(configuredDatabaseName({PGDATABASE:'twillby_test'}),'twillby_test');
  assert.equal(configuredDatabaseName({DATABASE_URL:'not-a-url',PGDATABASE:'twillby_test'}),'');
});
