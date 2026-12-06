import {createHash} from 'node:crypto';

/** Require an explicit test segment so names like "latest" cannot pass by substring. */
export function isDisposableTestDatabaseName(name:unknown):name is string {
  return typeof name==='string'&&/(^|[_-])test([_-]|$)/i.test(name);
}

/** Stable non-secret identity shared by the harness and the loopback app server. */
export function testDatabaseFingerprint(name:string,address:string,port:number|string|null):string {
  return createHash('sha256').update([name,address,String(port)].join('|')).digest('hex');
}
