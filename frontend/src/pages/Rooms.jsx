import { useState } from 'react';
import { get, post, patch, money, STAFF } from '../api.js';
import { Head, Field, Badge, useLoad, useAction } from '../ui.jsx';

export function Rooms({ user }) {
  const staff = STAFF.includes(user.role);
  const [rooms, reload] = useLoad(() => get('/rooms'));
  const [blocks, reloadBlocks] = useLoad(() => get('/blocks'));
  const [residents, reloadResidents] = useLoad(() => (staff ? get('/residents') : Promise.resolve([])), [staff]);
  const [sel, setSel] = useState(null);
  const [detail, setDetail] = useState(null);
  const [block, setBlock] = useState('');
  const [form, setForm] = useState({ block_id: '', floor: 1, room_number: '', capacity: 2, monthly_rent: 4500 });
  const [studentId, setStudentId] = useState('');
  const act = useAction();

  const open = async (r) => { setSel(r.id); setDetail(await get('/rooms/' + r.id)); };
  const refresh = async () => { reloadResidents(); await reload(); if (sel) setDetail(await get('/rooms/' + sel)); };
  const list = (rooms || []).filter((r) => !block || String(r.block_id) === block);
  const unhoused = (residents || []).filter((s) => s.status === 'ACTIVE' && !s.room_number);

  return (
    <>
      <Head title="Rooms & beds" sub="Block → floor → room → bed">
        <select aria-label="Filter by block" value={block} onChange={(e) => setBlock(e.target.value)} style={{ width: 170 }}>
          <option value="">All blocks</option>{(blocks || []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </Head>

      <div className="card">
        <div className="rooms">
          {list.map((r) => (
            <button key={r.id} className={`room ${r.status.toLowerCase()}${sel === r.id ? ' sel' : ''}`} onClick={() => open(r)}>
              <b>{r.block_name} · {r.room_number}</b>
              <div className="muted" style={{ fontSize: '.8rem' }}>Floor {r.floor} · {money(r.monthly_rent)}/mo</div>
              <div className="beds">{Array.from({ length: r.capacity }, (_, i) => <i key={i} className={i < r.occupied ? 'on' : ''} />)}</div>
              <div style={{ marginTop: 6 }}><Badge v={r.status} /></div>
            </button>
          ))}
        </div>
      </div>

      {detail && (
        <div className="card">
          <h2>{detail.block_name} · Room {detail.room_number} <Badge v={detail.maintenance ? 'MAINTENANCE' : 'ACTIVE'} tone={detail.maintenance ? 'bad' : 'ok'} /></h2>
          <ul>{detail.beds.map((b) => <li key={b.id}>Bed {b.bed_no}: {b.student_name ? <b>{b.student_name}</b> : <span className="muted">vacant</span>}</li>)}</ul>
          {staff && (
            <div className="form" style={{ marginTop: 12 }}>
              <Field label="Allocate a resident to this room">
                <select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
                  <option value="">Select resident without a bed…</option>
                  {unhoused.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.admission_no})</option>)}
                </select>
              </Field>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn" disabled={!studentId} onClick={() => act(() => post('/allocations', { student_id: studentId, room_id: detail.id }), (r) => `Allocated. Pass ${r.pass_code}`, () => { setStudentId(''); refresh(); })}>Allocate</button>
                <button className="btn ghost" onClick={() => act(() => patch('/rooms/' + detail.id, { maintenance: !detail.maintenance }), 'Room updated', refresh)}>{detail.maintenance ? 'End maintenance' : 'Mark maintenance'}</button>
              </div>
            </div>
          )}
        </div>
      )}

      {staff && (
        <div className="card">
          <h2>Add a room</h2>
          <form className="form" onSubmit={(e) => { e.preventDefault(); act(() => post('/rooms', { ...form, block_id: form.block_id || blocks[0]?.id }), 'Room created', reload); }}>
            <Field label="Block"><select value={form.block_id} onChange={(e) => setForm({ ...form, block_id: e.target.value })}>{(blocks || []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
            <Field label="Floor"><input type="number" min="0" value={form.floor} onChange={(e) => setForm({ ...form, floor: e.target.value })} /></Field>
            <Field label="Room number"><input required value={form.room_number} onChange={(e) => setForm({ ...form, room_number: e.target.value })} /></Field>
            <Field label="Beds"><input type="number" min="1" max="10" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} /></Field>
            <Field label="Monthly rent (₹)"><input type="number" min="0" value={form.monthly_rent} onChange={(e) => setForm({ ...form, monthly_rent: e.target.value })} /></Field>
            <button className="btn">Create room</button>
          </form>
          <form className="form" style={{ marginTop: 16 }} onSubmit={(e) => { e.preventDefault(); const n = e.target.name.value; act(() => post('/blocks', { name: n }), 'Block added', () => { e.target.reset(); reloadBlocks(); }); }}>
            <Field label="New block name"><input name="name" required /></Field><button className="btn ghost">Add block</button>
          </form>
        </div>
      )}
    </>
  );
}
