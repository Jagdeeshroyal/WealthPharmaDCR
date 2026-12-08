import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { filesDcr } from '@/lib/constants';
import { all, inList, salesApprover, selfApproves, subordinateIds } from '@/lib/db';
import { fmtDate } from '@/lib/dates';
import { canApproveMonth, computeExpenses, fmtMonth, inr, isMonth, monthStart, visibleMonths, type ExpenseDay } from '@/lib/expenses';
import ExpenseReview from './ExpenseReview';
import PayslipGenerate from './PayslipGenerate';
import PayslipUpload, { DeletePayslip } from './PayslipUpload';
import { payslipPeople } from '@/lib/payslip';

type ApprovedMonth = { id: number; user_id: number; month: string; da_total: number; travel_total: number; total: number; note: string | null; approver: string; approved_at: string };
type Payslip = { id: number; month: string; file_name: string; size: number; uploaded_at: string };

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const months = visibleMonths();
  const oldest = months[months.length - 1];
  const isManager = user.role === 'MANAGER';

  const [mine, slips] = await Promise.all([
    all<ApprovedMonth>(`SELECT e.*, a.name AS approver FROM expense_months e JOIN users a ON a.id = e.approved_by
      WHERE e.user_id = ? AND e.month >= ? ORDER BY e.month DESC`, user.id, oldest),
    all<Payslip>('SELECT id, month, file_name, size, uploaded_at FROM payslips WHERE user_id = ? AND month >= ? ORDER BY month DESC', user.id, oldest),
  ]);
  const mineDays = await daysOf(mine.map((m) => m.id));

  // No sales manager above (e.g. DSM today): the user submits their own months.
  const ownSubmit = await selfApproves(user);
  const ownPending = ownSubmit
    ? (await all<{ month: string }>(`SELECT DISTINCT substr(d.report_date, 1, 7) AS month FROM dcr d
        WHERE d.user_id = ? AND d.status = 'SUBMITTED' AND d.report_date >= ?
          AND NOT EXISTS (SELECT 1 FROM expense_months e WHERE e.user_id = d.user_id AND e.month = substr(d.report_date, 1, 7))
        ORDER BY month`, user.id, monthStart(oldest))).map((r) => r.month).filter((m) => canApproveMonth(m))
    : [];
  const ownMonth = sp.own && isMonth(sp.own) && ownPending.includes(sp.own) ? sp.own : null;
  const ownReview = ownMonth ? await computeExpenses(user.id, ownMonth) : null;

  // Sales manager (DSM to ZSM): months of the team members they approve, with submitted DCRs, not yet approved, that can be approved now.
  const subIds = isManager && filesDcr(user) ? await subordinateIds(user.id) : [];
  const subs = subIds.length
    ? (await all<{ id: number; name: string; designation: string | null; is_admin: number }>(
        `SELECT id, name, designation, is_admin FROM users WHERE id IN (${inList(subIds.length)}) AND active = 1 ORDER BY name`, ...subIds)).filter(filesDcr)
    : [];
  const approvers = await Promise.all(subs.map((t) => salesApprover(t.id)));
  const team = subs.filter((_, i) => approvers[i] === user.id);
  const teamIds = team.map((t) => t.id);
  const teamName = new Map(team.map((t) => [t.id, t.name]));
  const [toApprove, teamApproved] = teamIds.length
    ? await Promise.all([
        all<{ user_id: number; month: string; days: number; pending_km: number }>(`
          SELECT d.user_id, substr(d.report_date, 1, 7) AS month, COUNT(*) AS days, SUM(d.km_status = 'PENDING') AS pending_km
          FROM dcr d WHERE d.user_id IN (${inList(teamIds.length)}) AND d.status = 'SUBMITTED' AND d.report_date >= ?
            AND NOT EXISTS (SELECT 1 FROM expense_months e WHERE e.user_id = d.user_id AND e.month = substr(d.report_date, 1, 7))
          GROUP BY d.user_id, month ORDER BY month, d.user_id`, ...teamIds, monthStart(oldest)),
        all<ApprovedMonth>(`SELECT e.*, a.name AS approver FROM expense_months e JOIN users a ON a.id = e.approved_by
          WHERE e.user_id IN (${inList(teamIds.length)}) AND e.month >= ? ORDER BY e.month DESC`, ...teamIds, oldest),
      ])
    : [[], []];
  const pendingRows = toApprove.filter((r) => canApproveMonth(r.month));

  // The month being reviewed (?emp=&month=).
  const reviewEmp = Number(sp.emp) || 0, reviewMonth = sp.month;
  const review = teamName.has(reviewEmp) && isMonth(reviewMonth) && pendingRows.some((r) => r.user_id === reviewEmp && r.month === reviewMonth)
    ? { name: teamName.get(reviewEmp)!, ...(await computeExpenses(reviewEmp, reviewMonth)) }
    : null;

  // Admin: payslip generation and uploads.
  const [people, uploads, hrPeople] = user.is_admin
    ? await Promise.all([
        all<{ id: number; name: string; username: string }>('SELECT id, name, username FROM users WHERE active = 1 ORDER BY name'),
        all<Payslip & { name: string }>(`SELECT p.id, p.month, p.file_name, p.size, p.uploaded_at, u.name FROM payslips p JOIN users u ON u.id = p.user_id
          WHERE p.month >= ? ORDER BY p.month DESC, u.name`, oldest),
        payslipPeople(),
      ])
    : [[], [], []];

  return (
    <div className="stack">
      <div className="page-head">
        <h1>Expenses &amp; Payslips</h1>
      </div>

      {filesDcr(user) && (
        <section>
          <h2>My expenses</h2>
          {ownPending.length > 0 && (
            <div className="table-wrap" style={{ marginBottom: 16 }}>
              <table>
                <thead><tr><th>Month to submit</th><th></th></tr></thead>
                <tbody>{ownPending.map((m) => {
                  const on = ownMonth === m;
                  return (
                    <tr key={m}><td>{fmtMonth(m)}</td>
                      <td><Link className={`wp-button sm${on ? ' ghost' : ''}`} href={on ? '/expenses' : `/expenses?own=${m}`} scroll={false}>{on ? 'CLOSE' : 'REVIEW'}</Link></td></tr>
                  );
                })}</tbody>
              </table>
            </div>
          )}
          {ownReview && ownMonth && (
            <div className="wp-card" style={{ marginBottom: 16 }}>
              <h3 style={{ marginTop: 0 }}>{fmtMonth(ownMonth)}</h3>
              <ExpenseReview key={ownMonth} userId={user.id} month={ownMonth} days={ownReview.days} pendingKm={ownReview.pendingKm} own />
            </div>
          )}
          {mine.length === 0 ? <div className="wp-card empty">No approved expenses yet.</div>
            : mine.map((m) => <MonthDetails key={m.id} m={m} days={mineDays.get(m.id) ?? []} />)}
        </section>
      )}

      <section>
        <h2>My payslips</h2>
        {slips.length === 0 ? <div className="wp-card empty">No payslips yet.</div> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Month</th><th>File</th><th>Uploaded</th><th></th></tr></thead>
              <tbody>{slips.map((p) => (
                <tr key={p.id}><td>{fmtMonth(p.month)}</td><td className="small">{p.file_name} ({Math.ceil(p.size / 1024)} KB)</td><td className="small">{p.uploaded_at}</td>
                  <td><a className="wp-button sm" href={`/expenses/payslip/${p.id}`}>DOWNLOAD</a></td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>

      {teamIds.length > 0 && (
        <section>
          <h2>Team expenses to approve ({pendingRows.length})</h2>
          {pendingRows.length === 0 ? <div className="wp-card empty">Nothing to approve.</div> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Employee</th><th>Month</th><th className="num">DCR days</th><th></th></tr></thead>
                <tbody>{pendingRows.map((r) => {
                  const on = review && r.user_id === reviewEmp && r.month === reviewMonth;
                  return (
                    <tr key={`${r.user_id}-${r.month}`}>
                      <td>{teamName.get(r.user_id)}</td><td>{fmtMonth(r.month)}</td><td className="num">{r.days}</td>
                      <td>{r.pending_km > 0 && <span className="badge PENDING" style={{ marginRight: 8 }}>{r.pending_km} KM PENDING</span>}
                        <Link className={`wp-button sm${on ? ' ghost' : ''}`} href={on ? '/expenses' : `/expenses?emp=${r.user_id}&month=${r.month}`} scroll={false}>{on ? 'CLOSE' : 'REVIEW'}</Link></td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          )}
          {review && reviewMonth && (
            <div className="wp-card" style={{ marginTop: 16 }}>
              <h3 style={{ marginTop: 0 }}>{review.name} — {fmtMonth(reviewMonth)}</h3>
              <ExpenseReview key={`${reviewEmp}-${reviewMonth}`} userId={reviewEmp} month={reviewMonth} days={review.days} pendingKm={review.pendingKm} />
            </div>
          )}
          {teamApproved.length > 0 && <TeamApproved rows={teamApproved} names={teamName} />}
        </section>
      )}

      {!!user.is_admin && (
        <section className="wp-card">
          <h2>Generate payslip</h2>
          {hrPeople.length === 0 ? <div className="empty">No employees with an HR record.</div> : <PayslipGenerate people={hrPeople} maxMonth={canApproveMonth(months[0]) ? months[0] : months[1]} />}
        </section>
      )}

      {!!user.is_admin && (
        <section className="wp-card">
          <h2>Upload payslip</h2>
          <PayslipUpload people={people} maxMonth={months[0]} />
          {uploads.length > 0 && (
            <div className="table-wrap" style={{ marginTop: 16 }}>
              <table>
                <thead><tr><th>Employee</th><th>Month</th><th>File</th><th>Uploaded</th><th></th></tr></thead>
                <tbody>{uploads.map((p) => (
                  <tr key={p.id}><td>{p.name}</td><td>{fmtMonth(p.month)}</td><td className="small"><a href={`/expenses/payslip/${p.id}`}>{p.file_name}</a></td><td className="small">{p.uploaded_at}</td>
                    <td><DeletePayslip id={p.id} label={`${p.name}, ${fmtMonth(p.month)}`} /></td></tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

async function daysOf(monthIds: number[]): Promise<Map<number, ExpenseDay[]>> {
  if (!monthIds.length) return new Map();
  const rows = await all<ExpenseDay & { month_id: number }>(
    `SELECT * FROM expense_days WHERE month_id IN (${inList(monthIds.length)}) ORDER BY report_date`, ...monthIds);
  return Map.groupBy(rows, (r) => r.month_id);
}

async function TeamApproved({ rows, names }: { rows: ApprovedMonth[]; names: Map<number, string> }) {
  const days = await daysOf(rows.map((r) => r.id));
  return (
    <>
      <h3>Approved for your team</h3>
      {rows.map((m) => <MonthDetails key={m.id} m={m} days={days.get(m.id) ?? []} who={names.get(m.user_id)} />)}
    </>
  );
}

function MonthDetails({ m, days, who }: { m: ApprovedMonth; days: ExpenseDay[]; who?: string }) {
  const changed = days.some((d) => d.da !== d.calc_da || d.travel !== d.calc_travel);
  const km = Math.round(days.reduce((t, d) => t + d.km, 0) * 10) / 10;
  return (
    <details className="report">
      <summary>
        <strong>{fmtMonth(m.month)}</strong>
        {who && <span>{who}</span>}
        <span className="badge APPROVED">APPROVED</span>
        {changed && <span className="badge PENDING" title="The manager changed some amounts">ADJUSTED</span>}
        <span className="spacer" />
        <span className="small">{days.length} days · {km} km</span>
        <span className="small">DA {inr(m.da_total)}</span>
        <span className="small">Travel {inr(m.travel_total)}</span>
        <span className="small"><strong>Total {inr(m.total)}</strong></span>
      </summary>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Territories</th><th>Location</th><th className="num">Km</th><th className="num">DA</th><th className="num">Travel</th><th className="num">Total</th></tr></thead>
          <tbody>{days.map((d) => (
            <tr key={d.report_date}>
              <td>{fmtDate(d.report_date)}</td><td>{d.territories}</td><td>{d.at_base ? 'Base' : 'Outstation'}</td><td className="num">{d.km}</td>
              <td className="num">{inr(d.da)}{d.da !== d.calc_da && <div className="small muted">was {inr(d.calc_da)}</div>}</td>
              <td className="num">{inr(d.travel)}{d.travel !== d.calc_travel && <div className="small muted">was {inr(d.calc_travel)}</div>}</td>
              <td className="num">{inr(d.da + d.travel)}</td>
            </tr>
          ))}</tbody>
          <tfoot><tr><td colSpan={3}>Total</td><td className="num">{km}</td><td className="num">{inr(m.da_total)}</td><td className="num">{inr(m.travel_total)}</td><td className="num">{inr(m.total)}</td></tr></tfoot>
        </table>
      </div>
      <div className="row small muted" style={{ padding: '10px 18px' }}>
        <span>Approved by {m.approver} on {m.approved_at}</span>
        {m.note && <span>· Note: {m.note}</span>}
      </div>
    </details>
  );
}

