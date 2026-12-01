import { useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { get, post, STAFF } from './api.js';
import { ToastProvider, useToast, ErrorBoundary } from './ui.jsx';
import { Account, Users } from './pages/Account.jsx';
import { Dashboard } from './pages/Dashboard.jsx';
import { Rooms } from './pages/Rooms.jsx';
import { Residents } from './pages/Residents.jsx';
import { Applications } from './pages/Applications.jsx';
import { Billing } from './pages/Billing.jsx';
import { Tickets } from './pages/Tickets.jsx';
import { Leave } from './pages/Leave.jsx';
import { Announcements, Audit } from './pages/Misc.jsx';

const PAGES = [
  { id: 'dashboard', label: 'Dashboard', C: Dashboard, roles: null },
  { id: 'rooms', label: 'Rooms', C: Rooms, roles: null },
  { id: 'residents', label: 'Residents', C: Residents, roles: [...STAFF, 'FINANCE'] },
  { id: 'applications', label: 'Room applications', C: Applications, roles: ['STUDENT', ...STAFF] },
  { id: 'billing', label: 'Billing', C: Billing, roles: null },
  { id: 'tickets', label: 'Maintenance', C: Tickets, roles: ['STUDENT', ...STAFF] },
  { id: 'leave', label: 'Leave & gate pass', C: Leave, roles: ['STUDENT', ...STAFF] },
  { id: 'news', label: 'Announcements', C: Announcements, roles: null },
  { id: 'users', label: 'Staff & users', C: Users, roles: ['ADMIN'] },
  { id: 'audit', label: 'Audit log', C: Audit, roles: ['ADMIN'] },
  { id: 'account', label: 'My account', C: Account, roles: null },
];

function Login({ onLogin }) {
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { onLogin((await post('/auth/login', { email: email.trim(), password })).user); }
    catch (err) { toast(err.message, true); setBusy(false); }
  };
  const demo = (e, p) => { setEmail(e); setPassword(p); };
  return (
    <div className="login">
      <form className="card" onSubmit={submit}>
        <div className="brand"><i /> Hostel Management System</div>
        <div style={{ display: 'grid', gap: 12 }}>
          <div><label htmlFor="em">Email</label><input id="em" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></div>
          <div><label htmlFor="pw">Password</label><input id="pw" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
          <button className="btn" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </div>
        <div className="hint">Demo accounts:<br />
          <button type="button" onClick={() => demo('admin@hms.edu', 'Admin@123')}>Admin</button>
          <button type="button" onClick={() => demo('warden@hms.edu', 'Warden@123')}>Warden</button>
          <button type="button" onClick={() => demo('finance@hms.edu', 'Finance@123')}>Finance</button>
          <button type="button" onClick={() => demo('student1@hms.edu', 'Student@123')}>Student</button>
        </div>
      </form>
    </div>
  );
}

function App() {
  const toast = useToast();
  const [user, setUser] = useState(undefined); // undefined = checking session
  const [page, setPage] = useState(() => location.hash.slice(1) || 'dashboard');
  useEffect(() => { get('/auth/me').then((r) => setUser(r.user)).catch(() => setUser(null)); }, []);
  useEffect(() => { location.hash = page; }, [page]);
  useEffect(() => {
    const expired = () => { setUser((u) => { if (u) toast('Your session expired. Please sign in again.', true); return null; }); };
    window.addEventListener('hms:unauthorized', expired);
    return () => window.removeEventListener('hms:unauthorized', expired);
  }, [toast]);

  if (user === undefined) return null;
  if (!user) return <Login onLogin={(u) => { setUser(u); setPage('dashboard'); }} />;

  const visible = PAGES.filter((p) => !p.roles || p.roles.includes(user.role));
  const current = visible.find((p) => p.id === page) || visible[0];
  const logout = async () => { await post('/auth/logout'); setUser(null); };

  return (
    <div className="shell">
      <nav className="side" aria-label="Main">
        <div className="brand"><i /> HMS</div>
        {visible.map((p) => (
          <button key={p.id} className={'nav' + (p.id === current.id ? ' on' : '')} onClick={() => setPage(p.id)}>{p.label}</button>
        ))}
        <div className="me">
          <b>{user.full_name}</b><br /><span className="muted">{user.role}</span><br />
          <button className="btn ghost sm" style={{ marginTop: 8 }} onClick={logout}>Sign out</button>
        </div>
      </nav>
      <main className="main"><ErrorBoundary key={current.id} onReset={() => setPage('dashboard')}><current.C user={user} go={setPage} /></ErrorBoundary></main>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<ToastProvider><App /></ToastProvider>);
