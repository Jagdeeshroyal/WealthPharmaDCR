import { requireUser } from '@/lib/auth';
import { all, inList, subordinateIds } from '@/lib/db';
import { fmtDate } from '@/lib/dates';
import DoctorForm from './DoctorForm';
import DoctorDecision from './DoctorDecision';

interface DocRow { id: number; first_name: string; last_name: string; specialization: string; town: string; dob: string | null; anniversary: string | null; status: string; added_by: string }

const SELECT = `SELECT d.*, t.name AS town, u.name AS added_by FROM doctors d JOIN towns t ON t.id = d.town_id JOIN users u ON u.id = d.created_by`;

export default async function DoctorsPage({ searchParams }: { searchParams: Promise<{ town?: string }> }) {
  const user = await requireUser();
  const { town } = await searchParams;
  const isManager = user.role === 'MANAGER';
  const towns = await all<{ id: number; name: string; district: string }>('SELECT id, name, district FROM towns ORDER BY name');
  const townId = towns.some((t) => String(t.id) === town) ? Number(town) : null;

  const teamIds = isManager ? await subordinateIds(user.id) : [];
  const [pending, mine, approved] = await Promise.all([
    teamIds.length ? all<DocRow>(`${SELECT} WHERE d.status = 'PENDING' AND d.created_by IN (${inList(teamIds.length)}) ORDER BY d.created_at`, ...teamIds) : [],
    !isManager ? all<DocRow>(`${SELECT} WHERE d.created_by = ? AND d.status != 'APPROVED' ORDER BY d.created_at DESC`, user.id) : [],
    townId ? all<DocRow>(`${SELECT} WHERE d.status = 'APPROVED' AND d.town_id = ? ORDER BY d.first_name, d.last_name`, townId)
      : all<DocRow>(`${SELECT} WHERE d.status = 'APPROVED' ORDER BY t.name, d.first_name, d.last_name`),
  ]);

  const docTable = (rows: DocRow[], extra?: (d: DocRow) => React.ReactNode, emptyText = 'No doctors.') => (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Name</th><th>Specialization</th><th>Town</th><th>DOB</th><th>Anniversary</th><th>Added by</th>{extra && <th></th>}</tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={extra ? 7 : 6} className="empty">{emptyText}</td></tr>}
          {rows.map((d) => (
            <tr key={d.id}>
              <td>Dr. {d.first_name} {d.last_name}</td><td>{d.specialization}</td><td>{d.town}</td><td>{fmtDate(d.dob)}</td><td>{fmtDate(d.anniversary)}</td><td>{d.added_by}</td>
              {extra && <td>{extra(d)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="stack">
      <div className="page-head">
        <h1>Doctors</h1>
        <p>{isManager ? 'Doctors you add are listed right away. Review doctors added by your team.' : 'New doctors appear in the DCR list after your manager approves them.'}</p>
      </div>

      {isManager && (
        <section>
          <h2>Pending approval ({pending.length})</h2>
          {docTable(pending, (d) => <DoctorDecision id={d.id} />, 'Nothing waiting for approval.')}
        </section>
      )}

      <section className="wp-card">
        <h2>Add doctor</h2>
        {towns.length ? <DoctorForm towns={towns} /> : <p className="muted">A manager must add a town before doctors can be added.</p>}
      </section>

      {!isManager && mine.length > 0 && (
        <section>
          <h2>My submissions</h2>
          {docTable(mine, (d) => <span className={`badge ${d.status}`}>{d.status}</span>)}
        </section>
      )}

      <section>
        <div className="row" style={{ marginBottom: 16 }}>
          <h2 style={{ margin: 0 }}>Approved doctors ({approved.length})</h2>
          <span className="spacer" />
          <form className="row">
            <select name="town" className="wp-input" defaultValue={townId ?? ''} aria-label="Filter by town" style={{ width: 220 }}>
              <option value="">All towns</option>
              {towns.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <button className="wp-button outline sm">FILTER</button>
          </form>
        </div>
        {docTable(approved)}
      </section>
    </div>
  );
}
