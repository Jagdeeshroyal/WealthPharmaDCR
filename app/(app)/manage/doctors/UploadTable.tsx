import { toDmy } from '@/lib/dates';

export interface PreviewRow {
  row?: number; name: string; specialization: string; shop: string; shopNumber: string | null; territory: string;
  mobile: string | null; address: string | null; dob: string | null; anniversary: string | null;
  players: string | null; supportValue: number | string | null; visits: number | string | null; errors?: string[]; skip?: string;
}

const dash = <span className="muted">—</span>;
const fmtDmy = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? toDmy(s) : s || null);

/** Read-only list of doctors from an Excel upload (preview before submit, and manager review). */
export default function UploadTable({ rows }: { rows: PreviewRow[] }) {
  const showErrors = rows.some((r) => r.errors?.length || r.skip);
  return (
    <div className="table-wrap">
      <table className="upload-table">
        <thead><tr>
          <th>Row</th><th>Doctor</th><th>Medical shop</th><th>Territory</th><th>Contact</th><th>DOB / Marriage</th><th>Players</th><th>Support / Visits</th>
          {showErrors && <th>Status</th>}
        </tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={r.errors?.length ? 'bad' : r.skip ? 'skip' : undefined}>
              <td className="idx">{r.row ?? i + 1}</td>
              <td>{r.name ? <strong>Dr. {r.name}</strong> : dash}<div className="small muted">{r.specialization || '—'}</div></td>
              <td>{r.shop || dash}{r.shopNumber && <div className="small muted">{r.shopNumber}</div>}</td>
              <td>{r.territory || dash}</td>
              <td>{r.mobile || dash}{r.address && <div className="small muted">{r.address}</div>}</td>
              <td className="small">{fmtDmy(r.dob) ?? '—'}<div className="muted">{fmtDmy(r.anniversary) ?? '—'}</div></td>
              <td className="small">{r.players || dash}</td>
              <td className="small">{r.supportValue ?? '—'}<div className="muted">{r.visits != null && r.visits !== '' ? `${r.visits} visits` : '—'}</div></td>
              {showErrors && <td className="small">{r.errors?.length ? <ul className="err-list">{r.errors.map((e) => <li key={e}>{e}</li>)}</ul> : r.skip ? <span className="badge PENDING">{r.skip}</span> : <span className="badge OK">NEW</span>}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
