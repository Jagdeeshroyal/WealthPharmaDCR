// Calendar dates are 'YYYY-MM-DD' strings in the business time zone (Workers run in UTC).
const TZ = process.env.APP_TZ || 'Asia/Kolkata';

/** Today's date (YYYY-MM-DD) in the business time zone. */
export function ymd(d: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Current local timestamp 'YYYY-MM-DD HH:MM:SS' in the business time zone. */
export function nowStamp(d: Date = new Date()): string {
  const t = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(d);
  return `${ymd(d)} ${t}`;
}

/** Current hour (0–23) in the business time zone. */
export function hourNow(d: Date = new Date()): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(d));
}

const utc = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

export function addDays(s: string, days: number): string {
  const d = utc(s);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Sunday is the weekly off: no DCR is filed for it. */
export function isSunday(s: string): boolean {
  return utc(s).getUTCDay() === 0;
}

export function addMonths(s: string, months: number): string {
  const d = utc(s);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to).getTime() - utc(from).getTime()) / 864e5);
}

export function isYmd(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(utc(s).getTime());
}

export function threeMonthsAgo(): string {
  return addMonths(ymd(), -3);
}

export function fmtDate(s: string | null | undefined): string {
  if (!s) return '—';
  return utc(s.slice(0, 10)).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** 'YYYY-MM-DD' → 'DD/MM/YYYY' ('' when empty). */
export function toDmy(s: string | null | undefined): string {
  return s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '';
}
