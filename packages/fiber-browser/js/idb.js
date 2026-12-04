const stores = new Map();
const lockReleases = new Map();
let nextLockId = 1;

function database(name) {
  const cached = stores.get(name);
  if (cached) return Promise.resolve(cached);
  if (!globalThis.indexedDB) throw new Error("IndexedDB is unavailable");
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore("kv");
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
  await database(name);
}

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

export async function getValue(name, key) {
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

export async function insertIfAbsent(name, key, value) {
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
    if (actual === normalizedExpected) {
      tx.objectStore("kv").put(replacement, key);
      swapped = true;
    }
  };
  await done;
  return swapped;
}

export async function putValue(name, key, value) {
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
