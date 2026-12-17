/**
 * Who has Twillby open right now. Every signed-in request marks its user as seen; the app polls at least every few
 * seconds while open, so "seen in the last minute" means the person has Twillby open. Kept in memory on purpose:
 * it is a hint for customers choosing an expert, never a promise, and after a restart it refills within seconds.
 */
const seen=new Map<string,number>();
export const ONLINE_WINDOW_MS=60_000;
export function markSeen(user:string,now=Date.now()){seen.set(user,now);}
export function isOnline(user:string,now=Date.now()){const at=seen.get(user);return at!==undefined&&now-at<ONLINE_WINDOW_MS;}
