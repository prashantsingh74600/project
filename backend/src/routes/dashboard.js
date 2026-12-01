import { currentBed, applyLateFees } from '../domain.js';

export function registerDashboard({ db, router }) {
  const n = (sql, ...a) => db.prepare(sql).get(...a).n;

  router.get('/dashboard', [], ({ user }) => {
    if (user.role === 'STUDENT') {
      const s = db.prepare('SELECT id FROM students WHERE user_id=?').get(user.id);
      applyLateFees(db);
      return {
        role: 'STUDENT',
        bed: currentBed(db, s.id) || null,
        dues: db.prepare("SELECT COALESCE(SUM(amount+late_fee),0) n FROM invoices WHERE student_id=? AND status='UNPAID'").get(s.id).n,
        openTickets: n("SELECT COUNT(*) n FROM tickets WHERE student_id=? AND status IN ('OPEN','IN_PROGRESS')", s.id),
        pendingLeaves: n("SELECT COUNT(*) n FROM leave_requests WHERE student_id=? AND status='PENDING_REVIEW'", s.id),
      };
    }
    applyLateFees(db);
    const totalBeds = n('SELECT COUNT(*) n FROM beds JOIN rooms ON rooms.id=beds.room_id WHERE rooms.maintenance=0');
    const occupied = n('SELECT COUNT(*) n FROM beds WHERE student_id IS NOT NULL');
    return {
      role: user.role,
      totalBeds, occupied, vacant: totalBeds - occupied,
      occupancyPct: totalBeds ? Math.round((occupied / totalBeds) * 100) : 0,
      residents: n("SELECT COUNT(*) n FROM students WHERE status='ACTIVE'"),
      pendingApplications: n("SELECT COUNT(*) n FROM room_applications WHERE status='PENDING'"),
      openTickets: n("SELECT COUNT(*) n FROM tickets WHERE status IN ('OPEN','IN_PROGRESS')"),
      slaBreaches: n("SELECT COUNT(*) n FROM tickets WHERE status IN ('OPEN','IN_PROGRESS') AND sla_due_at < datetime('now')"),
      pendingLeaves: n("SELECT COUNT(*) n FROM leave_requests WHERE status='PENDING_REVIEW'"),
      unpaidTotal: n("SELECT COALESCE(SUM(amount+late_fee),0) n FROM invoices WHERE status='UNPAID'"),
      collectedTotal: n('SELECT COALESCE(SUM(amount),0) n FROM payments'),
      byBlock: db.prepare(`SELECT b.name, COUNT(beds.id) beds, SUM(beds.student_id IS NOT NULL) occupied
        FROM blocks b JOIN rooms r ON r.block_id=b.id JOIN beds ON beds.room_id=r.id GROUP BY b.id ORDER BY b.name`).all(),
    };
  });
}
