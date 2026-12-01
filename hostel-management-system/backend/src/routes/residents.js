import { tx, audit } from '../db.js';
import { hashPassword } from '../auth.js';
import { need, notFound, email, text, password } from '../http.js';

const STAFF = ['ADMIN', 'WARDEN'];

export function registerResidents({ db, router }) {
  router.get('/residents', [...STAFF, 'FINANCE'], ({ query }) => {
    const q = `%${query.get('q') || ''}%`;
    return db.prepare(`
      SELECT s.id, s.admission_no, s.phone, s.guardian_name, s.guardian_phone, s.status, u.full_name, u.email,
        b.name block_name, r.room_number, beds.bed_no,
        (SELECT COALESCE(SUM(amount+late_fee),0) FROM invoices WHERE student_id=s.id AND status='UNPAID') dues
      FROM students s JOIN users u ON u.id=s.user_id
      LEFT JOIN beds ON beds.student_id=s.id LEFT JOIN rooms r ON r.id=beds.room_id LEFT JOIN blocks b ON b.id=r.block_id
      WHERE u.full_name LIKE ? OR s.admission_no LIKE ? OR u.email LIKE ?
      ORDER BY u.full_name`).all(q, q, q);
  });

  router.post('/residents', STAFF, ({ user, body }) => {
    need(body, 'full_name', 'email', 'admission_no', 'password');
    return tx(db, () => {
      const u = db.prepare("INSERT INTO users (email,password_hash,full_name,role) VALUES (?,?,?,'STUDENT')")
        .run(email(body.email), hashPassword(password(body.password)), text(body.full_name, 'Name', 100));
      const s = db.prepare('INSERT INTO students (user_id,admission_no,phone,guardian_name,guardian_phone) VALUES (?,?,?,?,?)')
        .run(u.lastInsertRowid, text(body.admission_no, 'Admission no', 30), text(body.phone, 'Phone', 20) || null, text(body.guardian_name, 'Guardian name', 100) || null, text(body.guardian_phone, 'Guardian phone', 20) || null);
      audit(db, user.id, 'ONBOARD', 'student', s.lastInsertRowid);
      return { id: Number(s.lastInsertRowid) };
    });
  });

  router.get('/residents/me', ['STUDENT'], ({ user }) => {
    const s = db.prepare('SELECT * FROM students WHERE user_id=?').get(user.id);
    if (!s) throw notFound('Profile missing');
    return s;
  });
}
