import { get, money, fmtDate } from '../api.js';
import { Head, Table, useLoad, Badge } from '../ui.jsx';

const Stat = ({ v, l, alert }) => <div className={'stat' + (alert ? ' alert' : '')}><b>{v}</b><span>{l}</span></div>;

export function Dashboard({ user, go }) {
  const [d] = useLoad(() => get('/dashboard'));
  const [news] = useLoad(() => get('/announcements'));
  if (!d) return null;

  return (
    <>
      <Head title={`Welcome, ${user.full_name.split(' ')[0]}`} sub="Here is where things stand today." />
      {d.role === 'STUDENT' ? (
        <>
          <div className="stats">
            <Stat v={d.bed ? `${d.bed.block_name} · ${d.bed.room_number}` : 'Not allocated'} l={d.bed ? `Floor ${d.bed.floor}, bed ${d.bed.bed_no}` : 'Apply under Room applications'} />
            <Stat v={money(d.dues)} l="Outstanding dues" alert={d.dues > 0} />
            <Stat v={d.openTickets} l="Open maintenance tickets" />
            <Stat v={d.pendingLeaves} l="Leave requests pending" />
          </div>
          {d.dues > 0 && <div className="note">You have unpaid dues. Overdue dues add late fees and block leave approval. <button className="btn sm" onClick={() => go('billing')}>Pay now</button></div>}
        </>
      ) : (
        <>
          <div className="stats">
            <Stat v={`${d.occupancyPct}%`} l={`Occupancy (${d.occupied}/${d.totalBeds} beds)`} />
            <Stat v={d.vacant} l="Vacant beds" />
            <Stat v={d.residents} l="Active residents" />
            <Stat v={d.pendingApplications} l="Room applications pending" />
            <Stat v={d.pendingLeaves} l="Leave requests to review" />
            <Stat v={d.openTickets} l="Open tickets" />
            <Stat v={d.slaBreaches} l="SLA breaches" alert={d.slaBreaches > 0} />
            <Stat v={money(d.unpaidTotal)} l="Unpaid (incl. late fees)" alert={d.unpaidTotal > 0} />
            <Stat v={money(d.collectedTotal)} l="Collected to date" />
          </div>
          <div className="card">
            <h2>Occupancy by block</h2>
            {d.byBlock.map((b) => (
              <div key={b.name} style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><b>{b.name}</b><span className="muted">{b.occupied} / {b.beds} beds</span></div>
                <div className="bar" role="progressbar" aria-valuenow={b.occupied} aria-valuemax={b.beds}><i style={{ width: `${(b.occupied / b.beds) * 100}%` }} /></div>
              </div>
            ))}
          </div>
        </>
      )}
      <div className="card">
        <h2>Announcements</h2>
        <Table rows={news || []} empty="No announcements." cols={[
          { h: 'Title', r: (a) => <b>{a.title}</b> }, { h: 'Message', r: (a) => a.body }, { h: 'Posted', r: (a) => fmtDate(a.created_at) },
        ]} />
      </div>
    </>
  );
}
