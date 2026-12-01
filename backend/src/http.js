// Tiny router + helpers so the API needs zero npm dependencies.
export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const bad = (m) => new HttpError(400, m);
export const forbidden = (m = 'Forbidden') => new HttpError(403, m);
export const notFound = (m = 'Not found') => new HttpError(404, m);
export const conflict = (m) => new HttpError(409, m);

export class Router {
  constructor() { this.routes = []; }
  add(method, path, roles, handler) {
    const keys = [];
    const re = new RegExp('^' + path.replace(/:([a-zA-Z]+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '/?$');
    this.routes.push({ method, re, keys, roles, handler });
  }
  get(p, r, h) { this.add('GET', p, r, h); }
  post(p, r, h) { this.add('POST', p, r, h); }
  patch(p, r, h) { this.add('PATCH', p, r, h); }
  match(method, pathname) {
    for (const r of this.routes) {
      if (r.method !== method) continue;
      const m = r.re.exec(pathname);
      if (m) return { route: r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
    }
    return null;
  }
}

export async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 1_000_000) throw bad('Body too large');
    chunks.push(c);
  }
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString()); } catch { throw bad('Invalid JSON'); }
}

export function need(body, ...fields) {
  for (const f of fields) {
    if (body[f] === undefined || body[f] === null || body[f] === '') throw bad(`Missing field: ${f}`);
  }
}
export const oneOf = (v, list, name) => { if (!list.includes(v)) throw bad(`${name} must be one of ${list.join(', ')}`); return v; };

export const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v));
export function email(v) { if (!isEmail(v) || String(v).length > 120) throw bad('Enter a valid email address'); return String(v).trim().toLowerCase(); }
export function text(v, name, max = 500) { const s = String(v ?? '').trim(); if (s.length > max) throw bad(`${name} is too long (max ${max} characters)`); return s; }
export function password(v) {
  const s = String(v ?? '');
  if (s.length < 8) throw bad('Password must be at least 8 characters');
  if (s.length > 100) throw bad('Password is too long');
  if (!/[A-Za-z]/.test(s) || !/\d/.test(s)) throw bad('Password must contain a letter and a number');
  return s;
}
