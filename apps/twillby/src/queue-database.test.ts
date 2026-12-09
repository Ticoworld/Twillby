import assert from 'node:assert/strict';
import test from 'node:test';
import type {Pool} from 'pg';
import {queueDatabase} from './queue-database.js';

test('queue adapter returns the data result from a wrapped maintenance query',async()=>{
 const maintenanceRows=[{name:'twillby-commercial-reconciliation',queuedCount:0}];
 const lockRows=[{pg_advisory_xact_lock:''}];
 let queries=0;
 const connection={query:async()=>{
  queries++;
  const command={fields:[],rows:[]};
  const data={fields:[{name:'name'}],rows:maintenanceRows};
  return queries===1?[command,{fields:[{name:'pg_advisory_xact_lock'}],rows:lockRows},data,command]:data;
 }} as unknown as Pick<Pool,'query'>;
 const adapter=queueDatabase(connection);
 assert.deepEqual(await adapter.executeSql('BEGIN; SELECT pg_advisory_xact_lock(1); UPDATE queue RETURNING name; COMMIT;'),
  {rows:[...lockRows,...maintenanceRows]});
 assert.deepEqual(await adapter.executeSql('SELECT name FROM queue'),{rows:maintenanceRows});
});
