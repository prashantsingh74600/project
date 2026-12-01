import './env.js';
import { scryptSync, randomBytes, timingSafeEqual, createHmac } from 'node:crypto';

const DEV_SECRET = 'dev-only-secret-change-me';
const SECRET = process.env.HMS_JWT_SECRET || DEV_SECRET;
if (process.env.NODE_ENV === 'production' && SECRET === DEV_SECRET) {
  console.error('Refusing to start: set HMS_JWT_SECRET to a long random value in production.');
  process.exit(1);
}
export const TOKEN_TTL_SECONDS = 24 * 60 * 60; // NFR-02: expire after 24 hours

// ---- password hashing (scrypt, built into Node; bcrypt/argon2 need npm packages) ----
export function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}
export function verifyPassword(password, stored) {
  const [alg, saltHex, hashHex] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(actual, expected);
}

// ---- minimal HS256 JWT ----
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const sign = (data) => createHmac('sha256', SECRET).update(data).digest('base64url');

export function signToken(payload) {
  const head = b64({ alg: 'HS256', typ: 'JWT' });
  const body = b64({ ...payload, exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS });
  return `${head}.${body}.${sign(`${head}.${body}`)}`;
}
export function verifyToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const good = Buffer.from(sign(`${parts[0]}.${parts[1]}`));
  const given = Buffer.from(parts[2]);
  if (good.length !== given.length || !timingSafeEqual(good, given)) return null;
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
  return payload.exp > Date.now() / 1000 ? payload : null;
}

export function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map((c) => c.trim().split('=')).filter((p) => p[0]).map(([k, ...v]) => [k, v.join('=')]));
}
