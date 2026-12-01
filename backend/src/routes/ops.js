import { audit } from '../db.js';
import { need, oneOf, bad, notFound, conflict, text } from '../http.js';
import { SLA_HOURS, code, evaluateLeave, hasOverdueDues, currentBed, CURFEW } from '../domain.js';

const STAFF = ['ADMIN', 'WARDEN'];
const CATS = ['ELECTRICAL', 'PLUMBING', 'CARPENTER', 'WIFI', 'CLEANLINESS', 'OTHER'];
const PRIOS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

export function registerOps({ db, router }) {
  const myStudent = (user) => db.prepare('SELECT * FROM students WHERE user_id=?').get(user.id);

  // ================= Maintenance tickets (FR-02) =================
  const ticketSql = `SELECT t.*, u.full_name student_name, r.room_number, b.name block_name,
      (t.status IN ('OPEN','IN_PROGRESS') AND t.sla_due_at < datetime('now')) sla_breached
    FROM tickets t JOIN students s ON s.id=t.student_id JOIN users u ON u.id=s.user_id
    LEFT JOIN beds ON beds.student_id=s.id LEFT JOIN rooms r ON r.id=beds.room_id LEFT JOIN blocks b ON b.id=r.block_id`;

  router.get('/tickets', [], ({ user }) =>
    user.role === 'STUDENT'
      ? db.prepare(ticketSql + ' WHERE s.user_id=? ORDER BY t.id DESC').all(user.id)
      : db.prepare(ticketSql + " ORDER BY (t.status IN ('OPEN','IN_PROGRESS')) DESC, CASE t.priority WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END, t.id DESC LIMIT 300").all());

  router.post('/tickets', ['STUDENT'], ({ user, body }) => {
    need(body, 'category', 'description');
    oneOf(body.category, CATS, 'category');
    const priority = oneOf(body.priority || 'MEDIUM', PRIOS, 'priority');
    const s = myStudent(user);
    const tracking = code('TKT', 3);
    db.prepare(`INSERT INTO tickets (tracking_id,student_id,category,description,priority,sla_due_at)
                VALUES (?,?,?,?,?, datetime('now', ?))`).run(tracking, s.id, body.category, text(body.description, 'Description', 1000), priority, `+${SLA_HOURS[priority]} hours`);
    return { tracking_id: tracking };
  });

  router.patch('/tickets/:id', STAFF, ({ user, params, body }) => {
    const t = db.prepare('SELECT * FROM tickets WHERE id=?').get(params.id);
    if (!t) throw notFound('Ticket not found');
    if (body.priority) {
      oneOf(body.priority, PRIOS, 'priority');
      db.prepare("UPDATE tickets SET priority=?, sla_due_at=datetime(created_at, ?) WHERE id=?").run(body.priority, `+${SLA_HOURS[body.priority]} hours`, t.id);
    }
    if (body.status) {
      oneOf(body.status, ['OPEN', 'IN_PROGRESS', 'RESOLVED'], 'status');
      db.prepare("UPDATE tickets SET status=?, resolved_at=CASE WHEN ?='RESOLVED' THEN datetime('now') ELSE NULL END WHERE id=?").run(body.status, body.status, t.id);
    }
    audit(db, user.id, 'TICKET_UPDATE', 'ticket', t.id, body);
    return { ok: true };
  });

  // Feedback loop: student signs off a resolved ticket
  router.post('/tickets/:id/feedback', ['STUDENT'], ({ user, params, body }) => {
    const t = db.prepare('SELECT * FROM tickets WHERE id=? AND student_id=?').get(params.id, myStudent(user).id);
    if (!t) throw notFound('Ticket not found');
    if (t.status !== 'RESOLVED') throw conflict('Only resolved tickets can be rated');
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw bad('rating must be 1-5');
    db.prepare("UPDATE tickets SET rating=?, feedback=?, status='CLOSED' WHERE id=?").run(rating, body.feedback || null, t.id);
    return { ok: true };
  });

  // ================= Leave / outing (decision table, Experiment 3) =================
  const leaveSql = `SELECT l.*, u.full_name student_name, s.admission_no FROM leave_requests l
    JOIN students s ON s.id=l.student_id JOIN users u ON u.id=s.user_id`;

  router.get('/leave/rules', [], () => ({
    curfew: CURFEW,
    table: [
      { rule: 1, feeClear: true,  parentConsent: true,  beforeCurfew: true,  outcome: 'AUTO_APPROVED' },
      { rule: 2, feeClear: true,  parentConsent: true,  beforeCurfew: false, outcome: 'PENDING_REVIEW' },
      { rule: 3, feeClear: true,  parentConsent: false, beforeCurfew: true,  outcome: 'PENDING_REVIEW' },
      { rule: 4, feeClear: true,  parentConsent: false, beforeCurfew: false, outcome: 'PENDING_REVIEW' },
      { rule: 5, feeClear: false, parentConsent: '*',   beforeCurfew: '*',   outcome: 'REJECTED' },
    ],
  }));

  router.get('/leave', [], ({ user }) =>
    user.role === 'STUDENT'
      ? db.prepare(leaveSql + ' WHERE s.user_id=? ORDER BY l.id DESC').all(user.id)
      : db.prepare(leaveSql + " ORDER BY (l.status='PENDING_REVIEW') DESC, l.id DESC LIMIT 300").all());

  router.post('/leave', ['STUDENT'], ({ user, body }) => {
    need(body, 'destination', 'depart_at', 'return_at');
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(body.depart_at) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(body.return_at)) throw bad('Dates must be YYYY-MM-DDTHH:MM');
    if (body.return_at <= body.depart_at) throw bad('Return must be after departure');
    const s = myStudent(user);
    if (!currentBed(db, s.id)) throw conflict('Only residents with an allocated bed can request leave');
    const feeClear = !hasOverdueDues(db, s.id);
    const beforeCurfew = body.depart_at.slice(11, 16) < CURFEW;
    const parentConsent = !!body.parent_consent;
    const d = evaluateLeave({ feeClear, parentConsent, beforeCurfew });
    const gate = d.status === 'AUTO_APPROVED' ? code('GP') : null;
    const r = db.prepare(`INSERT INTO leave_requests (student_id,destination,reason,depart_at,return_at,parent_consent,fee_clear,before_curfew,status,decision_note,gate_pass)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(s.id, text(body.destination, 'Destination', 200), text(body.reason, 'Reason', 500) || null, body.depart_at, body.return_at, +parentConsent, +feeClear, +beforeCurfew, d.status, d.note, gate);
    audit(db, user.id, 'LEAVE_' + d.status, 'leave', r.lastInsertRowid);
    return { id: Number(r.lastInsertRowid), status: d.status, note: d.note, gate_pass: gate };
  });

  router.post('/leave/:id/decision', STAFF, ({ user, params, body }) => {
    const l = db.prepare('SELECT * FROM leave_requests WHERE id=?').get(params.id);
    if (!l) throw notFound('Leave request not found');
    if (l.status !== 'PENDING_REVIEW') throw conflict('Only requests pending review can be decided');
    oneOf(body.decision, ['APPROVE', 'REJECT'], 'decision');
    const approve = body.decision === 'APPROVE';
    db.prepare('UPDATE leave_requests SET status=?, decision_note=?, gate_pass=? WHERE id=?')
      .run(approve ? 'APPROVED' : 'REJECTED', body.note || (approve ? 'Approved by warden' : 'Rejected by warden'), approve ? code('GP') : null, l.id);
    audit(db, user.id, 'LEAVE_' + (approve ? 'APPROVED' : 'REJECTED'), 'leave', l.id);
    return { ok: true };
  });

  // ================= Announcements & audit =================
  router.get('/announcements', [], () =>
    db.prepare('SELECT a.*, u.full_name author FROM announcements a JOIN users u ON u.id=a.author_id ORDER BY a.id DESC LIMIT 50').all());
  router.post('/announcements', STAFF, ({ user, body }) => {
    need(body, 'title', 'body');
    const r = db.prepare('INSERT INTO announcements (title,body,author_id) VALUES (?,?,?)').run(text(body.title, 'Title', 150), text(body.body, 'Message', 2000), user.id);
    return { id: Number(r.lastInsertRowid) };
  });
  router.get('/audit', ['ADMIN'], () =>
    db.prepare('SELECT a.*, u.full_name actor FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.id DESC LIMIT 200').all());
}
