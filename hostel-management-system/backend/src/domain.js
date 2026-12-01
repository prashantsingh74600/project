// Business rules (pure-ish functions, unit-testable).
import { randomBytes } from 'node:crypto';
import { audit } from './db.js';
import { bad, conflict, notFound } from './http.js';

export const CURFEW = '21:00';
export const SLA_HOURS = { CRITICAL: 4, HIGH: 24, MEDIUM: 72, LOW: 168 };
export const LATE_FEE_RATE_PER_WEEK = 0.02;
export const LATE_FEE_CAP = 0.2;

export const code = (prefix, bytes = 4) => `${prefix}-${randomBytes(bytes).toString('hex').toUpperCase()}`;
export const today = () => new Date().toISOString().slice(0, 10);

/** Decision table from Experiment 3 (Hostel Leave Approval Logic). */
export function evaluateLeave({ feeClear, parentConsent, beforeCurfew }) {
  if (!feeClear) return { status: 'REJECTED', note: 'Rejected: outstanding hostel dues.' };
  if (parentConsent && beforeCurfew) return { status: 'AUTO_APPROVED', note: 'Auto-approved: fees clear, parent consent given, departure before curfew.' };
  return { status: 'PENDING_REVIEW', note: 'Needs warden review: ' + [!parentConsent && 'no parent consent', !beforeCurfew && `departure after ${CURFEW} curfew`].filter(Boolean).join(', ') + '.' };
}

export const hasOverdueDues = (db, studentId) =>
  !!db.prepare("SELECT 1 FROM invoices WHERE student_id=? AND status='UNPAID' AND due_date < ? LIMIT 1").get(studentId, today());

export const currentBed = (db, studentId) =>
  db.prepare(`SELECT beds.id bed_id, beds.bed_no, rooms.id room_id, rooms.room_number, rooms.floor, blocks.name block_name
              FROM beds JOIN rooms ON rooms.id=beds.room_id JOIN blocks ON blocks.id=rooms.block_id WHERE beds.student_id=?`).get(studentId);

/** FR-01: verify availability + eligibility, then bind student to a bed. Caller must wrap in tx(). */
export function allocateRoom(db, actorId, studentId, roomId) {
  const student = db.prepare('SELECT * FROM students WHERE id=?').get(studentId);
  if (!student) throw notFound('Student not found');
  if (student.status !== 'ACTIVE') throw conflict('Student is not an active resident');
  if (currentBed(db, studentId)) throw conflict('Student already has a bed; use transfer');
  if (hasOverdueDues(db, studentId)) throw conflict('Not eligible: overdue unpaid invoices');
  const room = db.prepare('SELECT * FROM rooms WHERE id=?').get(roomId);
  if (!room) throw notFound('Room not found');
  if (room.maintenance) throw conflict('Room is under maintenance');
  const { occ } = db.prepare('SELECT COUNT(*) occ FROM beds WHERE room_id=? AND student_id IS NOT NULL').get(roomId);
  if (occ >= room.capacity) throw conflict('Room is full');
  const bed = db.prepare('SELECT id FROM beds WHERE room_id=? AND student_id IS NULL ORDER BY bed_no LIMIT 1').get(roomId);
  db.prepare('UPDATE beds SET student_id=? WHERE id=?').run(studentId, bed.id);
  const pass = code('PASS');
  const { lastInsertRowid } = db.prepare('INSERT INTO allocations (student_id, bed_id, pass_code) VALUES (?,?,?)').run(studentId, bed.id, pass);
  audit(db, actorId, 'ALLOCATE', 'allocation', lastInsertRowid, { studentId, roomId, bedId: bed.id });
  return { id: Number(lastInsertRowid), pass_code: pass, bed_id: Number(bed.id) };
}

export function vacateBed(db, actorId, studentId) {
  const bed = db.prepare('SELECT id FROM beds WHERE student_id=?').get(studentId);
  if (!bed) throw conflict('Student has no bed');
  db.prepare('UPDATE beds SET student_id=NULL WHERE id=?').run(bed.id);
  db.prepare("UPDATE allocations SET status='VACATED', vacated_at=datetime('now') WHERE student_id=? AND status='ACTIVE'").run(studentId);
  audit(db, actorId, 'VACATE', 'bed', bed.id, { studentId });
}

/** Penalty engine: 2% of amount per started overdue week, capped at 20%. Idempotent. */
export function applyLateFees(db) {
  const rows = db.prepare("SELECT id, amount, due_date FROM invoices WHERE status='UNPAID' AND category!='FINE' AND due_date < ?").all(today());
  const upd = db.prepare('UPDATE invoices SET late_fee=? WHERE id=?');
  let n = 0;
  for (const r of rows) {
    const days = Math.floor((Date.parse(today()) - Date.parse(r.due_date)) / 86400000);
    const fee = Math.round(r.amount * Math.min(LATE_FEE_CAP, LATE_FEE_RATE_PER_WEEK * Math.ceil(days / 7)) * 100) / 100;
    upd.run(fee, r.id); n++;
  }
  return n;
}

export function roomStatus(r) {
  if (r.maintenance) return 'MAINTENANCE';
  if (r.occupied === 0) return 'VACANT';
  return r.occupied >= r.capacity ? 'FULL' : 'PARTIAL';
}

export function requireFields(cond, msg) { if (!cond) throw bad(msg); }
