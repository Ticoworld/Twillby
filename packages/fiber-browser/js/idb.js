const stores = new Map();
const encryptionKeys = new Map();
const encryptedName=name=>name.startsWith('twillby-wallet-v2-');
const utf8=new TextEncoder();
const b64=bytes=>{let text='';for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(text);};
const unb64=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
function storeKey(name){const key=encryptionKeys.get(name);if(!key)throw Error('Unlock the encrypted signer store first');return key;}
async function encode(name,key,value){if(!encryptedName(name))return value;const iv=crypto.getRandomValues(new Uint8Array(12)),plain=utf8.encode(value);try{return {version:2,iv:b64(iv),ciphertext:b64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf8.encode(name+'\0'+key)},storeKey(name),plain)))};}finally{plain.fill(0);}}
async function decode(name,key,value){if(value==null)return null;if(!encryptedName(name))return value;if(value.version!==2)throw Error('Unencrypted signer state rejected');const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(value.iv),additionalData:utf8.encode(name+'\0'+key)},storeKey(name),unb64(value.ciphertext));try{return new TextDecoder().decode(plain);}finally{new Uint8Array(plain).fill(0);}}
const lockReleases = new Map();
let nextLockId = 1;

function database(name) {
  const cached = stores.get(name);
  if (cached) return Promise.resolve(cached);
  if (!globalThis.indexedDB) throw new Error("IndexedDB is unavailable");
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, encryptedName(name)?2:1);
    request.onupgradeneeded = () => {if(!request.result.objectStoreNames.contains('kv'))request.result.createObjectStore("kv");if(encryptedName(name)&&!request.result.objectStoreNames.contains('metadata'))request.result.createObjectStore('metadata');};
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
    request.onsuccess = () => {
      stores.set(name, request.result);
      resolve(request.result);
    };
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
  });
}

function writeTransaction(db) {
  // Signer-state writes require strict durability; unsupported browsers fail closed.
  return db.transaction("kv", "readwrite", { durability: "strict" });
}

export async function openDatabase(name) {
  if(encryptedName(name))storeKey(name);
  await database(name);
}

/** New wallet stores only. Existing qualification/native stores are never migrated
 * or overwritten. Encryption protects at-rest bytes, not a compromised live origin
 * or restored stale snapshots; Web Locks and SDK CAS remain separate safeguards. */
export async function unlockEncryptedStore(name,passphrase){
 if(!encryptedName(name)||typeof passphrase!=='string'||passphrase.length<12)throw Error('New encrypted wallet namespace and unlock phrase required');
 if(!navigator.locks?.request)throw Error('Web Locks required');
 await navigator.locks.request('twillby:store-encryption:'+name,{mode:'exclusive'},async()=>{
  const db=await database(name),read=db.transaction('metadata','readonly'),done=transactionDone(read),header=await new Promise((resolve,reject)=>{const q=read.objectStore('metadata').get('encryption');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});await done;
  if(!header&&await entryCount(name)!==0)throw Error('Existing signer state has no encryption descriptor; refuse reinitialization');
  const salt=header?unb64(header.salt):crypto.getRandomValues(new Uint8Array(16));
  const source=await crypto.subtle.importKey('raw',utf8.encode(passphrase),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'},source,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  // Set only while checking the authenticated descriptor. Wrong unlock drops key.
  encryptionKeys.set(name,key);
  try{if(header){if(header.version!==2||await decode(name,'encryption-check',header.check)!=='twillby-encrypted-signer-v2')throw Error('Signer store unlock rejected');}
   else{const check=await encode(name,'encryption-check','twillby-encrypted-signer-v2'),tx=db.transaction('metadata','readwrite',{durability:'strict'}),saved=transactionDone(tx);tx.objectStore('metadata').add({version:2,salt:b64(salt),check},'encryption');await saved;}
  }catch(error){encryptionKeys.delete(name);throw error;}
 });
}
export function lockEncryptedStore(name){encryptionKeys.delete(name);}

export async function entryCount(name) {
  const db = await database(name);
  const tx = db.transaction("kv", "readonly");
  const done = transactionDone(tx);
  const count = await new Promise((resolve, reject) => {
    const request = tx.objectStore("kv").count();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB count failed"));
  });
  await done;
  return count;
}

async function rawValue(name, key) {
  const db = await database(name);
  const tx = db.transaction("kv", "readonly");
  const done = transactionDone(tx);
  const value = await new Promise((resolve, reject) => {
    const request = tx.objectStore("kv").get(key);
    request.onsuccess = () => resolve(request.result === undefined ? null : request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB read failed"));
  });
  await done;
  return value;
}
export async function getValue(name,key){return decode(name,key,await rawValue(name,key));}

export async function insertIfAbsent(name, key, value) {
  value=await encode(name,key,value);
  const db = await database(name);
  const tx = writeTransaction(db);
  const done = transactionDone(tx);
  let inserted = false;
  const request = tx.objectStore("kv").get(key);
  request.onsuccess = () => {
    if (request.result === undefined) {
      tx.objectStore("kv").add(value, key);
      inserted = true;
    }
  };
  await done;
  return inserted;
}

export async function compareAndSwap(name, key, expected, replacement) {
  let previous;
  if(encryptedName(name)){
    previous=await rawValue(name,key);
    if(await decode(name,key,previous)!==(expected==null?null:expected))return false;
    replacement=await encode(name,key,replacement);
  }
  const db = await database(name);
  const tx = writeTransaction(db);
  const done = transactionDone(tx);
  let swapped = false;
  // wasm-bindgen converts Rust Option::None to undefined, while this store maps
  // a missing IndexedDB value to null. Treat both as the same absent value.
  const normalizedExpected = expected == null ? null : expected;
  const request = tx.objectStore("kv").get(key);
  request.onsuccess = () => {
    const actual = request.result === undefined ? null : request.result;
    // Cryptography happens outside IDB transactions; compare the exact ciphertext
    // snapshot inside the strict write transaction to reject concurrent updates.
    if (encryptedName(name)?JSON.stringify(actual)===JSON.stringify(previous):actual === normalizedExpected) {
      tx.objectStore("kv").put(replacement, key);
      swapped = true;
    }
  };
  await done;
  return swapped;
}

export async function putValue(name, key, value) {
  value=await encode(name,key,value);
  const db = await database(name);
  const tx = writeTransaction(db);
  const done = transactionDone(tx);
  tx.objectStore("kv").put(value, key);
  await done;
}

export async function deleteValue(name, key) {
  const db = await database(name);
  const tx = writeTransaction(db);
  const done = transactionDone(tx);
  tx.objectStore("kv").delete(key);
  await done;
}

export async function acquireAccountLock(accountName) {
  if (!navigator.locks?.request) {
    throw new Error("Web Locks API is required; concurrent signer access is disabled");
  }
  let acquired;
  let failed;
  const ready = new Promise((resolve, reject) => {
    acquired = resolve;
    failed = reject;
  });
  navigator.locks
    .request(`twillby:signer:${accountName}`, { mode: "exclusive" }, async (lock) => {
      if (!lock) throw new Error("exclusive signer lock was not granted");
      const token = String(nextLockId++);
      let release;
      const held = new Promise((resolve) => { release = resolve; });
      lockReleases.set(token, release);
      acquired(token);
      await held;
      lockReleases.delete(token);
    })
    .catch(failed);
  return ready;
}

export function releaseAccountLock(token) {
  lockReleases.get(token)?.();
}
