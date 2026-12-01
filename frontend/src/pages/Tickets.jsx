import { useState } from 'react';
import { get, post, patch, fmtDate, STAFF } from '../api.js';
import { Head, Field, Table, Badge, useLoad, useAction } from '../ui.jsx';

const CATS = ['ELECTRICAL', 'PLUMBING', 'CARPENTER', 'WIFI', 'CLEANLINESS', 'OTHER'];
const SLA = { CRITICAL: '4h', HIGH: '24h', MEDIUM: '72h', LOW: '7d' };

export function Tickets({ user }) {
  const staff = STAFF.includes(user.role);
  const [rows, reload] = useLoad(() => get('/tickets'));
  const [f, setF] = useState({ category: 'ELECTRICAL', priority: 'MEDIUM', description: '' });
  const act = useAction();

  return (
    <>
      <Head title="Maintenance & grievances" sub="Tickets are tracked against an SLA based on priority" />
      {user.role === 'STUDENT' && (
        <div className="card">
          <h2>Report an issue</h2>
          <form className="form" onSubmit={(e) => { e.preventDefault(); act(() => post('/tickets', f), (r) => `Ticket ${r.tracking_id} created`, () => { setF({ ...f, description: '' }); reload(); }); }}>
            <Field label="Category"><select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></Field>
            <Field label="Priority"><select value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>{Object.keys(SLA).map((p) => <option key={p} value={p}>{p} (SLA {SLA[p]})</option>)}</select></Field>
            <Field label="Description"><input required value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
            <button className="btn">Submit</button>
          </form>
        </div>
      )}
      <div className="card">
        <Table rows={rows || []} cols={[
          { h: 'Tracking ID', r: (t) => <code>{t.tracking_id}</code> },
          ...(staff ? [{ h: 'Student / room', r: (t) => <>{t.student_name}<div className="muted">{t.block_name} {t.room_number}</div></> }] : []),
          { h: 'Issue', r: (t) => <><b>{t.category}</b><div>{t.description}</div></> },
          { h: 'Priority', r: (t) => <Badge v={t.priority} /> },
          { h: 'SLA due', r: (t) => <>{fmtDate(t.sla_due_at)}{t.sla_breached ? <> <Badge v="BREACHED" tone="bad" /></> : null}</> },
          { h: 'Status', r: (t) => <Badge v={t.status} /> },
          { h: staff ? 'Update' : 'Feedback', r: (t) => staff ? (
            t.status !== 'CLOSED' && (
              <select aria-label="Set status" value={t.status} onChange={(e) => act(() => patch('/tickets/' + t.id, { status: e.target.value }), 'Updated', reload)} style={{ width: 130 }}>
                <option value="OPEN">Open</option><option value="IN_PROGRESS">In progress</option><option value="RESOLVED">Resolved</option>
              </select>)
          ) : t.status === 'RESOLVED' ? (
            <select aria-label="Rate" defaultValue="" onChange={(e) => act(() => post(`/tickets/${t.id}/feedback`, { rating: +e.target.value }), 'Thanks for the feedback', reload)} style={{ width: 130 }}>
              <option value="" disabled>Rate & close…</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{'★'.repeat(n)}</option>)}
            </select>
          ) : t.rating ? '★'.repeat(t.rating) : '' },
        ]} />
      </div>
    </>
  );
}
