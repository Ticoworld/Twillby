import test from 'node:test';
import assert from 'node:assert/strict';
import {ONLINE_WINDOW_MS,isOnline,markSeen} from './presence.js';

test('an expert counts as online only while their app has checked in within the last minute',()=>{
 const id='presence-'+Math.random();
 assert.equal(isOnline(id,1_000),false);
 markSeen(id,1_000);
 assert.equal(isOnline(id,1_000+ONLINE_WINDOW_MS-1),true);
 assert.equal(isOnline(id,1_000+ONLINE_WINDOW_MS),false);
});
