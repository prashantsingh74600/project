import { openDb, tx, audit } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { allocateRoom, SLA_HOURS, code } from '../src/domain.js';

export function seed(db) {
  if (db.prepare('SELECT COUNT(*) n FROM users').get().n) return false;
  tx(db, () => {
    const user = (email, name, role, pw) =>
      db.prepare('INSERT INTO users (email,password_hash,full_name,role) VALUES (?,?,?,?)').run(email, hashPassword(pw), name, role).lastInsertRowid;
    const admin = user('admin@hms.edu', 'Anita Admin', 'ADMIN', 'Admin@123');
    user('warden@hms.edu', 'Wilson Warden', 'WARDEN', 'Warden@123');
    user('finance@hms.edu', 'Farah Finance', 'FINANCE', 'Finance@123');

    for (const [bn, floors, rent] of [['Block A', 3, 4500], ['Block B', 2, 5500]]) {
      const b = db.prepare('INSERT INTO blocks (name) VALUES (?)').run(bn).lastInsertRowid;
      for (let f = 1; f <= floors; f++) for (let k = 1; k <= 4; k++) {
        const cap = k % 2 ? 2 : 3;
        const r = db.prepare('INSERT INTO rooms (block_id,floor,room_number,capacity,monthly_rent) VALUES (?,?,?,?,?)')
          .run(b, f, `${f}0${k}`, cap, rent).lastInsertRowid;
        for (let i = 1; i <= cap; i++) db.prepare('INSERT INTO beds (room_id,bed_no) VALUES (?,?)').run(r, i);
      }
    }
    db.prepare("UPDATE rooms SET maintenance=1 WHERE block_id=2 AND room_number='204'").run();

    const names = ['Aarav Sharma', 'Diya Patel', 'Rohan Gupta', 'Meera Nair', 'Kabir Singh', 'Ishita Rao'];
    const ids = names.map((nm, i) => {
      const u = user(`student${i + 1}@hms.edu`, nm, 'STUDENT', 'Student@123');
      return db.prepare('INSERT INTO students (user_id,admission_no,phone,guardian_name,guardian_phone) VALUES (?,?,?,?,?)')
        .run(u, `ADM25${1000 + i}`, `98765000${i}${i}`, `Guardian of ${nm.split(' ')[0]}`, `91234000${i}${i}`).lastInsertRowid;
    });
    // students 1-4 allocated; 5 has a pending application; 6 has none
    [1, 2, 3, 4].forEach((room, i) => allocateRoom(db, admin, ids[i], room));
    db.prepare('INSERT INTO room_applications (student_id,preferred_block_id,note) VALUES (?,?,?)').run(ids[4], 1, 'Prefer ground floor');

    const d = (off) => new Date(Date.now() + off * 86400000).toISOString().slice(0, 10);
    const inv = db.prepare('INSERT INTO invoices (student_id,category,description,amount,due_date,status) VALUES (?,?,?,?,?,?)');
    ids.slice(0, 4).forEach((s) => inv.run(s, 'RENT', 'Monthly rent', 4500, d(10), 'UNPAID'));
    inv.run(ids[2], 'MESS', 'Mess fee (overdue)', 3000, d(-20), 'UNPAID');   // Rohan is a defaulter
    const pid = inv.run(ids[0], 'DEPOSIT', 'Security deposit', 10000, d(-30), 'PAID').lastInsertRowid;
    db.prepare('INSERT INTO payments (invoice_id,amount,method,receipt_no) VALUES (?,?,?,?)').run(pid, 10000, 'UPI', code('RCPT'));

    const tk = db.prepare(`INSERT INTO tickets (tracking_id,student_id,category,description,priority,sla_due_at,created_at) VALUES (?,?,?,?,?, datetime('now', ?), datetime('now', ?))`);
    tk.run(code('TKT', 3), ids[0], 'WIFI', 'Wi-Fi drops every evening in room 101', 'MEDIUM', `+${SLA_HOURS.MEDIUM - 10} hours`, '-10 hours');
    tk.run(code('TKT', 3), ids[1], 'PLUMBING', 'Tap leaking in bathroom', 'HIGH', '-2 hours', `-${SLA_HOURS.HIGH + 2} hours`); // SLA breached
    tk.run(code('TKT', 3), ids[3], 'ELECTRICAL', 'Fan not working', 'LOW', `+${SLA_HOURS.LOW - 1} hours`, '-1 hours');

    db.prepare('INSERT INTO announcements (title,body,author_id) VALUES (?,?,?)')
      .run('Mess timings updated', 'Dinner is now served 7:30 PM - 9:30 PM. Curfew remains 9:00 PM.', admin);
    audit(db, admin, 'SEED', 'system', null);
  });
  return true;
}

// `node backend/db/seed.js`
if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  const db = openDb();
  const force = process.argv.includes('--reset');
  if (force) { db.close(); const { rmSync } = await import('node:fs'); for (const ext of ['', '-wal', '-shm']) rmSync(process.env.HMS_DB ? process.env.HMS_DB + ext : new URL('../data/hms.db' + ext, import.meta.url), { force: true }); }
  const db2 = force ? openDb() : db;
  console.log(seed(db2) ? 'Seeded demo data.' : 'Database already has data; skipped (use --reset to start over).');
  console.log('Logins: admin@hms.edu / Admin@123 | warden@hms.edu / Warden@123 | finance@hms.edu / Finance@123 | student1@hms.edu / Student@123');
}
