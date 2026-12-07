// Disposable local browser store; no Fiber identity, channel or payment.
import {chromium} from 'playwright-core';import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{const page=await browser.newPage();await page.goto('http://127.0.0.1:8767/');const initial=await page.evaluate(async()=>{
 const idb=await import('/js/idb.js'),name='twillby-wallet-v2-test-'+crypto.randomUUID(),phrase='disposable phrase '+crypto.randomUUID(),value='private-test-value-'+crypto.randomUUID();
 await idb.unlockEncryptedStore(name,phrase);await idb.openDatabase(name);if(await idb.entryCount(name)!==0)throw Error('Metadata entered signer namespace');
 if(!await idb.insertIfAbsent(name,'key',value)||await idb.insertIfAbsent(name,'key','substitution'))throw Error('Insert protection failed');
 const raw=await new Promise((resolve,reject)=>{const q=indexedDB.open(name,2);q.onsuccess=()=>{const r=q.result.transaction('kv','readonly').objectStore('kv').get('key');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);};});
 if(JSON.stringify(raw).includes(value)||raw.version!==2)throw Error('Plaintext persisted');
 const swapped=await Promise.all([idb.compareAndSwap(name,'key',value,'a'),idb.compareAndSwap(name,'key',value,'b')]);if(swapped.filter(Boolean).length!==1)throw Error('Concurrent CAS lost protection');const final=await idb.getValue(name,'key');
 if(await idb.compareAndSwap(name,'key',value,'stale'))throw Error('Stale state accepted');
 idb.lockEncryptedStore(name);let locked=false,wrong=false;try{await idb.getValue(name,'key');}catch{locked=true;}try{await idb.unlockEncryptedStore(name,'incorrect phrase of sufficient length');}catch{wrong=true;}if(!locked||!wrong)throw Error('Locked state disclosed');
 await idb.unlockEncryptedStore(name,phrase);if(await idb.getValue(name,'key')!==final)throw Error('Wrong unlock modified state');
 return {name,phrase,final};
 });await page.reload();const resumed=await page.evaluate(async({name,phrase,final})=>{const idb=await import('/js/idb.js');let locked=false;try{await idb.getValue(name,'key');}catch{locked=true;}if(!locked)throw Error('Reload retained live key');await idb.unlockEncryptedStore(name,phrase);if(await idb.getValue(name,'key')!==final)throw Error('Persistence differs');return true;},initial);assert.ok(resumed);
 console.log(JSON.stringify({localEncryptedStore:true,atRestEncryption:true,concurrentCas:true,staleCasRejected:true,wrongUnlockRejected:true,reloadPersistence:true,paymentDispatched:false,rollbackRecoveryQualified:false}));
}finally{await browser.close();}
