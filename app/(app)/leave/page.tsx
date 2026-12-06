import { requireUser } from '@/lib/auth';
import { LEAVE_TYPES, UNPAID_LEAVE } from '@/lib/constants';
import { all, getUser, inList, subordinateIds } from '@/lib/db';
import { addDays, daysBetween, fmtDate, ymd } from '@/lib/dates';
import { leaveBalances, unpaidLeaveDays } from '@/lib/leaveBalance';
import LeaveForm from './LeaveForm';
import LeaveDecision from './LeaveDecision';

interface LeaveRow { id: number; user_name: string; from_date: string; to_date: string; leave_type: string; reason: string; status: string; decision_note: string | null; decided_by_name: string | null; created_at: string }

const SELECT = `SELECT l.*, u.name AS user_name, m.name AS decided_by_name FROM leaves l JOIN users u ON u.id = l.user_id LEFT JOIN users m ON m.id = l.decided_by`;
const days = (l: LeaveRow) => daysBetween(l.from_date, l.to_date) + 1;

export default async function LeavePage() {
  const user = await requireUser();
  const today = ymd();
  const manager = user.manager_id ? await getUser(user.manager_id) : null;
  const year = +today.slice(0, 4);
  const [balances, unpaid] = await Promise.all([leaveBalances(user.id, user.joining_date, year), unpaidLeaveDays(user.id, year)]);
  const mine = await all<LeaveRow>(`${SELECT} WHERE l.user_id = ? ORDER BY l.from_date DESC LIMIT 50`, user.id);
  const teamIds = user.role === 'MANAGER' ? await subordinateIds(user.id) : [];
  const team = teamIds.length
    ? await all<LeaveRow>(`${SELECT} WHERE l.user_id IN (${inList(teamIds.length)}) AND (l.status = 'PENDING' OR l.to_date >= ?) ORDER BY l.status = 'PENDING' DESC, l.from_date`, ...teamIds, addDays(today, -30))
    : [];

  return (
    <div className="stack">
      <div className="page-head">
        <h1>Leave Plan</h1>
        <p>{manager ? <>Leave plans are emailed to <strong>{manager.name}</strong> ({manager.email}) with you in CC.</> : 'Submit your leave plans.'}</p>
      </div>

      {user.role === 'MANAGER' && (
        <section>
          <h2>Team leave requests</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Employee</th><th>Type</th><th>From</th><th>To</th><th className="num">Days</th><th>Reason</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {team.length === 0 && <tr><td colSpan={8} className="empty">No team leave requests.</td></tr>}
                {team.map((l) => (
                  <tr key={l.id}>
                    <td>{l.user_name}</td><td>{l.leave_type}</td><td>{fmtDate(l.from_date)}</td><td>{fmtDate(l.to_date)}</td><td className="num">{days(l)}</td><td>{l.reason}</td>
                    <td><span className={`badge ${l.status}`}>{l.status}</span></td>
                    <td>{l.status === 'PENDING' ? <LeaveDecision id={l.id} name={l.user_name} /> : <span className="small muted">{l.decision_note}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section>
        <h2>Leave balance {year}</h2>
        <div className="wp-card silver grid">
          {balances.map((b) => (
            <div key={b.type} className="stat"><b>{b.remaining} / {b.entitled}</b><span>{b.type} left{b.used ? ` · ${b.used} used` : ''}</span></div>
          ))}
          <div className="stat"><b>{unpaid.approved}</b><span>{UNPAID_LEAVE} taken (loss of pay){unpaid.pending ? ` · ${unpaid.pending} pending` : ''}</span></div>
        </div>
        {user.joining_date?.startsWith(String(year)) && <p className="small muted">Pro-rated from your joining date, {fmtDate(user.joining_date)}. Pending requests count as used.</p>}
      </section>

      <section className="wp-card">
        <h2>Apply for leave</h2>
        <LeaveForm today={today} types={[...LEAVE_TYPES]} unpaidType={UNPAID_LEAVE} />
      </section>

      <section>
        <h2>My leave plans</h2>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Type</th><th>From</th><th>To</th><th className="num">Days</th><th>Reason</th><th>Status</th><th>Manager note</th></tr></thead>
            <tbody>
              {mine.length === 0 && <tr><td colSpan={7} className="empty">No leave plans yet.</td></tr>}
              {mine.map((l) => (
                <tr key={l.id}>
                  <td>{l.leave_type}</td><td>{fmtDate(l.from_date)}</td><td>{fmtDate(l.to_date)}</td><td className="num">{days(l)}</td><td>{l.reason}</td>
                  <td><span className={`badge ${l.status}`}>{l.status}</span></td>
                  <td className="small">{l.decision_note ?? (l.decided_by_name ? `by ${l.decided_by_name}` : '—')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
