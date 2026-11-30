import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { MANDATORY_HOLIDAYS } from '@/lib/constants';
import { all } from '@/lib/db';
import { fmtDate, ymd } from '@/lib/dates';
import HolidayForm, { DeleteHoliday } from './HolidayForm';

interface HolidayRow { id: number; holiday_date: string; name: string }

const weekday = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', timeZone: 'UTC' });

export default async function HolidaysPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const user = await requireUser();
  const today = ymd();
  const thisYear = +today.slice(0, 4);
  const asked = +((await searchParams).year ?? '');
  const year = Number.isInteger(asked) && asked >= thisYear - 1 && asked <= thisYear + 1 ? asked : thisYear;
  const holidays = await all<HolidayRow>('SELECT id, holiday_date, name FROM holidays WHERE holiday_date LIKE ? ORDER BY holiday_date', `${year}-%`);
  const admin = !!user.is_admin;
  const short = MANDATORY_HOLIDAYS - holidays.length;

  return (
    <div className="stack">
      <div className="page-head">
        <h1>Holidays {year}</h1>
        <p>Company holidays for the year{admin ? '. At least ' + MANDATORY_HOLIDAYS + ' holidays are mandatory.' : '.'}</p>
      </div>

      <nav className="subtabs">
        {[thisYear - 1, thisYear, thisYear + 1].map((y) => (
          <Link key={y} href={`/holidays?year=${y}`} className={`wp-chip${y === year ? ' active' : ''}`}>{y}</Link>
        ))}
      </nav>

      {admin && short > 0 && <p className="wp-error">{holidays.length} of {MANDATORY_HOLIDAYS} mandatory holidays declared for {year} — add {short} more.</p>}

      {admin && (
        <section className="wp-card">
          <h2>Add holiday</h2>
          <HolidayForm defaultDate={year === thisYear ? today : `${year}-01-01`} />
        </section>
      )}

      <section>
        <div className="table-wrap">
          <table>
            <thead><tr><th className="num">#</th><th>Date</th><th>Day</th><th>Holiday</th>{admin && <th></th>}</tr></thead>
            <tbody>
              {holidays.length === 0 && <tr><td colSpan={admin ? 5 : 4} className="empty">No holidays declared for {year} yet.</td></tr>}
              {holidays.map((h, i) => (
                <tr key={h.id} className={h.holiday_date < today ? 'muted' : undefined}>
                  <td className="num">{i + 1}</td><td>{fmtDate(h.holiday_date)}</td><td>{weekday(h.holiday_date)}</td><td>{h.name}</td>
                  {admin && <td><DeleteHoliday id={h.id} name={h.name} /></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
