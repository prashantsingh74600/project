import { tx, audit } from '../db.js';
import { need, bad, notFound, conflict } from '../http.js';
import { allocateRoom, vacateBed, roomStatus } from '../domain.js';

const STAFF = ['ADMIN', 'WARDEN'];

export function registerRooms({ db, router }) {
  router.get('/blocks', [], () => db.prepare('SELECT * FROM blocks ORDER BY name').all());
  router.post('/blocks', STAFF, ({ user, body }) => {
    need(body, 'name');
    const r = db.prepare('INSERT INTO blocks (name) VALUES (?)').run(String(body.name).trim());
    audit(db, user.id, 'CREATE', 'block', r.lastInsertRowid);
    return { id: Number(r.lastInsertRowid) };
  });

  router.get('/rooms', [], ({ query }) => {
    const rows = db.prepare(`
      SELECT r.*, b.name block_name,
        (SELECT COUNT(*) FROM beds WHERE room_id=r.id AND student_id IS NOT NULL) occupied
      FROM rooms r JOIN blocks b ON b.id=r.block_id
      ORDER BY b.name, r.floor, r.room_number`).all()
      .map((r) => ({ ...r, status: roomStatus(r) }));
    const block = query.get('block_id'), status = query.get('status');
    return rows.filter((r) => (!block || String(r.block_id) === block) && (!status || r.status === status));
  });

  router.get('/rooms/:id', [], ({ params }) => {
    const room = db.prepare('SELECT r.*, b.name block_name FROM rooms r JOIN blocks b ON b.id=r.block_id WHERE r.id=?').get(params.id);
    if (!room) throw notFound('Room not found');
    const beds = db.prepare(`SELECT beds.id, beds.bed_no, beds.student_id, u.full_name student_name
      FROM beds LEFT JOIN students s ON s.id=beds.student_id LEFT JOIN users u ON u.id=s.user_id
      WHERE beds.room_id=? ORDER BY bed_no`).all(params.id);
    return { ...room, beds };
  });

  router.post('/rooms', STAFF, ({ user, body }) => {
    need(body, 'block_id', 'floor', 'room_number', 'capacity');
    const cap = Number(body.capacity);
    if (!Number.isInteger(cap) || cap < 1 || cap > 10) throw bad('capacity must be 1-10');
    return tx(db, () => {
      const r = db.prepare('INSERT INTO rooms (block_id,floor,room_number,capacity,monthly_rent) VALUES (?,?,?,?,?)')
        .run(body.block_id, Number(body.floor), String(body.room_number), cap, Number(body.monthly_rent) || 0);
      for (let i = 1; i <= cap; i++) db.prepare('INSERT INTO beds (room_id,bed_no) VALUES (?,?)').run(r.lastInsertRowid, i);
      audit(db, user.id, 'CREATE', 'room', r.lastInsertRowid);
      return { id: Number(r.lastInsertRowid) };
    });
  });

  router.patch('/rooms/:id', STAFF, ({ user, params, body }) => {
    const room = db.prepare('SELECT * FROM rooms WHERE id=?').get(params.id);
    if (!room) throw notFound('Room not found');
    if (body.maintenance !== undefined) {
      const occ = db.prepare('SELECT COUNT(*) n FROM beds WHERE room_id=? AND student_id IS NOT NULL').get(params.id).n;
      if (body.maintenance && occ) throw conflict('Vacate residents before marking maintenance');
      db.prepare('UPDATE rooms SET maintenance=? WHERE id=?').run(body.maintenance ? 1 : 0, params.id);
      audit(db, user.id, 'MAINTENANCE', 'room', Number(params.id), { on: !!body.maintenance });
    }
    if (body.monthly_rent !== undefined) db.prepare('UPDATE rooms SET monthly_rent=? WHERE id=?').run(Number(body.monthly_rent), params.id);
    return { ok: true };
  });

  // ---- allocations ----
  router.get('/allocations', STAFF, () => db.prepare(`
    SELECT a.*, u.full_name student_name, r.room_number, b.name block_name, beds.bed_no
    FROM allocations a JOIN students s ON s.id=a.student_id JOIN users u ON u.id=s.user_id
    JOIN beds ON beds.id=a.bed_id JOIN rooms r ON r.id=beds.room_id JOIN blocks b ON b.id=r.block_id
    ORDER BY a.id DESC LIMIT 200`).all());

  router.post('/allocations', STAFF, ({ user, body }) => {
    need(body, 'student_id', 'room_id');
    return tx(db, () => allocateRoom(db, user.id, Number(body.student_id), Number(body.room_id)));
  });

  router.post('/allocations/transfer', STAFF, ({ user, body }) => {
    need(body, 'student_id', 'room_id');
    return tx(db, () => { vacateBed(db, user.id, Number(body.student_id)); return allocateRoom(db, user.id, Number(body.student_id), Number(body.room_id)); });
  });

  // Check-out / clearance: requires zero dues
  router.post('/allocations/checkout', STAFF, ({ user, body }) => {
    need(body, 'student_id');
    return tx(db, () => {
      const due = db.prepare("SELECT COUNT(*) n FROM invoices WHERE student_id=? AND status='UNPAID'").get(body.student_id).n;
      if (due) throw conflict('Clearance blocked: student has unpaid invoices');
      vacateBed(db, user.id, Number(body.student_id));
      db.prepare("UPDATE students SET status='CHECKED_OUT' WHERE id=?").run(body.student_id);
      return { ok: true };
    });
  });

  // Pass for the logged-in student
  router.get('/allocations/mine', ['STUDENT'], ({ user }) => {
    const s = db.prepare('SELECT id FROM students WHERE user_id=?').get(user.id);
    return db.prepare(`SELECT a.pass_code, a.allocated_at, r.room_number, r.floor, b.name block_name, beds.bed_no
      FROM allocations a JOIN beds ON beds.id=a.bed_id JOIN rooms r ON r.id=beds.room_id JOIN blocks b ON b.id=r.block_id
      WHERE a.student_id=? AND a.status='ACTIVE'`).get(s.id) || null;
  });

  // ---- room applications (UML: RoomApplication) ----
  router.post('/applications', ['STUDENT'], ({ user, body }) => {
    const s = db.prepare('SELECT id FROM students WHERE user_id=?').get(user.id);
    if (db.prepare('SELECT 1 FROM beds WHERE student_id=?').get(s.id)) throw conflict('You already have a bed');
    if (db.prepare("SELECT 1 FROM room_applications WHERE student_id=? AND status='PENDING'").get(s.id)) throw conflict('You already have a pending application');
    const r = db.prepare('INSERT INTO room_applications (student_id,preferred_block_id,note) VALUES (?,?,?)')
      .run(s.id, body.preferred_block_id || null, body.note || null);
    return { id: Number(r.lastInsertRowid) };
  });

  router.get('/applications', [], ({ user }) => {
    const base = `SELECT ra.*, u.full_name student_name, s.admission_no, b.name preferred_block
      FROM room_applications ra JOIN students s ON s.id=ra.student_id JOIN users u ON u.id=s.user_id
      LEFT JOIN blocks b ON b.id=ra.preferred_block_id`;
    if (user.role === 'STUDENT') return db.prepare(base + ' WHERE s.user_id=? ORDER BY ra.id DESC').all(user.id);
    if (!STAFF.includes(user.role)) return [];
    return db.prepare(base + ' ORDER BY (ra.status=\'PENDING\') DESC, ra.id DESC').all();
  });

  router.post('/applications/:id/decision', STAFF, ({ user, params, body }) => {
    const app = db.prepare('SELECT * FROM room_applications WHERE id=?').get(params.id);
    if (!app) throw notFound('Application not found');
    if (app.status !== 'PENDING') throw conflict('Application already decided');
    if (body.decision === 'REJECT') {
      db.prepare("UPDATE room_applications SET status='REJECTED', reason=?, decided_at=datetime('now') WHERE id=?").run(body.reason || null, app.id);
      audit(db, user.id, 'REJECT', 'application', app.id);
      return { ok: true };
    }
    if (body.decision !== 'APPROVE') throw bad('decision must be APPROVE or REJECT');
    need(body, 'room_id');
    return tx(db, () => {
      const a = allocateRoom(db, user.id, app.student_id, Number(body.room_id));
      db.prepare("UPDATE room_applications SET status='APPROVED', decided_at=datetime('now') WHERE id=?").run(app.id);
      return a;
    });
  });
}
