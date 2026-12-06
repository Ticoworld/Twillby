import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {providerTestDatabaseAllowed} from './migrate-provider-test-database.js';

test('provider migration only accepts its exact loopback disposable database',()=>{
 const base={TWILLBY_TEST_DATABASE:'1',NODE_ENV:'test',PGDATABASE:'twillby_provider_test',PGHOST:'127.0.0.1',PGPORT:'55433'};
 assert.equal(providerTestDatabaseAllowed(base),true);
 assert.equal(providerTestDatabaseAllowed({...base,PGDATABASE:'twillby_integration_provider_test'}),true);
 const changes={TWILLBY_TEST_DATABASE:'0',PGDATABASE:'twillby_provider',PGHOST:'0.0.0.0',PGPORT:'55432',NODE_ENV:'production'};
 for(const [key,value] of Object.entries(changes)){
  const changed={...base,[key]:value};
  assert.equal(providerTestDatabaseAllowed(changed),false,key);
 }
});
