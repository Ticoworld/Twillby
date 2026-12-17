import test from 'node:test';
import assert from 'node:assert/strict';
import {ONLINE_WINDOW_MS,isOnline,markAway,markSeen} from './presence.js';

test('an expert counts as online only while their app has checked in within the last minute',()=>{
 const id='presence-'+Math.random();
 assert.equal(isOnline(id,1_000),false);
 markSeen(id,1_000);
 assert.equal(isOnline(id,1_000+ONLINE_WINDOW_MS-1),true);
 assert.equal(isOnline(id,1_000+ONLINE_WINDOW_MS),false);
});

test('an expert who switches off or goes idle shows as away at once',()=>{
 const id='presence-'+Math.random();
 markSeen(id,1_000);
 assert.equal(isOnline(id,2_000),true);
 markAway(id);
 assert.equal(isOnline(id,2_000),false);
});
