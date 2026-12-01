import { tx, audit } from '../db.js';
import { need, oneOf, bad, notFound, conflict, forbidden } from '../http.js';
import { applyLateFees, code, today } from '../domain.js';

const FIN = ['ADMIN', 'FINANCE'];
const CATS = ['RENT', 'MESS', 'DEPOSIT', 'UTILITY', 'FINE'];

export function registerBilling({ db, router }) {
  const myStudent = (user) => db.prepare('SELECT id FROM students WHERE user_id=?').get(user.id);

  router.get('/invoices', [...FIN, 'WARDEN', 'STUDENT'], ({ user, query }) => {
    applyLateFees(db);
    const base = `SELECT i.*, (i.amount+i.late_fee) total, u.full_name student_name, s.admission_no,
        (i.status='UNPAID' AND i.due_date < date('now')) overdue
      FROM invoices i JOIN students s ON s.id=i.student_id JOIN users u ON u.id=s.user_id`;
    const status = query.get('status');
    const f = status ? ' AND i.status=?' : '';
    const args = status ? [status] : [];
    if (user.role === 'STUDENT') return db.prepare(base + ' WHERE s.user_id=?' + f + ' ORDER BY i.due_date DESC').all(user.id, ...args);
    return db.prepare(base + ' WHERE 1=1' + f + ' ORDER BY i.due_date DESC LIMIT 500').all(...args);
  });

  // Issue an invoice to one student, or to every resident currently holding a bed (bulk monthly billing)
  router.post('/invoices', FIN, ({ user, body }) => {
    need(body, 'category', 'amount', 'due_date');
    oneOf(body.category, CATS, 'category');
    const amount = Number(body.amount);
    if (!(amount > 0)) throw bad('amount must be positive');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.due_date)) throw bad('due_date must be YYYY-MM-DD');
    return tx(db, () => {
      const ids = body.all_residents
        ? db.prepare('SELECT student_id id FROM beds WHERE student_id IS NOT NULL').all().map((r) => r.id)
        : [Number(body.student_id)];
      if (!ids.length || ids.some((i) => !i)) throw bad('student_id required (or set all_residents)');
      const ins = db.prepare('INSERT INTO invoices (student_id,category,description,amount,due_date) VALUES (?,?,?,?,?)');
      for (const id of ids) {
        const r = ins.run(id, body.category, body.description || null, amount, body.due_date);
        audit(db, user.id, 'INVOICE', 'invoice', r.lastInsertRowid, { studentId: id, amount });
      }
      return { created: ids.length };
    });
  });

  // Simulated gateway. In production, mark PAID only from a verified gateway webhook (see README).
  router.post('/invoices/:id/pay', [...FIN, 'STUDENT'], ({ user, params, body }) => {
    need(body, 'method');
    oneOf(body.method, ['CARD', 'UPI', 'BANK_TRANSFER'], 'method');
    applyLateFees(db);
    return tx(db, () => {
      const inv = db.prepare('SELECT * FROM invoices WHERE id=?').get(params.id);
      if (!inv) throw notFound('Invoice not found');
      if (user.role === 'STUDENT' && inv.student_id !== myStudent(user)?.id) throw forbidden('Not your invoice');
      if (inv.status === 'PAID') throw conflict('Invoice already paid');
      const total = inv.amount + inv.late_fee;
      const receipt = code('RCPT');
      db.prepare('INSERT INTO payments (invoice_id,amount,method,receipt_no) VALUES (?,?,?,?)').run(inv.id, total, body.method, receipt);
      db.prepare("UPDATE invoices SET status='PAID' WHERE id=?").run(inv.id);
      audit(db, user.id, 'PAYMENT', 'invoice', inv.id, { total, method: body.method, receipt });
      return { receipt_no: receipt, amount: total };
    });
  });

  router.get('/payments', [...FIN, 'STUDENT'], ({ user }) => {
    const base = `SELECT p.*, i.category, u.full_name student_name FROM payments p JOIN invoices i ON i.id=p.invoice_id
      JOIN students s ON s.id=i.student_id JOIN users u ON u.id=s.user_id`;
    return user.role === 'STUDENT'
      ? db.prepare(base + ' WHERE s.user_id=? ORDER BY p.id DESC').all(user.id)
      : db.prepare(base + ' ORDER BY p.id DESC LIMIT 500').all();
  });

  router.post('/billing/run-penalties', FIN, () => ({ updated: applyLateFees(db), as_of: today() }));
}
