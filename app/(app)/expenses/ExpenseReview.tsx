'use client';

import { useState } from 'react';
import { approveExpenses } from '../../actions';
import SavedModal from '../SavedModal';
import { useSubmit } from '../useSubmit';

type Day = { report_date: string; territories: string; at_base: number; km: number; calc_da: number; calc_travel: number };

const inr = (n: number) => n.toLocaleString('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', weekday: 'short', timeZone: 'UTC' });

/** A month of an employee's expenses: the manager may change each day's DA / travel amount, then approves. `own`: the employee submits their own month, at the calculated amounts. */
export default function ExpenseReview({ userId, month, days, pendingKm, own = false }: { userId: number; month: string; days: Day[]; pendingKm: number; own?: boolean }) {
  const [amounts, setAmounts] = useState(() => days.map((d) => ({ date: d.report_date, da: String(d.calc_da), travel: String(d.calc_travel) })));
  const [note, setNote] = useState('');
  const { pending, error, saved, closeSaved, run } = useSubmit();
  const set = (i: number, key: 'da' | 'travel', v: string) => setAmounts((a) => a.map((x, j) => (j === i ? { ...x, [key]: v } : x)));
  const num = (s: string) => (s.trim() === '' ? NaN : Number(s));
  const total = (key: 'da' | 'travel') => amounts.reduce((t, a) => t + (num(a[key]) || 0), 0);
  const km = Math.round(days.reduce((t, d) => t + d.km, 0) * 10) / 10;

  return (
    <div className="stack" style={{ gap: 12 }}>
      {pendingKm > 0 && <div className="notice warn">{pendingKm} travel km claim(s) in this month are still pending. {own ? 'They must be approved before you can submit the month.' : 'Approve them on the Team page before approving the month.'}</div>}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Territories</th><th>Location</th><th className="num">Km</th><th className="num">DA (₹)</th><th className="num">Travel (₹)</th></tr></thead>
          <tbody>{days.map((d, i) => (
            <tr key={d.report_date}>
              <td>{fmt(d.report_date)}</td><td className="small">{d.territories}</td><td>{d.at_base ? 'Base' : 'Outstation'}</td><td className="num">{d.km}</td>
              <td className="num">{own ? inr(d.calc_da) : <input className="wp-input" style={{ width: 110, textAlign: 'right' }} type="number" min="0" step="0.01" value={amounts[i].da} onChange={(e) => set(i, 'da', e.target.value)} aria-label={`DA for ${d.report_date}`} />}</td>
              <td className="num">{own ? inr(d.calc_travel) : <input className="wp-input" style={{ width: 120, textAlign: 'right' }} type="number" min="0" step="0.01" value={amounts[i].travel} onChange={(e) => set(i, 'travel', e.target.value)} aria-label={`Travel for ${d.report_date}`} />}</td>
            </tr>
          ))}</tbody>
          <tfoot><tr><td colSpan={3}>Total {inr(total('da') + total('travel'))}</td><td className="num">{km}</td><td className="num">{inr(total('da'))}</td><td className="num">{inr(total('travel'))}</td></tr></tfoot>
        </table>
      </div>
      <input className="wp-input" placeholder={own ? 'Note (optional)' : 'Note to the employee (optional)'} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} aria-label="Note" />
      <div className="row">
        <button className="wp-button success" disabled={pending || pendingKm > 0}
          onClick={() => run(() => approveExpenses(userId, month, amounts.map((a) => ({ date: a.date, da: num(a.da), travel: num(a.travel) })), note))}>
          {own ? (pending ? 'SUBMITTING…' : 'SUBMIT MONTH') : pending ? 'APPROVING…' : 'APPROVE MONTH'}
        </button>
        {error && <span className="wp-error">{error}</span>}
      </div>
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </div>
  );
}
