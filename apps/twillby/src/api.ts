// Identical reads made at the same moment share one request, and the first screen's reads can start while the app code
// is still loading. Each prefetched answer is used once, within 10 s, so polling still gets fresh data.
const inflight = new Map<string, Promise<unknown>>(), early = new Map<string, Promise<unknown>>();
export function prefetch(paths: string[]) {
  for (const p of paths) { const r = request(p); r.catch(() => undefined); early.set(p, r); setTimeout(() => { if (early.get(p) === r) early.delete(p); }, 10_000); }
}
export function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  if (method !== 'GET' || body !== undefined) return request<T>(path, method, body);
  const e = early.get(path); if (e) { early.delete(path); return e as Promise<T>; }
  const f = inflight.get(path); if (f) return f as Promise<T>;
  const r = request<T>(path).finally(() => inflight.delete(path)); inflight.set(path, r); return r;
}
async function request<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch('/api' + path, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  // A route that is switched off answers in plain text; the person still needs a sentence, not a parser error.
  const data = await response.json().catch(() => undefined);
  if (!response.ok || data === undefined) throw Object.assign(new Error(data?.message || data?.error
    || (response.status === 404 && path === '/auth/sign-up/email' ? 'New accounts are closed on this site.' : 'Request failed')), {status: response.status});
  return data as T;
}
