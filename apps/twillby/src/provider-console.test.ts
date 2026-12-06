import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Script} from 'node:vm';
import {providerConsole} from './provider-console.js';
test('provider console inline script parses after HTML serialization',()=>{
 const script=providerConsole.match(/<script>([\s\S]*)<\/script>/)?.[1];
 assert.ok(script);assert.doesNotThrow(()=>new Script(script));
});
