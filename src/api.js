// apiRequest(path, {method, body}): JSON + Bearer token, readable errors, signs out on 401.
// In development Vite proxies /api to the Express server on http://localhost:3001; in production it is the same origin.
import { getToken, signOut, state } from './state.js';
import { navigate } from './router.js';

export async function apiRequest(path, { method = 'GET', body, signal } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`/api${path}`, {
      method, headers, signal,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new Error(navigator.onLine === false
      ? 'You are offline. Check your connection and try again.'
      : 'We could not reach the shop server. Please try again.');
  }

  const data = res.status === 204 ? null : await res.json().catch(() => null);

  if (res.status === 401 && token) {
    const wasOwner = state.user?.role === 'owner';
    signOut();
    if (wasOwner && location.pathname.startsWith('/dashboard') && location.pathname !== '/dashboard/login') {
      navigate('/dashboard/login?expired=1');
    }
  }

  if (!res.ok) {
    const err = new Error(data?.error || `Something went wrong (error ${res.status}). Please try again.`);
    err.status = res.status;
    err.code = data?.code;
    throw err;
  }
  return data;
}

/** Fire-and-forget event logging (never awaited, never throws). */
export function track(path, body) {
  try {
    fetch(`/api${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true,
    }).catch(() => {});
  } catch { /* ignore */ }
}
