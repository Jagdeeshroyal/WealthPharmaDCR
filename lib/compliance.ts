import { all, first, getUser, run, type User } from './db';
import { addDays, daysBetween, fmtDate, nowStamp, ymd } from './dates';
import { appUrl, sendMail } from './mail';
import { filesDcr } from './constants';

export const REMIND_AFTER_DAYS = 7;
export const BLOCK_AFTER_DAYS = 14;

/**
 * Last day the user is considered "accounted for": latest DCR, latest approved leave day
 * up to today, latest holiday or Sunday up to today, the day they were unblocked, or the day the account was created.
 */
export async function lastActivity(user: User, today = ymd()): Promise<string> {
  const row = await first<{ d: string | null }>(`
    SELECT MAX(d) AS d FROM (
      SELECT MAX(report_date) AS d FROM dcr WHERE user_id = ?1 AND status = 'SUBMITTED'
      UNION ALL SELECT MAX(MIN(to_date, ?2)) FROM leaves WHERE user_id = ?1 AND status = 'APPROVED' AND from_date <= ?2
      UNION ALL SELECT MAX(holiday_date) FROM holidays WHERE holiday_date <= ?2
      UNION ALL SELECT substr(?3, 1, 10)
      UNION ALL SELECT substr(?4, 1, 10)
    )`, user.id, today, user.unblocked_at, user.created_at);
  // D1 caps compound SELECTs at 5 terms, so the latest Sunday is folded in here.
  const sunday = lastSunday(today);
  return row?.d && row.d > sunday ? row.d : sunday;
}

/** Latest Sunday on or before the given date. */
function lastSunday(d: string): string {
  const [y, m, day] = d.split('-').map(Number);
  return addDays(d, -new Date(Date.UTC(y, m - 1, day)).getUTCDay());
}

export interface DcrStatus { lastActivity: string; daysMissing: number; blocked: boolean; /** Above L4: doesn't file DCRs. */ exempt?: boolean }

/** Compute the user's DCR status, blocking them (and notifying) once the gap reaches the limit. */
export async function evaluateUser(user: User, today = ymd()): Promise<DcrStatus> {
  if (!filesDcr(user)) return { lastActivity: today, daysMissing: 0, blocked: false, exempt: true };
  const last = await lastActivity(user, today);
  const gap = Math.max(0, daysBetween(last, today));
  const status = { lastActivity: last, daysMissing: gap, blocked: !!user.dcr_blocked };
  if (status.blocked || !user.manager_id || gap < BLOCK_AFTER_DAYS) return status;

  status.blocked = true;
  const res = await run('UPDATE users SET dcr_blocked = 1, blocked_at = ? WHERE id = ? AND dcr_blocked = 0', nowStamp(), user.id);
  if (!res.meta.changes) return status; // already blocked by a concurrent request
  const manager = await getUser(user.manager_id);
  await sendMail({
    to: user.email,
    cc: manager?.email,
    subject: 'DCR access blocked — no DCR for 14 days',
    text: `Dear ${user.name},\n\nNo Daily Call Record has been submitted since ${fmtDate(last)} (${gap} days). Your DCR access has been blocked.\n\nPlease contact your manager${manager ? ` (${manager.name})` : ''} to get it unblocked.\n\n${await appUrl('/team')}\n\nWealth Pharma DCR`,
  });
  return status;
}

/** Daily job: block users at 14 days, and remind everyone at 7+ days once per day. */
export async function runDailyCompliance(today = ymd()) {
  const users = await all<User>('SELECT * FROM users WHERE manager_id IS NOT NULL AND active = 1');
  let reminded = 0, blocked = 0;
  for (const user of users) {
    if (!filesDcr(user)) continue;
    const wasBlocked = !!user.dcr_blocked;
    const status = await evaluateUser(user, today);
    if (status.blocked) {
      if (!wasBlocked) blocked++;
      continue;
    }
    if (status.daysMissing >= REMIND_AFTER_DAYS && user.last_reminder_date !== today) {
      await sendMail({
        to: user.email,
        subject: 'Reminder: Please complete your DCR',
        text: `Dear ${user.name},\n\nPlease complete the DCR everyday. You have not submitted a Daily Call Record since ${fmtDate(status.lastActivity)} (${status.daysMissing} days).\n\nIf no DCR is submitted for ${BLOCK_AFTER_DAYS} days, your DCR access will be blocked and only your manager can unblock it.\n\n${await appUrl('/dcr')}\n\nWealth Pharma DCR`,
      });
      await run('UPDATE users SET last_reminder_date = ? WHERE id = ?', today, user.id);
      reminded++;
    }
  }
  const summary = { date: today, reminded, blocked };
  console.log('[compliance]', summary);
  return summary;
}
