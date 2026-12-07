import { requireManager } from '@/lib/auth';
import { BLOCK_AFTER_DAYS, REMIND_AFTER_DAYS, evaluateUser } from '@/lib/compliance';
import { DCR_TERRITORY_NAMES, all, inList, subordinateIds, type User } from '@/lib/db';
import { fmtDate, ymd } from '@/lib/dates';
import { leaveBalances, unpaidLeaveDays } from '@/lib/leaveBalance';
import { DESIGNATIONS, levelOf, roleLabel } from '@/lib/constants';
import AddUserForm from './AddUserForm';
import AssignTowns from './AssignTowns';
import JoiningDate from './JoiningDate';
import UnblockButton from './UnblockButton';
import ResetPasswordButton from './ResetPasswordButton';
import PositionEdit from './PositionEdit';
import MarkLeftButton from './MarkLeftButton';
import ApproveKm from './ApproveKm';
import BaseEdit from './BaseEdit';
import type { ManagerOption, RoleOption } from './hierarchy';

export default async function TeamPage() {
  const me = await requireManager();
  const ids = await subordinateIds(me.id);
  const p = inList(ids.length);
  type Claim = { id: number; report_date: string; emp: string; town: string; route_key: string; travel_km: number };
  const [members, towns, assignments, log, claims] = ids.length
    ? await Promise.all([
        all<User & { manager_name: string }>(`SELECT u.*, m.name AS manager_name FROM users u LEFT JOIN users m ON m.id = u.manager_id WHERE u.id IN (${p}) AND u.active = 1 ORDER BY u.name`, ...ids),
        all<{ id: number; name: string; district: string }>('SELECT id, name, district FROM towns WHERE parent_town_id IS NULL ORDER BY name'),
        all<{ user_id: number; town_id: number; name: string }>(`SELECT ut.user_id, ut.town_id, t.name FROM user_towns ut JOIN towns t ON t.id = ut.town_id WHERE ut.user_id IN (${p}) ORDER BY t.name`, ...ids),
        all<{ id: number; emp: string; mgr: string; reason: string; created_at: string }>(`SELECT l.*, u.name AS emp, m.name AS mgr FROM unblock_log l JOIN users u ON u.id = l.user_id JOIN users m ON m.id = l.manager_id WHERE l.user_id IN (${p}) ORDER BY l.id DESC LIMIT 20`, ...ids),
        all<Claim>(`SELECT d.id, d.report_date, u.name AS emp, ${DCR_TERRITORY_NAMES} AS town, d.route_key, d.travel_km FROM dcr d JOIN users u ON u.id = d.user_id JOIN towns t ON t.id = d.town_id
          WHERE d.user_id IN (${p}) AND d.status = 'SUBMITTED' AND d.km_status = 'PENDING' ORDER BY d.report_date`, ...ids),
      ])
    : [[], [], [], [], []];
  const subIds = [...new Set(claims.flatMap((c) => c.route_key.split('|')[1].split(',').filter(Boolean).map(Number)))];
  const subName = new Map((subIds.length ? await all<{ id: number; name: string }>(`SELECT id, name FROM towns WHERE id IN (${inList(subIds.length)})`, ...subIds) : [])
    .map((s) => [String(s.id), s.name]));
  const today = ymd(), year = +today.slice(0, 4);
  const myLevel = levelOf(me);
  const roles: RoleOption[] = DESIGNATIONS.filter((d) => d.level < myLevel).map(({ key, label, level }) => ({ key, label, level }));
  const managers: ManagerOption[] = [me, ...members].map((u) => ({ id: u.id, name: u.id === me.id ? `${u.name} (you)` : u.name, roleLabel: roleLabel(u), level: levelOf(u) }))
    .sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
  const below = (id: number): number[] => members.filter((m) => m.manager_id === id).flatMap((m) => [m.id, ...below(m.id)]);
  const rows = await Promise.all(members.map(async (u) => ({ u, s: await evaluateUser(u), bal: await leaveBalances(u.id, u.joining_date, year), unpaid: await unpaidLeaveDays(u.id, year), towns: assignments.filter((a) => a.user_id === u.id) })));

  return (
    <div className="stack">
      <div className="page-head"><h1>Team</h1><p>Reminders are emailed after {REMIND_AFTER_DAYS} days without a DCR; DCR is blocked after {BLOCK_AFTER_DAYS} days.</p></div>

      {claims.length > 0 && (
        <section>
          <h2>Travel km to approve ({claims.length})</h2>
          <p className="muted small">New territory + sub-territory combinations (including several territories in a day). The km you approve is saved for the route and used automatically on later DCRs.</p>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Employee</th><th>Territories</th><th>Sub-territories</th><th className="num">Claimed km</th><th>Approve km</th></tr></thead>
              <tbody>{claims.map((c) => (
                <tr key={c.id}><td>{fmtDate(c.report_date)}</td><td>{c.emp}</td><td>{c.town}</td>
                  <td>{c.route_key.split('|')[1].split(',').filter(Boolean).map((id) => subName.get(id) ?? `#${id}`).join(', ')}</td>
                  <td className="num">{c.travel_km}</td><td><ApproveKm dcrId={c.id} claimed={c.travel_km} /></td></tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}

      <section>
        <h2>Team members ({members.length})</h2>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Employee ID</th><th>Email</th><th>Role</th><th>Reports to</th><th>Base</th><th>Joined</th><th>Leave left {year}</th><th>Territories</th><th>Last DCR / activity</th><th className="num">Days missing</th><th>DCR status</th><th></th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={13} className="empty">No team members yet.</td></tr>}
              {rows.map(({ u, s, bal, unpaid, towns: ut }) => (
                <tr key={u.id}>
                  <td>{u.name}</td><td>{u.username}</td><td>{u.email}</td><td>{roleLabel(u)} {levelOf(u) < myLevel && <PositionEdit userId={u.id} name={u.name} designation={u.designation ?? ''} managerId={u.manager_id} roles={roles} managers={managers} exclude={[u.id, ...below(u.id)]} />}</td><td>{u.manager_name}</td>
                  <td className="small">{towns.find((t) => t.id === u.base_town_id)?.name ?? <span className="wp-error">Not set</span>} <BaseEdit userId={u.id} name={u.name} value={u.base_town_id} towns={towns} /></td>
                  <td className="small">{fmtDate(u.joining_date)} <JoiningDate userId={u.id} name={u.name} value={u.joining_date ?? ''} /></td>
                  <td className="small">{bal.map((b) => <div key={b.type}>{b.type.split(' ')[0]}: {b.remaining} / {b.entitled}</div>)}{(unpaid.approved > 0 || unpaid.pending > 0) && <div className="wp-error">Unpaid: {unpaid.approved}{unpaid.pending ? ` (+${unpaid.pending} pending)` : ''}</div>}</td>
                  <td className="small">
                    {ut.length ? ut.map((t) => t.name).join(', ') : <span className="muted">All territories</span>}
                    <AssignTowns userId={u.id} name={u.name} towns={towns} selected={ut.map((t) => t.town_id)} />
                  </td>
                  {s.exempt ? <><td className="muted">—</td><td className="num muted">—</td><td className="small muted">No DCR</td></> : <>
                  <td>{fmtDate(s.lastActivity)}</td><td className="num">{s.daysMissing}</td>
                  <td>{s.blocked ? <span className="badge BLOCKED">BLOCKED</span> : s.daysMissing >= REMIND_AFTER_DAYS ? <span className="badge PENDING">OVERDUE</span> : <span className="badge OK">OK</span>}</td></>}
                  <td><div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>{s.blocked && <UnblockButton userId={u.id} name={u.name} />}{me.is_admin ? <ResetPasswordButton userId={u.id} name={u.name} /> : null}<MarkLeftButton userId={u.id} name={u.name} nextUp={u.manager_name ?? 'the next level'} /></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="wp-card"><h2>Add team member</h2><AddUserForm today={today} canAddAdmin={!!me.is_admin} roles={roles} managers={managers} meId={me.id} towns={towns} /></section>

      {log.length > 0 && (
        <section>
          <h2>Unblock history</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Employee</th><th>Unblocked by</th><th>Reason</th></tr></thead>
              <tbody>{log.map((l) => <tr key={l.id}><td>{l.created_at}</td><td>{l.emp}</td><td>{l.mgr}</td><td>{l.reason}</td></tr>)}</tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
