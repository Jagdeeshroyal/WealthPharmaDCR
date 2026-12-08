import { DA_BASE, DA_DSM, DA_MANAGER, DA_OUTSTATION, KM_RATE, KM_RATE_DSM, REPORT_MONTHS, levelOf } from './constants';
import { DCR_TERRITORY_NAMES, all, first } from './db';
import { addDays, addMonths, ymd } from './dates';

/** A month is 'YYYY-MM'. */
export const isMonth = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
export const monthStart = (m: string) => `${m}-01`;
export const monthEnd = (m: string) => addDays(addMonths(monthStart(m), 1), -1);
export const fmtMonth = (m: string) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** The current month and the previous REPORT_MONTHS months, newest first. */
export function visibleMonths(today = ymd()): string[] {
  const cur = `${today.slice(0, 7)}-01`;
  return Array.from({ length: REPORT_MONTHS + 1 }, (_, i) => addMonths(cur, -i).slice(0, 7));
}

/** A month can be approved from its last day on (so the whole month's DCRs are in). */
export const canApproveMonth = (m: string, today = ymd()) => today >= monthEnd(m);

export const roundRs = (n: number) => Math.round(n * 100) / 100;
export const inr = (n: number) => n.toLocaleString('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });

export interface ExpenseDay {
  report_date: string;
  territories: string;
  at_base: number;
  km: number;
  calc_da: number;
  calc_travel: number;
  da: number;
  travel: number;
}

/**
 * Expenses worked out from a user's submitted DCRs in a month: DA_BASE when the day covered only the base
 * territory (its sub-territories included), DA_OUTSTATION otherwise. A DSM (L2) gets DA_DSM every day and KM_RATE_DSM per km;
 * RSM and above (L3+) get DA_MANAGER every day. Travel = km x KM_RATE otherwise.
 */
export async function computeExpenses(userId: number, month: string): Promise<{ days: ExpenseDay[]; pendingKm: number }> {
  const user = await first<{ base_town_id: number | null; designation: string | null; is_admin: number }>(
    'SELECT base_town_id, designation, is_admin FROM users WHERE id = ?', userId);
  const level = user ? levelOf(user) : 0;
  const fixedDa = level >= 3 ? DA_MANAGER : level === 2 ? DA_DSM : null;
  const kmRate = level === 2 ? KM_RATE_DSM : KM_RATE;
  const rows = await all<{ report_date: string; town: string; town_ids: string; travel_km: number | null; km_status: string | null }>(`
    SELECT d.report_date, ${DCR_TERRITORY_NAMES} AS town, d.travel_km, d.km_status,
           COALESCE((SELECT GROUP_CONCAT(dt.town_id) FROM dcr_territories dt WHERE dt.dcr_id = d.id), d.town_id) AS town_ids
    FROM dcr d JOIN towns t ON t.id = d.town_id
    WHERE d.user_id = ? AND d.status = 'SUBMITTED' AND d.report_date BETWEEN ? AND ? ORDER BY d.report_date`,
    userId, monthStart(month), monthEnd(month));
  const days = rows.map((r) => {
    const ids = String(r.town_ids).split(',').map(Number);
    const atBase = !!user?.base_town_id && ids.every((id) => id === user.base_town_id);
    const km = r.travel_km ?? 0;
    const da = fixedDa ?? (atBase ? DA_BASE : DA_OUTSTATION);
    const travel = roundRs(km * kmRate);
    return { report_date: r.report_date, territories: r.town, at_base: atBase ? 1 : 0, km, calc_da: da, calc_travel: travel, da, travel };
  });
  return { days, pendingKm: rows.filter((r) => r.km_status === 'PENDING').length };
}

export const totals = (days: { da: number; travel: number }[]) => {
  const da = roundRs(days.reduce((t, d) => t + d.da, 0)), travel = roundRs(days.reduce((t, d) => t + d.travel, 0));
  return { da, travel, total: roundRs(da + travel) };
};
