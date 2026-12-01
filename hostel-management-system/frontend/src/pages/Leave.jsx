import { useState } from 'react';
import { get, post, fmtDate, STAFF } from '../api.js';
import { Head, Field, Table, Badge, useLoad, useAction } from '../ui.jsx';

const Y = (v) => (v === '*' ? '—' : v ? 'T' : 'F');

export function Leave({ user }) {
  const staff = STAFF.includes(user.role);
  const [rows, reload] = useLoad(() => get('/leave'));
  const [rules] = useLoad(() => get('/leave/rules'));
  const [f, setF] = useState({ destination: '', reason: '', depart_at: '', return_at: '', parent_consent: false });
  const [result, setResult] = useState(null);
  const act = useAction();

  return (
    <>
      <Head title="Leave & gate pass" sub="Decision table: fees clear + parent consent + before curfew → auto-approved" />
      {user.role === 'STUDENT' && (
        <div className="card">
          <h2>Request leave</h2>
          <form className="form" onSubmit={async (e) => { e.preventDefault(); const r = await act(() => post('/leave', f), null, reload); if (r) setResult(r); }}>
            <Field label="Destination"><input required value={f.destination} onChange={(e) => setF({ ...f, destination: e.target.value })} /></Field>
            <Field label="Reason"><input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
            <Field label="Departure"><input type="datetime-local" required value={f.depart_at} onChange={(e) => setF({ ...f, depart_at: e.target.value })} /></Field>
            <Field label="Return"><input type="datetime-local" required value={f.return_at} onChange={(e) => setF({ ...f, return_at: e.target.value })} /></Field>
            <label className="check"><input type="checkbox" checked={f.parent_consent} onChange={(e) => setF({ ...f, parent_consent: e.target.checked })} /> Parent has consented</label>
            <button className="btn">Submit</button>
          </form>
          {result && <div className="note"><Badge v={result.status} /> {result.note} {result.gate_pass && <b> Gate pass: {result.gate_pass}</b>}</div>}
        </div>
      )}
      <div className="card">
        <Table rows={rows || []} empty="No leave requests." cols={[
          ...(staff ? [{ h: 'Student', r: (l) => <>{l.student_name}<div className="muted">{l.admission_no}</div></> }] : []),
          { h: 'Destination', r: (l) => <><b>{l.destination}</b><div className="muted">{l.reason}</div></> },
          { h: 'Out → In', r: (l) => `${fmtDate(l.depart_at)} → ${fmtDate(l.return_at)}` },
          { h: 'C1 C2 C3', r: (l) => <code>{Y(l.fee_clear)} {Y(l.parent_consent)} {Y(l.before_curfew)}</code> },
          { h: 'Status', r: (l) => <Badge v={l.status} /> },
          { h: 'Gate pass', r: (l) => (l.gate_pass ? <code>{l.gate_pass}</code> : <span className="muted" title={l.decision_note}>{l.decision_note?.slice(0, 40)}</span>) },
          ...(staff ? [{ h: 'Decision', r: (l) => l.status === 'PENDING_REVIEW' && (
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="btn sm" onClick={() => act(() => post(`/leave/${l.id}/decision`, { decision: 'APPROVE' }), 'Approved, gate pass issued', reload)}>Approve</button>
              <button className="btn danger sm" onClick={() => act(() => post(`/leave/${l.id}/decision`, { decision: 'REJECT' }), 'Rejected', reload)}>Reject</button>
            </div>) }] : []),
        ]} />
      </div>
      {rules && (
        <div className="card">
          <h2>Decision table in force</h2>
          <p className="muted">C1 = fees up to date · C2 = parent consent · C3 = departure before {rules.curfew} curfew</p>
          <div className="scroll"><table className="dt">
            <thead><tr><th>Rule</th><th>C1</th><th>C2</th><th>C3</th><th>Outcome</th></tr></thead>
            <tbody>{rules.table.map((r) => <tr key={r.rule}><td>{r.rule}</td><td>{Y(r.feeClear)}</td><td>{Y(r.parentConsent)}</td><td>{Y(r.beforeCurfew)}</td><td><Badge v={r.outcome} /></td></tr>)}</tbody>
          </table></div>
        </div>
      )}
    </>
  );
}
