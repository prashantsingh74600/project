import { useState } from 'react';
import { get, post, fmtDate, STAFF } from '../api.js';
import { Head, Field, Table, Badge, useLoad, useAction } from '../ui.jsx';

export function Applications({ user }) {
  const staff = STAFF.includes(user.role);
  const [apps, reload] = useLoad(() => get('/applications'));
  const [blocks] = useLoad(() => get('/blocks'));
  const [rooms, reloadRooms] = useLoad(() => get('/rooms'));
  const refresh = () => { reload(); reloadRooms(); };
  const [pass] = useLoad(() => (user.role === 'STUDENT' ? get('/allocations/mine') : Promise.resolve(null)));
  const [pick, setPick] = useState({});
  const [form, setForm] = useState({ preferred_block_id: '', note: '' });
  const act = useAction();
  const free = (rooms || []).filter((r) => r.status === 'VACANT' || r.status === 'PARTIAL');

  return (
    <>
      <Head title="Room applications" sub={staff ? 'Review requests and assign a bed' : 'Apply for a bed and download your allocation pass'} />
      {pass && (
        <div className="card pass">
          <div className="muted">Allocation pass</div><b>{pass.pass_code}</b>
          <div>{pass.block_name} · Room {pass.room_number} · Floor {pass.floor} · Bed {pass.bed_no}</div>
          <button className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => window.print()}>Print / save as PDF</button>
        </div>
      )}
      {user.role === 'STUDENT' && !pass && (
        <div className="card">
          <h2>Apply for a room</h2>
          <form className="form" onSubmit={(e) => { e.preventDefault(); act(() => post('/applications', form), 'Application submitted', refresh); }}>
            <Field label="Preferred block"><select value={form.preferred_block_id} onChange={(e) => setForm({ ...form, preferred_block_id: e.target.value })}><option value="">No preference</option>{(blocks || []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
            <Field label="Note"><input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
            <button className="btn">Submit application</button>
          </form>
        </div>
      )}
      <div className="card">
        <Table rows={apps || []} cols={[
          { h: 'Student', r: (a) => <><b>{a.student_name}</b><div className="muted">{a.admission_no}</div></> },
          { h: 'Preference', r: (a) => a.preferred_block || '—' }, { h: 'Note', r: (a) => a.note || '' },
          { h: 'Applied', r: (a) => fmtDate(a.created_at) }, { h: 'Status', r: (a) => <Badge v={a.status} /> },
          ...(staff ? [{ h: 'Decision', r: (a) => a.status === 'PENDING' && (
            <div style={{ display: 'flex', gap: 6 }}>
              <select aria-label="Room" value={pick[a.id] || ''} onChange={(e) => setPick({ ...pick, [a.id]: e.target.value })} style={{ width: 150 }}>
                <option value="">Room…</option>{free.map((r) => <option key={r.id} value={r.id}>{r.block_name} {r.room_number} ({r.capacity - r.occupied} free)</option>)}
              </select>
              <button className="btn sm" disabled={!pick[a.id]} onClick={() => act(() => post(`/applications/${a.id}/decision`, { decision: 'APPROVE', room_id: pick[a.id] }), (r) => `Approved. Pass ${r.pass_code}`, refresh)}>Approve</button>
              <button className="btn danger sm" onClick={() => act(() => post(`/applications/${a.id}/decision`, { decision: 'REJECT' }), 'Rejected', reload)}>Reject</button>
            </div>) }] : []),
        ]} />
      </div>
    </>
  );
}
