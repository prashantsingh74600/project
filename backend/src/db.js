import './env.js';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

let DatabaseSync;
try {
  ({ DatabaseSync } = await import('node:sqlite'));
} catch {
  console.error(`\nHMS needs Node.js 22.13 or newer (you have ${process.version}).\nDownload the LTS version from https://nodejs.org and try again.\n`);
  process.exit(1);
}

const here = dirname(fileURLToPath(import.meta.url));

export function openDb(path = process.env.HMS_DB || join(here, '..', 'data', 'hms.db')) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec(readFileSync(join(here, '..', 'db', 'schema.sql'), 'utf8'));
  return db;
}

/** Run fn inside an atomic transaction (BEGIN IMMEDIATE => write lock up-front, no double booking). */
export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export function audit(db, actorId, action, entity, entityId, detail = null) {
  db.prepare('INSERT INTO audit_log (actor_id, action, entity, entity_id, detail) VALUES (?,?,?,?,?)')
    .run(actorId ?? null, action, entity, entityId ?? null, detail ? JSON.stringify(detail) : null);
}
