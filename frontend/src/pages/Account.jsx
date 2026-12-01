import { useState } from 'react';
import { get, post, patch, fmtDate } from '../api.js';
import { Head, Field, Table, Badge, useLoad, useAction } from '../ui.jsx';

export function Account({ user }) {
  const [f, setF] = useState({ current_password: '', new_password: '', confirm: '' });
  const act = useAction();
  const mismatch = f.confirm && f.new_password !== f.confirm;
  return (
    <>
      <Head title="My account" sub={`${user.full_name} · ${user.email} · ${user.role}`} />
      <div className="card">
        <h2>Change password</h2>
        <form className="form" onSubmit={(e) => { e.preventDefault(); if (mismatch) return;
          act(() => post('/auth/password', { current_password: f.current_password, new_password: f.new_password }), 'Password changed', () => setF({ current_password: '', new_password: '', confirm: '' })); }}>
          <Field label="Current password"><input type="password" required autoComplete="current-password" value={f.current_password} onChange={(e) => setF({ ...f, current_password: e.target.value })} /></Field>
          <Field label="New password (8+ chars, letter and number)"><input type="password" required minLength="8" autoComplete="new-password" value={f.new_password} onChange={(e) => setF({ ...f, new_password: e.target.value })} /></Field>
          <Field label="Confirm new password"><input type="password" required autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} />{mismatch && <span style={{ color: 'var(--bad)', fontSize: '.8rem' }}>Passwords do not match</span>}</Field>
          <button className="btn" disabled={mismatch}>Update password</button>
        </form>
      </div>
    </>
  );
}

export function Users({ user }) {
  const [rows, reload] = useLoad(() => get('/users'));
  const [f, setF] = useState({ full_name: '', email: '', role: 'WARDEN', password: '' });
  const act = useAction();
  return (
    <>
      <Head title="Staff & users" sub="Create staff accounts, deactivate users, reset passwords" />
      <div className="card">
        <Table rows={rows || []} cols={[
          { h: 'Name', r: (u) => <><b>{u.full_name}</b><div className="muted">{u.email}</div></> },
          { h: 'Role', r: (u) => <Badge v={u.role} tone="info" /> },
          { h: 'Status', r: (u) => <Badge v={u.active ? 'ACTIVE' : 'DISABLED'} tone={u.active ? 'ok' : 'bad'} /> },
          { h: 'Created', r: (u) => fmtDate(u.created_at) },
          { h: '', r: (u) => u.id !== user.id && (
            <div style={{ display: 'flex', gap: 6 }}>
              <button className="btn ghost sm" onClick={() => act(() => patch('/users/' + u.id, { active: !u.active }), u.active ? 'User deactivated' : 'User activated', reload)}>{u.active ? 'Deactivate' : 'Activate'}</button>
              <button className="btn ghost sm" onClick={() => { const pw = prompt(`New password for ${u.full_name} (8+ chars, letter and number):`); if (pw) act(() => patch('/users/' + u.id, { password: pw }), 'Password reset'); }}>Reset password</button>
            </div>) },
        ]} />
      </div>
      <div className="card">
        <h2>Add staff account</h2>
        <p className="muted">Students are created from the Residents page.</p>
        <form className="form" onSubmit={(e) => { e.preventDefault(); act(() => post('/users', f), 'Account created', () => { setF({ full_name: '', email: '', role: 'WARDEN', password: '' }); reload(); }); }}>
          <Field label="Full name"><input required value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
          <Field label="Email"><input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Role"><select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}><option value="WARDEN">Warden</option><option value="FINANCE">Finance</option><option value="ADMIN">Admin</option></select></Field>
          <Field label="Initial password"><input type="password" required minLength="8" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
          <button className="btn">Create</button>
        </form>
      </div>
    </>
  );
}
