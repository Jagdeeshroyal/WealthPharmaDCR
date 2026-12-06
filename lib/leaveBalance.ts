import { LEAVE_QUOTA, UNPAID_LEAVE } from './constants';
import { all } from './db';
import { daysBetween } from './dates';

export interface Balance { type: string; entitled: number; used: number; remaining: number }

/** Quota for a calendar year. The joining month counts when joining on or before the 15th; rounded to the nearest half day. */
export function entitlement(type: string, joiningDate: string | null, year: number): number {
  const quota = LEAVE_QUOTA[type] ?? 0;
  if (!joiningDate) return quota;
  const jy = +joiningDate.slice(0, 4), jm = +joiningDate.slice(5, 7), jd = +joiningDate.slice(8, 10);
  if (jy < year) return quota;
  if (jy > year) return 0;
  const months = 12 - jm + (jd <= 15 ? 1 : 0);
  return Math.round(((quota * months) / 12) * 2) / 2;
}

/** Days of [from, to] that fall inside the given year. */
export function daysInYear(from: string, to: string, year: number): number {
  const a = from > `${year}-01-01` ? from : `${year}-01-01`;
  const b = to < `${year}-12-31` ? to : `${year}-12-31`;
  return b < a ? 0 : daysBetween(a, b) + 1;
}

/** Years touched by [from, to]. */
export function yearsOf(from: string, to: string): number[] {
  const out = [];
  for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) out.push(y);
  return out;
}

/** Sick / Earned Leave balances for a year. Pending leave counts as used so it can't be overbooked. */
export async function leaveBalances(userId: number, joiningDate: string | null, year: number): Promise<Balance[]> {
  const types = Object.keys(LEAVE_QUOTA);
  const leaves = await all<{ leave_type: string; from_date: string; to_date: string }>(
    `SELECT leave_type, from_date, to_date FROM leaves WHERE user_id = ? AND status != 'REJECTED' AND leave_type IN (${types.map(() => '?').join(',')}) AND from_date <= ? AND to_date >= ?`,
    userId, ...types, `${year}-12-31`, `${year}-01-01`,
  );
  return types.map((type) => {
    const entitled = entitlement(type, joiningDate, year);
    const used = leaves.filter((l) => l.leave_type === type).reduce((n, l) => n + daysInYear(l.from_date, l.to_date, year), 0);
    return { type, entitled, used, remaining: entitled - used };
  });
}

/** Unpaid (loss of pay) days in a year: approved, and pending approval. */
export async function unpaidLeaveDays(userId: number, year: number): Promise<{ approved: number; pending: number }> {
  const leaves = await all<{ status: string; from_date: string; to_date: string }>(
    `SELECT status, from_date, to_date FROM leaves WHERE user_id = ? AND leave_type = ? AND status IN ('APPROVED', 'PENDING') AND from_date <= ? AND to_date >= ?`,
    userId, UNPAID_LEAVE, `${year}-12-31`, `${year}-01-01`,
  );
  const sum = (s: string) => leaves.filter((l) => l.status === s).reduce((n, l) => n + daysInYear(l.from_date, l.to_date, year), 0);
  return { approved: sum('APPROVED'), pending: sum('PENDING') };
}
