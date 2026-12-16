export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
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
