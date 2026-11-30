import 'server-only';
import { all, inList } from './db';
import { addDays } from './dates';

/** Day a user is "on vacation": a company holiday or a day of their approved leave. No DCR is filed for it. */
export interface VacationDay { userId: number; date: string; reason: string }

/** Vacation days for the given users between from..to (inclusive), one per user per date; a holiday wins over leave. */
export async function vacationDays(userIds: number[], from: string, to: string): Promise<VacationDay[]> {
  if (!userIds.length) return [];
  const [holidays, leaves] = await Promise.all([
    all<{ holiday_date: string; name: string }>('SELECT holiday_date, name FROM holidays WHERE holiday_date BETWEEN ? AND ?', from, to),
    all<{ user_id: number; from_date: string; to_date: string; leave_type: string }>(
      `SELECT user_id, from_date, to_date, leave_type FROM leaves WHERE status = 'APPROVED' AND user_id IN (${inList(userIds.length)}) AND from_date <= ? AND to_date >= ?`,
      ...userIds, to, from),
  ]);
  const days = new Map<string, VacationDay>();
  for (const l of leaves) {
    for (let d = l.from_date < from ? from : l.from_date; d <= l.to_date && d <= to; d = addDays(d, 1)) {
      days.set(`${l.user_id}|${d}`, { userId: l.user_id, date: d, reason: l.leave_type });
    }
  }
  for (const h of holidays) for (const id of userIds) days.set(`${id}|${h.holiday_date}`, { userId: id, date: h.holiday_date, reason: `Holiday — ${h.name}` });
  return [...days.values()].sort((a, b) => b.date.localeCompare(a.date) || a.userId - b.userId);
}
