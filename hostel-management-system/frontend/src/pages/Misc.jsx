import { useState } from 'react';
import { get, post, fmtDate, STAFF } from '../api.js';
import { Head, Field, Table, useLoad, useAction } from '../ui.jsx';

export function Announcements({ user }) {
  const [rows, reload] = useLoad(() => get('/announcements'));
  const [f, setF] = useState({ title: '', body: '' });
  const act = useAction();
  return (
    <>
      <Head title="Announcements" sub="Notices, rules and mess schedules" />
      {STAFF.includes(user.role) && (
        <div className="card">
          <form className="form" onSubmit={(e) => { e.preventDefault(); act(() => post('/announcements', f), 'Posted', () => { setF({ title: '', body: '' }); reload(); }); }}>
            <Field label="Title"><input required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
            <Field label="Message"><input required value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
            <button className="btn">Post</button>
          </form>
        </div>
      )}
      <div className="card">
        {(rows || []).map((a) => (
          <div key={a.id} style={{ marginBottom: 14 }}><b>{a.title}</b> <span className="muted">· {a.author} · {fmtDate(a.created_at)}</span><div>{a.body}</div></div>
        ))}
        {rows && !rows.length && <p className="muted">No announcements.</p>}
      </div>
    </>
  );
}

export function Audit() {
  const [rows] = useLoad(() => get('/audit'));
  return (
    <>
      <Head title="Audit log" sub="Immutable record of allocations, payments, leave decisions and account changes" />
      <div className="card">
        <Table rows={rows || []} cols={[
          { h: 'When', r: (a) => fmtDate(a.created_at) }, { h: 'Actor', r: (a) => a.actor || 'system' },
          { h: 'Action', r: (a) => <b>{a.action}</b> }, { h: 'Entity', r: (a) => `${a.entity} #${a.entity_id ?? ''}` },
          { h: 'Detail', r: (a) => <code style={{ fontSize: '.8rem' }}>{a.detail}</code> },
        ]} />
      </div>
    </>
  );
}
