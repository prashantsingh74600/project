export async function api(method, path, body) {
  const res = await fetch('/api' + path, {
    method, credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event('hms:unauthorized'));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}
export const get = (p) => api('GET', p);
export const post = (p, b = {}) => api('POST', p, b);
export const patch = (p, b) => api('PATCH', p, b);

export const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
// DB timestamps ("YYYY-MM-DD HH:MM:SS") are UTC; form values ("YYYY-MM-DDTHH:MM") are local. Show both in local time.
export function fmtDate(s) {
  if (!s) return '';
  s = String(s);
  const d = new Date(s.includes(' ') ? s.replace(' ', 'T') + 'Z' : s);
  return isNaN(d) ? s : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}
export const STAFF = ['ADMIN', 'WARDEN'];
