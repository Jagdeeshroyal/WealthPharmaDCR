import { requireUser } from '@/lib/auth';
import { all, inList, subordinateIds } from '@/lib/db';
import { approvedDoctors, DOCTOR_SELECT as SELECT, type DocRow } from '@/lib/doctors';
import { fmtDate, ymd } from '@/lib/dates';
import type { CleanDoctor } from '@/lib/doctorRules';
import DoctorForm from './DoctorForm';
import DoctorDecision from './DoctorDecision';
import DoctorFilter from './DoctorFilter';
import DoctorUpload from './DoctorUpload';
import EditDoctor from './EditDoctor';
import DeleteDoctor from './DeleteDoctor';
import UploadReview, { type PendingUpload } from './UploadReview';

const inr = (n: number) => n.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

export default async function DoctorsPage({ searchParams }: { searchParams: Promise<{ town?: string; q?: string }> }) {
  const user = await requireUser();
  const { town, q } = await searchParams;
  const isManager = user.role === 'MANAGER';
  const towns = await all<{ id: number; name: string; district: string }>("SELECT t.id, CASE WHEN p.id IS NULL THEN t.name ELSE p.name || ' › ' || t.name END AS name, t.district FROM towns t LEFT JOIN towns p ON p.id = t.parent_town_id ORDER BY 2");
  const townId = towns.some((t) => String(t.id) === town) ? Number(town) : null;
  const search = (q ?? '').trim().slice(0, 120);

  const teamIds = isManager ? await subordinateIds(user.id) : [];
  const [pending, mine, approved] = await Promise.all([
    teamIds.length ? all<DocRow>(`${SELECT} WHERE d.status = 'PENDING' AND d.deleted_at IS NULL AND d.upload_id IS NULL AND d.created_by IN (${inList(teamIds.length)}) ORDER BY d.created_at`, ...teamIds) : [],
    !isManager ? all<DocRow>(`${SELECT} WHERE d.created_by = ? AND d.status != 'APPROVED' AND d.deleted_at IS NULL ORDER BY d.created_at DESC`, user.id) : [],
    approvedDoctors(townId, search),
  ]);

  // Excel uploads from the team waiting for review — shown as one request each, opened in a popup.
  const uploads = teamIds.length ? await all<{ id: number; file_name: string; by: string; created_at: string }>(
    `SELECT up.id, up.file_name, u.name AS by, up.created_at FROM doctor_uploads up JOIN users u ON u.id = up.created_by
     WHERE up.status = 'PENDING' AND up.created_by IN (${inList(teamIds.length)}) ORDER BY up.created_at`, ...teamIds) : [];
  const uploadDocs = uploads.length ? await all<DocRow & { upload_id: number }>(
    `${SELECT} WHERE d.upload_id IN (${inList(uploads.length)}) AND d.status = 'PENDING' AND d.deleted_at IS NULL ORDER BY d.id`, ...uploads.map((u) => u.id)) : [];
  // Changes employees requested to approved doctors.
  type EditRow = { id: number; doctor_id: number; data: string; by: string; created_at: string; created_by: number };
  const edits = await all<EditRow>(
    `SELECT e.id, e.doctor_id, e.data, u.name AS by, e.created_at, e.created_by FROM doctor_edits e JOIN users u ON u.id = e.created_by WHERE e.status = 'PENDING' ORDER BY e.created_at`);
  const teamEdits = edits.filter((e) => teamIds.includes(e.created_by));
  const pendingEditIds = new Set(edits.map((e) => e.doctor_id));
  const docsById = new Map(approved.map((d) => [d.id, d]));
  for (const e of teamEdits) if (!docsById.has(e.doctor_id)) {
    const d = await all<DocRow>(`${SELECT} WHERE d.id = ?`, e.doctor_id);
    if (d[0]) docsById.set(d[0].id, d[0]);
  }
  const townName = new Map(towns.map((t) => [t.id, t.name]));
  const changes = (e: EditRow) => {
    const old = docsById.get(e.doctor_id), n = JSON.parse(e.data) as CleanDoctor;
    if (!old) return [];
    const fields: [string, unknown, unknown][] = [
      ['Name', old.name, n.name], ['Speciality', old.specialization, n.specialization], ['Medical shop', old.medical_shop_name, n.shop],
      ['Shop number', old.medical_shop_number, n.shopNumber], ['Territory', old.town, townName.get(n.townId)], ['Mobile', old.mobile, n.mobile],
      ['Address', old.address, n.address], ['DOB', fmtDate(old.dob), fmtDate(n.dob)], ['Marriage date', fmtDate(old.anniversary), fmtDate(n.anniversary)],
      ['Players', old.players, n.players], ['Support value', old.support_value != null ? inr(old.support_value) : null, n.supportValue != null ? inr(n.supportValue) : null],
      ['Visits', old.visits, n.visits],
    ];
    return fields.filter(([, a, b]) => (a ?? '') !== (b ?? '')).map(([f, a, b]) => ({ f, a: a == null || a === '' ? '—' : String(a), b: b == null || b === '' ? '—' : String(b) }));
  };

  const pendingUploads: PendingUpload[] = uploads.map((u) => ({
    id: u.id, fileName: u.file_name, by: u.by, createdAt: fmtDate(u.created_at),
    doctors: uploadDocs.filter((d) => d.upload_id === u.id).map((d, i) => ({
      row: i + 1, name: d.name, specialization: d.specialization, shop: d.medical_shop_name, shopNumber: d.medical_shop_number, territory: d.town,
      mobile: d.mobile, address: d.address, dob: d.dob, anniversary: d.anniversary, players: d.players,
      supportValue: d.support_value != null ? inr(d.support_value) : null, visits: d.visits,
    })),
  }));

  const today = ymd();
  const edit = (d: DocRow) => (
    <EditDoctor id={d.id} towns={towns} today={today} values={{
      name: d.name, specialization: d.specialization, medicalShopName: d.medical_shop_name, medicalShopNumber: d.medical_shop_number ?? '',
      townId: String(d.town_id), address: d.address ?? '', mobile: d.mobile ?? '', dob: d.dob ?? '', anniversary: d.anniversary ?? '',
      players: d.players ?? '', supportValue: d.support_value != null ? String(d.support_value) : '', visits: d.visits != null ? String(d.visits) : '',
    }} />
  );

  const dash = <span className="muted">—</span>;
  const docTable = (rows: DocRow[], extra?: (d: DocRow) => React.ReactNode, emptyText = 'No doctors.') => (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Doctor</th><th>Medical shop</th><th>Territory</th><th>Contact</th><th>DOB / Marriage</th><th>Players</th><th>Support / Visits</th>{extra && <th></th>}</tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={extra ? 8 : 7} className="empty">{emptyText}</td></tr>}
          {rows.map((d) => (
            <tr key={d.id}>
              <td><strong>Dr. {d.name}</strong><div className="small muted">{d.specialization}</div><div className="muted" style={{ fontSize: 11 }}>Added by {d.added_by}</div></td>
              <td>{d.medical_shop_name || dash}{d.medical_shop_number && <div className="small muted">{d.medical_shop_number}</div>}</td>
              <td>{d.town}</td>
              <td>{d.mobile || dash}{d.address && <div className="small muted">{d.address}</div>}</td>
              <td className="small">{fmtDate(d.dob)}<div className="muted">{fmtDate(d.anniversary)}</div></td>
              <td className="small">{d.players || dash}</td>
              <td className="small">{d.support_value != null ? inr(d.support_value) : dash}<div className="muted">{d.visits != null ? `${d.visits} visit${d.visits === 1 ? '' : 's'}` : '—'}</div></td>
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
        <p>{isManager ? 'Doctors you add are listed right away. Review doctors added by your team.' : 'New doctors and changes to doctors take effect after your manager approves them.'}</p>
      </div>

      {isManager && (
        <section>
          <h2>Pending approval ({pending.length + pendingUploads.length + teamEdits.length})</h2>
          {teamEdits.length > 0 && (
            <div className="table-wrap" style={{ marginBottom: 16 }}>
              <table>
                <thead><tr><th>Doctor change</th><th>Changes</th><th>Requested by</th><th>Date</th><th></th></tr></thead>
                <tbody>
                  {teamEdits.map((e) => (
                    <tr key={e.id}>
                      <td><strong>Dr. {docsById.get(e.doctor_id)?.name ?? '?'}</strong></td>
                      <td className="small">{changes(e).length ? changes(e).map((c) => <div key={c.f}><strong>{c.f}:</strong> <span className="muted"><s>{c.a}</s></span> → {c.b}</div>) : <span className="muted">No changes</span>}</td>
                      <td>{e.by}</td><td>{fmtDate(e.created_at)}</td>
                      <td><DoctorDecision id={e.id} edit /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {pendingUploads.length > 0 && (
            <div className="table-wrap" style={{ marginBottom: 16 }}>
              <table>
                <thead><tr><th>Excel upload</th><th>Uploaded by</th><th className="num">Doctors</th><th>Date</th><th></th></tr></thead>
                <tbody>
                  {pendingUploads.map((u) => (
                    <tr key={u.id}><td>{u.fileName}</td><td>{u.by}</td><td className="num">{u.doctors.length}</td><td>{u.createdAt}</td><td><UploadReview upload={u} /></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {(pending.length > 0 || (pendingUploads.length === 0 && teamEdits.length === 0)) && docTable(pending, (d) => <div className="row" style={{ gap: 6 }}>{edit(d)}<DeleteDoctor id={d.id} name={d.name} /><DoctorDecision id={d.id} /></div>, 'Nothing waiting for approval.')}
        </section>
      )}

      <section className="wp-card">
        <div className="row" style={{ marginBottom: 16 }}>
          <h2 style={{ margin: 0 }}>Add doctor</h2>
          <span className="spacer" />
          {towns.length > 0 && <DoctorUpload towns={towns} today={today} isManager={isManager} />}
        </div>
        {towns.length ? <DoctorForm towns={towns} today={today} /> : <p className="muted">A manager must add a territory before doctors can be added.</p>}
      </section>


      {!isManager && mine.length > 0 && (
        <section>
          <h2>My submissions</h2>
          {docTable(mine, (d) => <div className="row" style={{ gap: 6 }}><span className={`badge ${d.status}`}>{d.status}</span>{edit(d)}<DeleteDoctor id={d.id} name={d.name} /></div>)}
        </section>
      )}

      <section>
        <div className="row" style={{ marginBottom: 16 }}>
          <h2 style={{ margin: 0 }}>Approved doctors ({approved.length})</h2>
          <span className="spacer" />
          <DoctorFilter towns={towns} town={townId ? String(townId) : ''} q={search} />
        </div>
        {docTable(approved, (d) => isManager ? <div className="row" style={{ gap: 6 }}>{edit(d)}<DeleteDoctor id={d.id} name={d.name} /></div> : !pendingEditIds.has(d.id) ? edit(d) : <span className="badge PENDING" title="A change is waiting for manager approval">CHANGE PENDING</span>, search || townId ? 'No doctors match your search.' : 'No doctors.')}
      </section>
    </div>
  );
}
