import { verifyPassword, hashPassword } from '../auth.js';
import { audit } from '../db.js';
import { need, oneOf, bad, notFound, conflict, email, text, password, HttpError } from '../http.js';

const attempts = new Map(); // email -> {n, until}  (basic brute-force protection)

export function registerAuth({ db, router, signToken, TOKEN_TTL_SECONDS }) {
  const cookie = (v, age) =>
    `hms_token=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`;

  router.post('/auth/login', null, ({ body }) => {
    need(body, 'email', 'password');
    const key = String(body.email).trim().toLowerCase();
    const a = attempts.get(key);
    if (a && a.n >= 5 && a.until > Date.now()) throw new HttpError(429, 'Too many failed attempts. Try again in 15 minutes.');
    const u = db.prepare('SELECT * FROM users WHERE email=? AND active=1').get(key);
    if (!u || !verifyPassword(String(body.password), u.password_hash)) {
      attempts.set(key, { n: (a?.n || 0) + 1, until: Date.now() + 15 * 60 * 1000 });
      throw new HttpError(401, 'Invalid email or password');
    }
    attempts.delete(key);
    const token = signToken({ sub: u.id, role: u.role });
    return { __raw: true, data: { user: { id: u.id, email: u.email, full_name: u.full_name, role: u.role } },
             headers: { 'Set-Cookie': cookie(token, TOKEN_TTL_SECONDS) } };
  });

  router.post('/auth/logout', null, () => ({ __raw: true, data: { ok: true }, headers: { 'Set-Cookie': cookie('', 0) } }));
  router.get('/auth/me', [], ({ user }) => ({ user }));

  router.post('/auth/password', [], ({ user, body }) => {
    need(body, 'current_password', 'new_password');
    const row = db.prepare('SELECT password_hash FROM users WHERE id=?').get(user.id);
    if (!verifyPassword(String(body.current_password), row.password_hash)) throw bad('Current password is incorrect');
    if (body.current_password === body.new_password) throw bad('New password must be different');
    db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hashPassword(password(body.new_password)), user.id);
    audit(db, user.id, 'CHANGE_PASSWORD', 'user', user.id);
    return { ok: true };
  });

  // ---- admin: staff accounts (RBAC). Privilege changes are audited. ----
  router.get('/users', ['ADMIN'], () =>
    db.prepare('SELECT id,email,full_name,role,active,created_at FROM users ORDER BY role, full_name').all());

  router.post('/users', ['ADMIN'], ({ user, body }) => {
    need(body, 'email', 'full_name', 'role', 'password');
    oneOf(body.role, ['ADMIN', 'WARDEN', 'FINANCE'], 'role');
    const r = db.prepare('INSERT INTO users (email,password_hash,full_name,role) VALUES (?,?,?,?)')
      .run(email(body.email), hashPassword(password(body.password)), text(body.full_name, 'Name', 100), body.role);
    audit(db, user.id, 'CREATE_USER', 'user', r.lastInsertRowid, { role: body.role });
    return { id: Number(r.lastInsertRowid) };
  });

  router.patch('/users/:id', ['ADMIN'], ({ user, params, body }) => {
    const target = db.prepare('SELECT * FROM users WHERE id=?').get(params.id);
    if (!target) throw notFound('User not found');
    if (body.active !== undefined) {
      if (target.id === user.id) throw conflict('You cannot deactivate your own account');
      if (target.role === 'ADMIN' && !body.active && db.prepare("SELECT COUNT(*) n FROM users WHERE role='ADMIN' AND active=1").get().n <= 1) throw conflict('At least one active admin is required');
      db.prepare('UPDATE users SET active=? WHERE id=?').run(body.active ? 1 : 0, target.id);
      audit(db, user.id, body.active ? 'ACTIVATE_USER' : 'DEACTIVATE_USER', 'user', target.id);
    }
    if (body.password !== undefined) {
      db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hashPassword(password(body.password)), target.id);
      audit(db, user.id, 'RESET_PASSWORD', 'user', target.id);
    }
    return { ok: true };
  });
}
