import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { seed } from '../db/seed.js';
import { evaluateLeave } from '../src/domain.js';

let server, base, db;
before(async () => {
  db = openDb(':memory:'); seed(db);
  server = createServer(createApp(db));
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}/api`;
});
after(() => server.close());

async function client(email, password) {
  let cookie = '';
  const call = async (method, path, body) => {
    const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: res.status, data: await res.json() };
  };
  if (email) assert.equal((await call('POST', '/auth/login', { email, password })).status, 200);
  return call.bind(null) && Object.assign(call, {});
}
const asAdmin = () => client('admin@hms.edu', 'Admin@123');
const asStudent = (n) => client(`student${n}@hms.edu`, 'Student@123');

test('leave decision table (pure)', () => {
  assert.equal(evaluateLeave({ feeClear: true, parentConsent: true, beforeCurfew: true }).status, 'AUTO_APPROVED');
  assert.equal(evaluateLeave({ feeClear: true, parentConsent: false, beforeCurfew: true }).status, 'PENDING_REVIEW');
  assert.equal(evaluateLeave({ feeClear: true, parentConsent: true, beforeCurfew: false }).status, 'PENDING_REVIEW');
  assert.equal(evaluateLeave({ feeClear: false, parentConsent: true, beforeCurfew: true }).status, 'REJECTED');
});

test('auth: bad password rejected, protected route needs login', async () => {
  const anon = await client();
  assert.equal((await anon('GET', '/dashboard')).status, 401);
  assert.equal((await anon('POST', '/auth/login', { email: 'admin@hms.edu', password: 'nope' })).status, 401);
});

test('RBAC: student cannot create rooms or view audit log', async () => {
  const s = await asStudent(1);
  assert.equal((await s('POST', '/rooms', { block_id: 1, floor: 1, room_number: '999', capacity: 2 })).status, 403);
  assert.equal((await s('GET', '/audit')).status, 403);
});

test('FR-01: allocation never exceeds capacity, one bed per student, defaulters blocked', async () => {
  const a = await asAdmin();
  // room 3 (Block A 103, capacity 2) -> student 5 + 6 fill it; third must fail
  const mk = async (n) => (await a('POST', '/residents', { full_name: `Extra ${n}`, email: `extra${n}@hms.edu`, admission_no: `X${n}`, password: 'Password1' })).data.id;
  const [x, y, z] = [await mk(1), await mk(2), await mk(3)];
  const room = (await a('POST', '/rooms', { block_id: 1, floor: 9, room_number: 'T1', capacity: 2 })).data.id;
  assert.equal((await a('POST', '/allocations', { student_id: x, room_id: room })).status, 200);
  assert.equal((await a('POST', '/allocations', { student_id: x, room_id: room })).status, 409); // already has bed
  assert.equal((await a('POST', '/allocations', { student_id: y, room_id: room })).status, 200);
  const full = await a('POST', '/allocations', { student_id: z, room_id: room });
  assert.equal(full.status, 409); assert.match(full.data.error, /full/i);
  // Rohan (student id 3) has no free-bed problem but let's test defaulter on a fresh room: vacate then re-allocate
  const rohan = (await a('GET', '/residents?q=Rohan')).data[0];
  assert.ok(rohan.dues > 0);
  const co = await a('POST', '/allocations/checkout', { student_id: rohan.id });
  assert.equal(co.status, 409); // clearance blocked by dues
});

test('concurrent allocation requests cannot over-book', async () => {
  const a = await asAdmin();
  const ids = [];
  for (let i = 0; i < 4; i++) ids.push((await a('POST', '/residents', { full_name: `Race ${i}`, email: `race${i}@hms.edu`, admission_no: `R${i}`, password: 'Password1' })).data.id);
  const room = (await a('POST', '/rooms', { block_id: 2, floor: 8, room_number: 'RACE', capacity: 2 })).data.id;
  const results = await Promise.all(ids.map((id) => a('POST', '/allocations', { student_id: id, room_id: room })));
  assert.equal(results.filter((r) => r.status === 200).length, 2);
  assert.equal((await a('GET', `/rooms/${room}`)).data.beds.filter((b) => b.student_id).length, 2);
});

test('billing: late fee accrues on overdue invoice; payment creates receipt; double pay blocked', async () => {
  const f = await client('finance@hms.edu', 'Finance@123');
  const inv = (await f('GET', '/invoices?status=UNPAID')).data.find((i) => i.overdue);
  assert.ok(inv.late_fee > 0, 'late fee applied');
  const pay = await f('POST', `/invoices/${inv.id}/pay`, { method: 'UPI' });
  assert.equal(pay.status, 200); assert.match(pay.data.receipt_no, /^RCPT-/);
  assert.equal(pay.data.amount, inv.amount + inv.late_fee);
  assert.equal((await f('POST', `/invoices/${inv.id}/pay`, { method: 'UPI' })).status, 409);
});

test("student can't pay another student's invoice", async () => {
  const f = await client('finance@hms.edu', 'Finance@123');
  const other = (await f('GET', '/invoices?status=UNPAID')).data.find((i) => i.student_name === 'Diya Patel');
  const s1 = await asStudent(1);
  assert.equal((await s1('POST', `/invoices/${other.id}/pay`, { method: 'CARD' })).status, 403);
});

test('tickets: SLA assigned by priority, lifecycle and rating', async () => {
  const s = await asStudent(1);
  const t = await s('POST', '/tickets', { category: 'ELECTRICAL', description: 'Socket sparks', priority: 'CRITICAL' });
  assert.match(t.data.tracking_id, /^TKT-/);
  const w = await client('warden@hms.edu', 'Warden@123');
  const row = (await w('GET', '/tickets')).data.find((x) => x.tracking_id === t.data.tracking_id);
  assert.equal(row.priority, 'CRITICAL');
  assert.equal((await s('POST', `/tickets/${row.id}/feedback`, { rating: 5 })).status, 409); // not resolved yet
  await w('PATCH', `/tickets/${row.id}`, { status: 'RESOLVED' });
  assert.equal((await s('POST', `/tickets/${row.id}/feedback`, { rating: 5 })).status, 200);
  const breached = (await w('GET', '/tickets')).data.filter((x) => x.sla_breached);
  assert.ok(breached.length >= 1); // seeded plumbing ticket
});

test('leave: auto-approve, review path, reject for defaulter, warden decision', async () => {
  const s1 = await asStudent(1);
  const ok = await s1('POST', '/leave', { destination: 'Home', depart_at: '2030-01-10T10:00', return_at: '2030-01-12T18:00', parent_consent: true });
  assert.equal(ok.data.status, 'AUTO_APPROVED'); assert.match(ok.data.gate_pass, /^GP-/);
  const late = await s1('POST', '/leave', { destination: 'Movie', depart_at: '2030-01-10T22:30', return_at: '2030-01-11T01:00', parent_consent: true });
  assert.equal(late.data.status, 'PENDING_REVIEW');
  const f = await client('finance@hms.edu', 'Finance@123');
  await f('POST', '/invoices', { student_id: 3, category: 'FINE', amount: 500, due_date: '2020-01-01' }); // make Rohan a defaulter
  const s3 = await asStudent(3);
  assert.equal((await s3('POST', '/leave', { destination: 'Home', depart_at: '2030-01-10T10:00', return_at: '2030-01-11T10:00', parent_consent: true })).data.status, 'REJECTED');
  const w = await client('warden@hms.edu', 'Warden@123');
  assert.equal((await w('POST', `/leave/${late.data.id}/decision`, { decision: 'APPROVE' })).status, 200);
  assert.equal((await w('POST', `/leave/${late.data.id}/decision`, { decision: 'APPROVE' })).status, 409);
});

test('applications: student applies, warden approves into a room', async () => {
  const w = await client('warden@hms.edu', 'Warden@123');
  const pending = (await w('GET', '/applications')).data.find((x) => x.status === 'PENDING');
  const rooms = (await w('GET', '/rooms?status=VACANT')).data;
  const res = await w('POST', `/applications/${pending.id}/decision`, { decision: 'APPROVE', room_id: rooms[0].id });
  assert.equal(res.status, 200); assert.match(res.data.pass_code, /^PASS-/);
});

test('audit log is immutable', async () => {
  assert.throws(() => db.prepare('DELETE FROM audit_log').run(), /immutable/);
  assert.throws(() => db.prepare("UPDATE audit_log SET action='x'").run(), /immutable/);
});

test('dashboard shapes', async () => {
  const a = await asAdmin();
  const d = (await a('GET', '/dashboard')).data;
  assert.ok(d.totalBeds > 0 && d.byBlock.length === 2);
  const s = (await (await asStudent(2))('GET', '/dashboard')).data;
  assert.equal(s.role, 'STUDENT'); assert.ok(s.bed);
});

test('admin user management: create staff, deactivate, guards', async () => {
  const a = await asAdmin();
  const c = await a('POST', '/users', { email: 'newwarden@hms.edu', full_name: 'New Warden', role: 'WARDEN', password: 'Passw0rdX' });
  assert.equal(c.status, 200);
  assert.equal((await a('POST', '/users', { email: 'newwarden@hms.edu', full_name: 'Dup', role: 'WARDEN', password: 'Passw0rdX' })).status, 409);
  assert.equal((await a('POST', '/users', { email: 'not-an-email', full_name: 'X', role: 'WARDEN', password: 'Passw0rdX' })).status, 400);
  assert.equal((await a('POST', '/users', { email: 'weak@hms.edu', full_name: 'X', role: 'WARDEN', password: 'short' })).status, 400);
  assert.equal((await a('POST', '/users', { email: 'st@hms.edu', full_name: 'X', role: 'STUDENT', password: 'Passw0rdX' })).status, 400); // students via /residents only
  const nw = await client('newwarden@hms.edu', 'Passw0rdX');
  assert.equal((await nw('GET', '/users')).status, 403);
  const me = (await a('GET', '/auth/me')).data.user;
  assert.equal((await a('PATCH', `/users/${me.id}`, { active: false })).status, 409); // cannot deactivate self
  assert.equal((await a('PATCH', `/users/${c.data.id}`, { active: false })).status, 200);
  assert.equal((await nw('GET', '/dashboard')).status, 401); // deactivated => existing session rejected
  const anon = await client();
  assert.equal((await anon('POST', '/auth/login', { email: 'newwarden@hms.edu', password: 'Passw0rdX' })).status, 401);
});

test('change password requires current password and strong new one', async () => {
  const a = await asAdmin();
  const id = (await a('POST', '/users', { email: 'pw@hms.edu', full_name: 'Pw', role: 'FINANCE', password: 'OldPass123' })).data.id;
  const u = await client('pw@hms.edu', 'OldPass123');
  assert.equal((await u('POST', '/auth/password', { current_password: 'wrong', new_password: 'NewPass123' })).status, 400);
  assert.equal((await u('POST', '/auth/password', { current_password: 'OldPass123', new_password: 'weak' })).status, 400);
  assert.equal((await u('POST', '/auth/password', { current_password: 'OldPass123', new_password: 'NewPass123' })).status, 200);
  const anon = await client();
  assert.equal((await anon('POST', '/auth/login', { email: 'pw@hms.edu', password: 'OldPass123' })).status, 401);
  assert.equal((await anon('POST', '/auth/login', { email: 'pw@hms.edu', password: 'NewPass123' })).status, 200);
  assert.equal((await a('PATCH', `/users/${id}`, { password: 'Reset1234' })).status, 200); // admin reset
});

test('input validation and error handling', async () => {
  const a = await asAdmin();
  assert.equal((await a('POST', '/rooms', { block_id: 1, floor: 1, room_number: 'V1', capacity: 99 })).status, 400);
  assert.equal((await a('POST', '/rooms', { block_id: 1, floor: 1, room_number: 'V1' })).status, 400);
  assert.equal((await a('POST', '/invoices', { student_id: 1, category: 'RENT', amount: -5, due_date: '2030-01-01' })).status, 400);
  assert.equal((await a('POST', '/invoices', { student_id: 1, category: 'BOGUS', amount: 5, due_date: '2030-01-01' })).status, 400);
  assert.equal((await a('GET', '/nope')).status, 404);
  assert.equal((await a('GET', '/rooms/99999')).status, 404);
  const res = await fetch(base + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad json' });
  assert.equal(res.status, 400);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
});

test('transfer moves a resident and frees the old bed', async () => {
  const a = await asAdmin();
  const x = (await a('POST', '/residents', { full_name: 'Mover', email: 'mover@hms.edu', admission_no: 'MV1', password: 'Password1' })).data.id;
  const r1 = (await a('POST', '/rooms', { block_id: 1, floor: 7, room_number: 'M1', capacity: 1 })).data.id;
  const r2 = (await a('POST', '/rooms', { block_id: 1, floor: 7, room_number: 'M2', capacity: 1 })).data.id;
  await a('POST', '/allocations', { student_id: x, room_id: r1 });
  assert.equal((await a('POST', '/allocations/transfer', { student_id: x, room_id: r2 })).status, 200);
  assert.equal((await a('GET', `/rooms/${r1}`)).data.beds[0].student_id, null);
  assert.equal((await a('GET', `/rooms/${r2}`)).data.beds[0].student_id, x);
  // failed transfer (target full) must roll back and keep the student housed
  const y = (await a('POST', '/residents', { full_name: 'Other', email: 'other@hms.edu', admission_no: 'MV2', password: 'Password1' })).data.id;
  await a('POST', '/allocations', { student_id: y, room_id: r1 });
  assert.equal((await a('POST', '/allocations/transfer', { student_id: x, room_id: r1 })).status, 409);
  assert.equal((await a('GET', `/rooms/${r2}`)).data.beds[0].student_id, x);
});

test('student without a bed gets null pass (not a truthy placeholder)', async () => {
  const s6 = await asStudent(6);
  const r = await s6('GET', '/allocations/mine');
  assert.equal(r.status, 200); assert.equal(r.data, null);
  const s1 = await asStudent(1);
  assert.match((await s1('GET', '/allocations/mine')).data.pass_code, /^PASS-/);
});
