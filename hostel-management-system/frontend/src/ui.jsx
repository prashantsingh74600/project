import { Component, createContext, useContext, useState, useCallback, useEffect } from 'react';

const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [t, setT] = useState(null);
  const show = useCallback((msg, err = false) => {
    setT({ msg, err });
    setTimeout(() => setT(null), 3500);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {t && <div className={'toast' + (t.err ? ' err' : '')} role="status">{t.msg}</div>}
    </ToastCtx.Provider>
  );
}

const TONE = {
  ok: ['PAID', 'APPROVED', 'AUTO_APPROVED', 'RESOLVED', 'CLOSED', 'VACANT', 'ACTIVE'],
  warn: ['PENDING', 'PENDING_REVIEW', 'PARTIAL', 'MEDIUM', 'IN_PROGRESS', 'UNPAID'],
  bad: ['REJECTED', 'FULL', 'CRITICAL', 'HIGH', 'MAINTENANCE', 'OPEN', 'CHECKED_OUT', 'VACATED'],
  info: ['LOW'],
};
export function Badge({ v, tone }) {
  const t = tone || Object.keys(TONE).find((k) => TONE[k].includes(v)) || '';
  return <span className={'badge ' + t}>{String(v).replace(/_/g, ' ')}</span>;
}

export function Head({ title, sub, children }) {
  return (
    <div className="head">
      <div><h1>{title}</h1>{sub && <div className="muted">{sub}</div>}</div>
      <div className="right">{children}</div>
    </div>
  );
}

export function Field({ label, children }) {
  return <div><label>{label}</label>{children}</div>;
}

export function Table({ cols, rows, empty = 'Nothing here yet.' }) {
  if (!rows.length) return <p className="muted">{empty}</p>;
  return (
    <div className="scroll">
      <table>
        <thead><tr>{cols.map((c) => <th key={c.h}>{c.h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.id ?? i}>{cols.map((c) => <td key={c.h}>{c.r(r)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

/** Fetch-on-mount hook with reload + error toast. */
export function useLoad(loader, deps = []) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const reload = useCallback(() => loader().then(setData).catch((e) => toast(e.message, true)), deps); // eslint-disable-line
  useEffect(() => { reload(); }, [reload]);
  return [data, reload];
}

/** Run an async action, toast result, then refresh. */
export function useAction() {
  const toast = useToast();
  return async (fn, okMsg, after) => {
    try { const r = await fn(); if (okMsg) toast(typeof okMsg === 'function' ? okMsg(r) : okMsg); after && after(r); return r; }
    catch (e) { toast(e.message, true); }
  };
}

export class ErrorBoundary extends Component {
  state = { err: null };
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch(err) { console.error(err); }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="card" role="alert">
        <h2>Something went wrong on this page</h2>
        <p className="muted">{String(this.state.err.message || this.state.err)}</p>
        <button className="btn" onClick={() => { this.setState({ err: null }); this.props.onReset && this.props.onReset(); }}>Back to dashboard</button>
      </div>
    );
  }
}
