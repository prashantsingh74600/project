import { useState } from 'react';
import { get, post, money, fmtDate } from '../api.js';
import { Head, Field, Table, Badge, useLoad, useAction } from '../ui.jsx';

export function Billing({ user }) {
  const fin = ['ADMIN', 'FINANCE'].includes(user.role);
  const [inv, reload] = useLoad(() => get('/invoices'));
  const [pays, reloadPays] = useLoad(() => get('/payments'));
  const [res] = useLoad(() => (fin ? get('/residents') : Promise.resolve([])), [fin]);
  const [method, setMethod] = useState('UPI');
  const [f, setF] = useState({ student_id: '', all_residents: false, category: 'RENT', amount: 4500, due_date: '', description: '' });
  const act = useAction();
  const refresh = () => { reload(); reloadPays(); };

  return (
    <>
      <Head title="Billing" sub="Invoices, payments and automatic late fees (2% per overdue week, max 20%)">
        {user.role !== 'WARDEN' && (
          <select aria-label="Payment method" value={method} onChange={(e) => setMethod(e.target.value)} style={{ width: 160 }}>
            <option value="UPI">UPI</option><option value="CARD">Card</option><option value="BANK_TRANSFER">Bank transfer</option>
          </select>
        )}
      </Head>
      <div className="card">
        <h2>Invoices</h2>
        <Table rows={inv || []} cols={[
          ...(user.role !== 'STUDENT' ? [{ h: 'Student', r: (i) => i.student_name }] : []),
          { h: 'Category', r: (i) => <>{i.category}<div className="muted">{i.description}</div></> },
          { h: 'Due', r: (i) => i.due_date }, { h: 'Amount', r: (i) => money(i.amount) },
          { h: 'Late fee', r: (i) => (i.late_fee ? <span style={{ color: 'var(--bad)' }}>{money(i.late_fee)}</span> : '—') },
          { h: 'Total', r: (i) => <b>{money(i.total)}</b> },
          { h: 'Status', r: (i) => (i.overdue ? <Badge v="OVERDUE" tone="bad" /> : <Badge v={i.status} />) },
          { h: '', r: (i) => i.status === 'UNPAID' && user.role !== 'WARDEN' && (
            <button className="btn sm" onClick={() => act(() => post(`/invoices/${i.id}/pay`, { method }), (r) => `Paid. Receipt ${r.receipt_no}`, refresh)}>Pay {money(i.total)}</button>) },
        ]} />
      </div>
      <div className="card">
        <h2>Payment receipts</h2>
        <Table rows={pays || []} empty="No payments yet." cols={[
          { h: 'Receipt', r: (p) => <code>{p.receipt_no}</code> }, ...(user.role !== 'STUDENT' ? [{ h: 'Student', r: (p) => p.student_name }] : []),
          { h: 'For', r: (p) => p.category }, { h: 'Amount', r: (p) => money(p.amount) }, { h: 'Method', r: (p) => p.method.replace('_', ' ') }, { h: 'Paid', r: (p) => fmtDate(p.paid_at) },
        ]} />
      </div>
      {fin && (
        <div className="card">
          <h2>Issue invoice</h2>
          <form className="form" onSubmit={(e) => { e.preventDefault(); act(() => post('/invoices', f), (r) => `${r.created} invoice(s) issued`, refresh); }}>
            <Field label="Student"><select disabled={f.all_residents} required={!f.all_residents} value={f.student_id} onChange={(e) => setF({ ...f, student_id: e.target.value })}><option value="">Select…</option>{(res || []).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</select></Field>
            <Field label="Category"><select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{['RENT', 'MESS', 'DEPOSIT', 'UTILITY', 'FINE'].map((c) => <option key={c}>{c}</option>)}</select></Field>
            <Field label="Amount (₹)"><input type="number" min="1" required value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
            <Field label="Due date"><input type="date" required value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} /></Field>
            <Field label="Description"><input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
            <label className="check"><input type="checkbox" checked={f.all_residents} onChange={(e) => setF({ ...f, all_residents: e.target.checked })} /> Bill all current residents</label>
            <button className="btn">Issue</button>
          </form>
        </div>
      )}
    </>
  );
}
