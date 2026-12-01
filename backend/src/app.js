import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router, HttpError, readJson, forbidden } from './http.js';
import { signToken, verifyToken, parseCookies, TOKEN_TTL_SECONDS } from './auth.js';
import { registerAuth } from './routes/auth.js';
import { registerRooms } from './routes/rooms.js';
import { registerResidents } from './routes/residents.js';
import { registerBilling } from './routes/billing.js';
import { registerOps } from './routes/ops.js';
import { registerDashboard } from './routes/dashboard.js';

const here = dirname(fileURLToPath(import.meta.url));
const DIST = join(here, '..', '..', 'frontend', 'dist');
const SECURITY = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
  'Cache-Control': 'no-store',
};
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon' };

export function createApp(db) {
  const router = new Router();
  const ctx = { db, router, signToken, TOKEN_TTL_SECONDS };
  registerAuth(ctx); registerDashboard(ctx); registerRooms(ctx);
  registerResidents(ctx); registerBilling(ctx); registerOps(ctx);

  const json = (res, status, data, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json', ...SECURITY, ...headers });
    res.end(JSON.stringify(data));
  };

  return async function handler(req, res) {
    const url = new URL(req.url, 'http://localhost');
    if (process.env.HMS_LOG) res.on('finish', () => console.log(`${req.method} ${url.pathname} ${res.statusCode}`));
    try {
      if (url.pathname.startsWith('/api/')) {
        const found = router.match(req.method, url.pathname.slice(4));
        if (!found) return json(res, 404, { error: 'Not found' });
        const { route, params } = found;
        let user = null;
        if (route.roles) {
          const payload = verifyToken(parseCookies(req.headers.cookie).hms_token);
          if (!payload) return json(res, 401, { error: 'Authentication required' });
          user = db.prepare('SELECT id,email,full_name,role,active FROM users WHERE id=?').get(payload.sub);
          if (!user || !user.active) return json(res, 401, { error: 'Authentication required' });
          if (route.roles.length && !route.roles.includes(user.role)) throw forbidden('Your role cannot do this');
        }
        const body = ['POST', 'PATCH', 'PUT'].includes(req.method) ? await readJson(req) : {};
        const out = await route.handler({ user, params, body, query: url.searchParams, req, res });
        if (out && out.__raw) return json(res, out.status || 200, out.data, out.headers);
        return json(res, 200, out === undefined ? { ok: true } : out);
      }
      return serveStatic(url.pathname, res);
    } catch (e) {
      if (e instanceof HttpError) return json(res, e.status, { error: e.message });
      if (String(e.message).includes('UNIQUE constraint')) return json(res, 409, { error: 'Already exists (duplicate value)' });
      if (String(e.message).includes('constraint')) return json(res, 400, { error: 'Invalid data: ' + e.message });
      console.error(e);
      return json(res, 500, { error: 'Internal server error' });
    }
  };
}

function serveStatic(pathname, res) {
  let file = normalize(join(DIST, pathname === '/' ? 'index.html' : pathname));
  if (!file.startsWith(DIST) || !existsSync(file) || !statSync(file).isFile()) file = join(DIST, 'index.html'); // SPA fallback
  if (!existsSync(file)) { res.writeHead(404); return res.end('Frontend not built. Run: npm install && npm run build'); }
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream', ...SECURITY, 'Cache-Control': file.endsWith('index.html') ? 'no-cache' : 'public, max-age=3600' });
  res.end(readFileSync(file));
}
