import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {configuredDatabaseName,unwrapMigrationTransaction} from './migrate-test-database.js';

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
