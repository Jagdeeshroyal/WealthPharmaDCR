import { requireUser } from '@/lib/auth';
import { REPORT_MONTHS, UNPAID_LEAVE, designationOf } from '@/lib/constants';
import { DCR_TERRITORY_NAMES, all, inList, subordinateIds } from '@/lib/db';
import { fmtDate, isYmd, threeMonthsAgo, ymd } from '@/lib/dates';
import { vacationDays, type VacationDay } from '@/lib/vacation';
import DateInput from '../../DateInput';
import DcrCorrection from './DcrCorrection';

interface DcrRow { id: number; user_id: number; report_date: string; submitted_at: string; user_name: string; town: string; district: string; doctors: number; confirmed: number; joint_from: number | null; joint_name: string | null; subs: string | null; travel_km: number | null; km_status: string | null; unlocked: number }
/** A manager who worked jointly with an employee that day (their copy of the DCR). */
interface JointRow { joint_from: number; report_date: string; name: string; designation: string | null; status: string }
interface EntryRow { dcr_id: number; doctor: string; specialization: string; shop: string; confirmed_sale: number; reason: string | null }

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
        SELECT d.id, d.user_id, d.report_date, d.submitted_at, u.name AS user_name, ${DCR_TERRITORY_NAMES} AS town, t.district,
               COUNT(e.id) AS doctors, COALESCE(SUM(e.confirmed_sale),0) AS confirmed, d.joint_from, j.name AS joint_name, d.travel_km, d.km_status,
               (SELECT GROUP_CONCAT(s.name, ', ') FROM dcr_sub_territories ds JOIN towns s ON s.id = ds.town_id WHERE ds.dcr_id = d.id) AS subs,
               EXISTS (SELECT 1 FROM dcr_corrections c WHERE c.user_id = d.user_id AND c.report_date = d.report_date AND c.action = 'UNLOCK' AND c.done_at IS NULL) AS unlocked
        FROM dcr d JOIN users u ON u.id = d.user_id LEFT JOIN users j ON j.id = d.joint_from JOIN towns t ON t.id = d.town_id LEFT JOIN dcr_entries e ON e.dcr_id = d.id
        WHERE d.user_id IN (${inList(ids.length)}) AND d.status = 'SUBMITTED' AND d.report_date BETWEEN ? AND ?
        GROUP BY d.id ORDER BY d.report_date DESC, u.name`, ...ids, from, to)
    : [];
  // Entries are loaded in one query via a join on the same filter (avoids D1's bound-parameter limit).
  const entries = dcrs.length
    ? await all<EntryRow>(`
        SELECT e.dcr_id, 'Dr. ' || doc.name AS doctor, doc.specialization, doc.medical_shop_name AS shop, e.confirmed_sale, e.reason
        FROM dcr_entries e JOIN dcr d ON d.id = e.dcr_id JOIN doctors doc ON doc.id = e.doctor_id
        WHERE d.user_id IN (${inList(ids.length)}) AND d.status = 'SUBMITTED' AND d.report_date BETWEEN ? AND ? ORDER BY e.id`, ...ids, from, to)
    : [];
  const byDcr = Map.groupBy(entries, (e) => e.dcr_id);
  // Managers each employee marked for joint work (rejected copies are deleted, so they don't show).
  const joints = dcrs.length
    ? await all<JointRow>(`
        SELECT j.joint_from, j.report_date, u.name, u.designation, j.status
        FROM dcr j JOIN users u ON u.id = j.user_id
        WHERE j.joint_from IN (${inList(ids.length)}) AND j.report_date BETWEEN ? AND ? ORDER BY j.id`, ...ids, from, to)
    : [];
  const jointBy = Map.groupBy(joints, (j) => `${j.joint_from}|${j.report_date}`);
  // Holidays and approved leave days show as "On Vacation" (unless a DCR was filed that day anyway).
  const names = new Map([[user.id, user.name], ...team.map((t) => [t.id, t.name] as [number, string])]);
  const filed = new Set(dcrs.map((d) => `${d.user_id}|${d.report_date}`));
  const vacation = (await vacationDays(ids, from, to)).filter((v) => !filed.has(`${v.userId}|${v.date}`));
  const items: ({ kind: 'dcr'; date: string; dcr: DcrRow } | { kind: 'vacation'; date: string; vac: VacationDay })[] = [
    ...dcrs.map((d) => ({ kind: 'dcr' as const, date: d.report_date, dcr: d })),
    ...vacation.map((v) => ({ kind: 'vacation' as const, date: v.date, vac: v })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  // A joint DCR repeats the employee's calls: when that employee's DCR is also listed, count the calls only once.
  const counted = dcrs.filter((d) => !(d.joint_from && filed.has(`${d.joint_from}|${d.report_date}`)));
  const tot = counted.reduce((t, d) => ({ doctors: t.doctors + d.doctors, confirmed: t.confirmed + d.confirmed }), { doctors: 0, confirmed: 0 });
  const km = dcrs.reduce((t, d) => t + (d.travel_km ?? 0), 0);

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
        <div className="field"><label htmlFor="from">From</label><DateInput id="from" name="from" value={from} min={minDate} max={today} /></div>
        <div className="field"><label htmlFor="to">To</label><DateInput id="to" name="to" value={to} min={minDate} max={today} /></div>
        <button className="wp-button">APPLY</button>
      </form>

      <div className="wp-card silver grid">
        <div className="stat"><b>{dcrs.length}</b><span>DCRs submitted</span></div>
        <div className="stat"><b>{vacation.length}</b><span>Days on vacation</span></div>
        <div className="stat"><b>{vacation.filter((v) => v.reason === UNPAID_LEAVE).length}</b><span>Unpaid leave days</span></div>
        <div className="stat"><b>{tot.doctors}</b><span>Doctor calls</span></div>
        <div className="stat"><b>{inr(tot.confirmed)}</b><span>Confirmed sale</span></div>
        <div className="stat"><b>{Math.round(km * 10) / 10}</b><span>Travel km</span></div>
      </div>

      <div>
        {items.length === 0 && <div className="wp-card empty">No DCRs in this period.</div>}
        {items.map((it) => it.kind === 'vacation' ? (
          <div key={`v${it.vac.userId}-${it.date}`} className="report vacation">
            <div className="summary">
              <strong>{fmtDate(it.date)}</strong>
              {isManager && <span>{names.get(it.vac.userId)}</span>}
              {it.vac.reason === UNPAID_LEAVE ? <span className="badge REJECTED">UNPAID LEAVE</span> : <span className="badge VACATION">ON VACATION</span>}
              <span className="muted">{it.vac.reason}</span>
            </div>
          </div>
        ) : <DcrDetails key={it.dcr.id} d={it.dcr} entries={byDcr.get(it.dcr.id) ?? []} joint={jointBy.get(`${it.dcr.user_id}|${it.dcr.report_date}`) ?? []} isManager={isManager} canCorrect={it.dcr.user_id !== user.id} />)}
      </div>
    </div>
  );
}

function DcrDetails({ d, entries, joint, isManager, canCorrect }: { d: DcrRow; entries: EntryRow[]; joint: JointRow[]; isManager: boolean; canCorrect: boolean }) {
  return (
    <details className="report">
      <summary>
        <strong>{fmtDate(d.report_date)}</strong>
        {isManager && <span>{d.user_name}</span>}
        {!!d.unlocked && <span className="badge PENDING">UNLOCKED FOR CORRECTION</span>}
        {d.joint_name && <span className="badge PENDING" title="Joint work: these calls are also in that employee's DCR and are counted once in the totals">JOINT WITH {d.joint_name.toUpperCase()}</span>}
        <span className="muted">{d.town.includes(', ') ? d.town : `${d.town}, ${d.district}`}{d.subs ? ` → ${d.subs}` : ''}</span>
        {joint.length > 0 && (
          <span className="small">Joint work: {joint.map((j, i) => (
            <span key={i}>{i > 0 && ', '}<strong>{j.name}</strong> ({designationOf(j.designation)?.key ?? '—'}){j.status === 'DRAFT' && <span className="badge PENDING" style={{ marginLeft: 4 }}>REVIEW PENDING</span>}</span>
          ))}</span>
        )}
        <span className="spacer" />
        {d.travel_km != null && <span className="small">{d.travel_km} km{d.km_status === 'PENDING' && <span className="badge PENDING" style={{ marginLeft: 6 }}>KM PENDING</span>}</span>}
        <span className="small">{d.doctors} doctors</span>
        <span className="small"><strong>Confirmed {inr(d.confirmed)}</strong></span>
      </summary>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Doctor</th><th>Specialization</th><th>Medical Store</th><th className="num">Confirmed Sale</th><th>Reason</th></tr></thead>
          <tbody>
            {entries.map((e, i) => (
              <tr key={i}><td>{e.doctor}</td><td>{e.specialization}</td><td>{e.shop}</td><td className="num">{inr(e.confirmed_sale)}</td><td>{e.reason || <span className="muted">—</span>}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row small muted" style={{ padding: '10px 18px' }}>
        <span>Submitted {d.submitted_at}</span>
        {canCorrect && <><span className="spacer" /><DcrCorrection dcrId={d.id} name={d.user_name} date={fmtDate(d.report_date)} unlocked={!!d.unlocked} /></>}
      </div>
    </details>
  );
}
