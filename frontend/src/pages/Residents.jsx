import { useState } from 'react';
import { get, post, money, STAFF } from '../api.js';
import { Head, Field, Table, Badge, useLoad, useAction } from '../ui.jsx';

export function Residents({ user }) {
  const staff = STAFF.includes(user.role);
  const [q, setQ] = useState('');
  const [rows, reload] = useLoad(() => get('/residents?q=' + encodeURIComponent(q)), [q]);
  const [f, setF] = useState({ full_name: '', email: '', admission_no: '', phone: '', guardian_name: '', guardian_phone: '', password: '' });
  const [rooms, reloadRooms] = useLoad(() => (STAFF.includes(user.role) ? get('/rooms') : Promise.resolve([])), [user.role]);
  const [target, setTarget] = useState({});
  const act = useAction();
  const refresh = () => { reload(); reloadRooms(); };
  const free = (rooms || []).filter((r) => r.status === 'VACANT' || r.status === 'PARTIAL');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <>
      <Head title="Residents" sub="Onboarding, room status and dues">
        <input aria-label="Search residents" placeholder="Search name, admission no, email" style={{ width: 280 }} value={q} onChange={(e) => setQ(e.target.value)} />
      </Head>
      <div className="card">
        <Table rows={rows || []} cols={[
          { h: 'Name', r: (s) => <><b>{s.full_name}</b><div className="muted">{s.email}</div></> },
          { h: 'Admission', r: (s) => s.admission_no },
          { h: 'Room', r: (s) => (s.room_number ? `${s.block_name} · ${s.room_number} (bed ${s.bed_no})` : <span className="muted">none</span>) },
          { h: 'Dues', r: (s) => (s.dues > 0 ? <Badge v={money(s.dues)} tone="bad" /> : <Badge v="Clear" tone="ok" />) },
          { h: 'Status', r: (s) => <Badge v={s.status} /> },
          ...(staff ? [{ h: 'Actions', r: (s) => s.room_number && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <select aria-label={`Transfer ${s.full_name} to`} value={target[s.id] || ''} onChange={(e) => setTarget({ ...target, [s.id]: e.target.value })} style={{ width: 150 }}>
                <option value="">Move to…</option>{free.map((r) => <option key={r.id} value={r.id}>{r.block_name} {r.room_number} ({r.capacity - r.occupied} free)</option>)}
              </select>
              <button className="btn ghost sm" disabled={!target[s.id]} onClick={() => act(() => post('/allocations/transfer', { student_id: s.id, room_id: target[s.id] }), (r) => `Transferred. New pass ${r.pass_code}`, refresh)}>Transfer</button>
              <button className="btn ghost sm" onClick={() => confirm(`Check out ${s.full_name}? Requires zero dues.`) && act(() => post('/allocations/checkout', { student_id: s.id }), 'Checked out', refresh)}>Check out</button>
            </div>) }] : []),
        ]} />
      </div>
      {staff && (
        <div className="card">
          <h2>Onboard a resident</h2>
          <form className="form" onSubmit={(e) => { e.preventDefault(); act(() => post('/residents', f), 'Resident onboarded', () => { setF({ full_name: '', email: '', admission_no: '', phone: '', guardian_name: '', guardian_phone: '', password: '' }); refresh(); }); }}>
            <Field label="Full name"><input required value={f.full_name} onChange={set('full_name')} /></Field>
            <Field label="Email"><input type="email" required value={f.email} onChange={set('email')} /></Field>
            <Field label="Admission no."><input required value={f.admission_no} onChange={set('admission_no')} /></Field>
            <Field label="Phone"><input value={f.phone} onChange={set('phone')} /></Field>
            <Field label="Guardian name"><input value={f.guardian_name} onChange={set('guardian_name')} /></Field>
            <Field label="Guardian phone"><input value={f.guardian_phone} onChange={set('guardian_phone')} /></Field>
            <Field label="Initial password (min 8)"><input type="password" minLength="8" required value={f.password} onChange={set('password')} /></Field>
            <button className="btn">Onboard</button>
          </form>
        </div>
      )}
    </>
  );
}
