/**
 * Which experts are available right now. The app checks in every 20 s only while the expert is accepting requests and
 * has touched Twillby in the last 5 minutes; otherwise it reports away. Background polling no longer counts. Kept in memory on purpose:
 * it is a hint for customers choosing an expert, never a promise, and after a restart it refills within seconds.
 */
const seen=new Map<string,number>();
export const ONLINE_WINDOW_MS=60_000;
export function markSeen(user:string,now=Date.now()){seen.set(user,now);}
export function markAway(user:string){seen.delete(user);}
export function isOnline(user:string,now=Date.now()){const at=seen.get(user);return at!==undefined&&now-at<ONLINE_WINDOW_MS;}
