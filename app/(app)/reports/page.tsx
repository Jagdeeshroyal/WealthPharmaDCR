import { requireUser } from '@/lib/auth';
import { REPORT_MONTHS } from '@/lib/constants';
import { all, inList, subordinateIds } from '@/lib/db';
import { fmtDate, isYmd, threeMonthsAgo, ymd } from '@/lib/dates';

interface DcrRow { id: number; report_date: string; submitted_at: string; user_name: string; town: string; district: string; doctors: number; targeted: number; confirmed: number }
interface EntryRow { dcr_id: number; doctor: string; specialization: string; targeted_sale: number; confirmed_sale: number; reason: string | null }

const inr = (n: number) => n.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const isManager = user.role === 'MANAGER';
  const subIds = isManager ? await subordinateIds(user.id) : [];
  const team = subIds.length ? await all<{ id: number; name: string }>(`SELECT id, name FROM users WHERE id IN (${inList(subIds.length)}) ORDER BY name`, ...subIds) : [];
  const allowed = [user.id, ...team.map((t) => t.id)];

  const minDate = threeMonthsAgo();
  const today = ymd();
  const from = isYmd(sp.from) && sp.from >= minDate ? sp.from : minDate;
  const to = isYmd(sp.to) && sp.to <= today ? sp.to : today;
  const selected = sp.employee === 'all' || !sp.employee ? (isManager ? 'all' : String(user.id)) : sp.employee;
  const ids = selected === 'all' ? allowed : allowed.filter((id) => String(id) === selected);

  const dcrs = ids.length
    ? await all<DcrRow>(`
        SELECT d.id, d.report_date, d.submitted_at, u.name AS user_name, t.name AS town, t.district,
               COUNT(e.id) AS doctors, COALESCE(SUM(e.targeted_sale),0) AS targeted, COALESCE(SUM(e.confirmed_sale),0) AS confirmed
        FROM dcr d JOIN users u ON u.id = d.user_id JOIN towns t ON t.id = d.town_id LEFT JOIN dcr_entries e ON e.dcr_id = d.id
        WHERE d.user_id IN (${inList(ids.length)}) AND d.report_date BETWEEN ? AND ?
        GROUP BY d.id ORDER BY d.report_date DESC, u.name`, ...ids, from, to)
    : [];
  // Entries are loaded in one query via a join on the same filter (avoids D1's bound-parameter limit).
  const entries = dcrs.length
    ? await all<EntryRow>(`
        SELECT e.dcr_id, 'Dr. ' || doc.first_name || ' ' || doc.last_name AS doctor, doc.specialization, e.targeted_sale, e.confirmed_sale, e.reason
        FROM dcr_entries e JOIN dcr d ON d.id = e.dcr_id JOIN doctors doc ON doc.id = e.doctor_id
        WHERE d.user_id IN (${inList(ids.length)}) AND d.report_date BETWEEN ? AND ? ORDER BY e.id`, ...ids, from, to)
    : [];
  const byDcr = Map.groupBy(entries, (e) => e.dcr_id);
  const tot = dcrs.reduce((t, d) => ({ doctors: t.doctors + d.doctors, targeted: t.targeted + d.targeted, confirmed: t.confirmed + d.confirmed }), { doctors: 0, targeted: 0, confirmed: 0 });

  return (
    <div className="stack">
      <div className="page-head">
        <h1>{isManager ? 'DCR Reports' : 'My Reports'}</h1>
        <p>Reports from the last {REPORT_MONTHS} months{isManager ? ' for you and your team' : ''}.</p>
      </div>

      <form className="wp-card row" style={{ alignItems: 'flex-end' }}>
        {isManager && (
          <div className="field" style={{ minWidth: 220 }}>
            <label htmlFor="employee">Employee</label>
            <select id="employee" name="employee" className="wp-input" defaultValue={selected}>
              <option value="all">Everyone</option>
              <option value={user.id}>{user.name} (me)</option>
              {team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
        )}
        <div className="field"><label htmlFor="from">From</label><input id="from" name="from" type="date" className="wp-input" defaultValue={from} min={minDate} max={today} /></div>
        <div className="field"><label htmlFor="to">To</label><input id="to" name="to" type="date" className="wp-input" defaultValue={to} min={minDate} max={today} /></div>
        <button className="wp-button">APPLY</button>
      </form>

      <div className="wp-card silver grid">
        <div className="stat"><b>{dcrs.length}</b><span>DCRs submitted</span></div>
        <div className="stat"><b>{tot.doctors}</b><span>Doctor calls</span></div>
        <div className="stat"><b>{inr(tot.targeted)}</b><span>Targeted sale</span></div>
        <div className="stat"><b>{inr(tot.confirmed)}</b><span>Confirmed sale</span></div>
      </div>

      <div>
        {dcrs.length === 0 && <div className="wp-card empty">No DCRs in this period.</div>}
        {dcrs.map((d) => (
          <details key={d.id} className="report">
            <summary>
              <strong>{fmtDate(d.report_date)}</strong>
              {isManager && <span>{d.user_name}</span>}
              <span className="muted">{d.town}, {d.district}</span>
              <span className="spacer" />
              <span className="small">{d.doctors} doctors</span>
              <span className="small">Target {inr(d.targeted)}</span>
              <span className="small"><strong>Confirmed {inr(d.confirmed)}</strong></span>
            </summary>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Doctor</th><th>Specialization</th><th className="num">Targeted Sale</th><th className="num">Confirmed Sale</th><th>Reason</th></tr></thead>
                <tbody>
                  {(byDcr.get(d.id) ?? []).map((e, i) => (
                    <tr key={i}><td>{e.doctor}</td><td>{e.specialization}</td><td className="num">{inr(e.targeted_sale)}</td><td className="num">{inr(e.confirmed_sale)}</td><td>{e.reason || <span className="muted">—</span>}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="small muted" style={{ padding: '10px 18px' }}>Submitted {d.submitted_at}</div>
          </details>
        ))}
      </div>
    </div>
  );
}
