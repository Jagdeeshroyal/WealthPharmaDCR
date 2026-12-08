import 'server-only';
import { all, first } from './db';
import { ymd } from './dates';
import { fmtMonth, monthEnd } from './expenses';
import { amountInWords, rs, splitSalary, type PayslipData } from './salary';

/** The HR panel record of a DCR user: linked by dcrUserId, else (only if not linked to anyone) by employee ID or email. Appointed records only. */
const HR_MATCH = `(json_extract(h.data, '$.dcrUserId') = u.id OR (COALESCE(json_extract(h.data, '$.dcrUserId'), '') = ''
  AND (lower(json_extract(h.data, '$.empId')) = lower(u.username) OR lower(json_extract(h.data, '$.email')) = lower(u.email))))
  AND json_extract(h.data, '$.status') = 'Appointed'`;
/** When several records match: the linked one first, then the newest. */
const HR_ORDER = `(json_extract(h.data, '$.dcrUserId') = u.id) DESC, h.seq DESC`;

const isYmd = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Active employees with an HR record, for the generate form. doj = date of joining (YYYY-MM-DD). */
export async function payslipPeople(): Promise<{ id: number; name: string; username: string; doj: string | null }[]> {
  const rows = await all<{ id: number; name: string; username: string; doj: unknown }>(`SELECT u.id, u.name, u.username,
      (SELECT json_extract(h.data, '$.doj') FROM hr_employees h WHERE ${HR_MATCH} ORDER BY ${HR_ORDER} LIMIT 1) AS doj
    FROM users u WHERE u.active = 1 AND EXISTS (SELECT 1 FROM hr_employees h WHERE ${HR_MATCH}) ORDER BY u.name`);
  return rows.map((r) => ({ ...r, doj: isYmd(r.doj) ? r.doj : null }));
}

const daysInMonth = (m: string) => Number(monthEnd(m).slice(8, 10));

const dmy = (s: string) => (s ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : '—');
const text = (v: unknown) => String(v ?? '').trim();

/** The payslip figures for one employee and month, or an error message. lopDays = unpaid days in the month. */
export async function payslipData(userId: number, month: string, lopDays: number): Promise<PayslipData | string> {
  const row = await first<{ username: string; uname: string; town: string | null; seq: number; data: string }>(
    `SELECT u.username, u.name AS uname, t.name AS town, h.seq, h.data FROM users u
       JOIN hr_employees h ON ${HR_MATCH} LEFT JOIN towns t ON t.id = u.base_town_id
     WHERE u.id = ? AND u.active = 1 ORDER BY ${HR_ORDER} LIMIT 1`, userId);
  if (!row) return 'This employee has no HR record. Add them in the HR panel first.';
  let e: Record<string, unknown>;
  try {
    e = JSON.parse(row.data) as Record<string, unknown>;
  } catch {
    return "This employee's HR record could not be read. Re-save it in the HR panel.";
  }

  const doj = text(e.doj);
  if (doj && !isYmd(doj)) return "The joining date in this employee's HR record is not valid. Fix it in the HR panel.";
  if (doj && doj > monthEnd(month)) return `This employee joined on ${dmy(doj)}, after ${fmtMonth(month)}.`;
  const c = splitSalary(e.inhand, e.pt, e.ins);
  if (!c.gross) return 'This employee has no salary in their HR record.';
  const days = daysInMonth(month);
  if (!Number.isInteger(lopDays) || lopDays < 0 || lopDays > days) return `Loss of pay must be 0 to ${days} days.`;

  const paidDays = days - lopDays;
  const lopAmt = Math.round((c.gross * lopDays) / days);
  const pt = paidDays ? c.pt : 0;
  const net = Math.max(0, c.gross - pt - lopAmt);

  const first_ = text(e.name), last = text(e.surname);
  const full = (last && !first_.toLowerCase().split(/\s+/).includes(last.toLowerCase()) ? `${first_} ${last}` : first_) || row.uname;
  const acct = text(e.acct).replace(/\s/g, ''), ifsc = text(e.ifsc).toUpperCase(), pan = text(e.pan).toUpperCase();
  const empId = row.username.toUpperCase();
  const monthLabel = fmtMonth(month);

  return {
    fileName: `Payslip - ${full} - ${monthLabel}.pdf`,
    ref: `WP/HR/PAY/${month}/${String(row.seq).padStart(3, '0')}`,
    date: dmy(ymd()),
    month: monthLabel,
    name: [text(e.sal), full].filter(Boolean).join(' '),
    empId,
    desig: text(e.desig) || '—', dept: text(e.dept) || '—', hq: text(e.hq) || row.town || '—', doj: dmy(doj),
    bank: acct ? `XXXXXX${acct.slice(-4)}${ifsc ? ` (${ifsc})` : ''}` : '—',
    pan: pan.length === 10 ? `XXXXX${pan.slice(5, 9)}X` : '—',
    days, paidDays, lopDays,
    basic: rs(c.basic), hra: rs(c.hra), spl: rs(c.spl), gross: rs(c.gross),
    pt: rs(pt), lopAmt: rs(lopAmt), totalDed: rs(pt + lopAmt), net: rs(net), words: amountInWords(net),
    insNote: c.ins
      ? `* Company-paid insurance premium of Rs. ${rs(c.ins)} per month is part of your CTC (Rs. ${rs(c.ctc)} per month) and is not paid out in salary.`
      : null,
  };
}
