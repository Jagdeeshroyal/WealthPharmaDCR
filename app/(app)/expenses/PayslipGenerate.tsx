'use client';

import { useState } from 'react';
import { getPayslipData, uploadPayslip } from '../../actions';
import SavedModal from '../SavedModal';
import { useSubmit } from '../useSubmit';
import { buildPayslipPdf } from './payslipPdf';

type Person = { id: number; name: string; username: string; doj: string | null };

/** Days in 'YYYY-MM'. */
const daysIn = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).getUTCDate();
/** Unpaid days before joining, when the employee joined during the month. */
const preJoining = (doj: string | null, m: string) => (doj && doj.slice(0, 7) === m ? Number(doj.slice(8, 10)) - 1 : 0);

/** Admin: builds an employee's payslip from their HR salary record and saves it to their payslips. */
export default function PayslipGenerate({ people, maxMonth }: { people: Person[]; maxMonth: string }) {
  const [userId, setUserId] = useState('');
  const [month, setMonth] = useState(maxMonth);
  const [lop, setLop] = useState('0');
  const [previewing, setPreviewing] = useState(false);
  const { pending, error, setError, saved, closeSaved, run } = useSubmit();

  const person = people.find((p) => String(p.id) === userId);
  // Picking an employee or month prefills the days before joining as loss of pay.
  const pick = (id: string, m: string) => {
    setUserId(id); setMonth(m);
    setLop(String(preJoining(people.find((p) => String(p.id) === id)?.doj ?? null, m)));
  };

  async function pdf(): Promise<{ blob: Blob; fileName: string; exists: boolean } | string> {
    try {
      const res = await getPayslipData(Number(userId), month, Number(lop));
      if (!res.ok) return res.error;
      return { blob: await buildPayslipPdf(res.data), fileName: res.data.fileName, exists: res.exists };
    } catch {
      return 'The payslip could not be generated.';
    }
  }

  async function preview() {
    setError(''); setPreviewing(true);
    // Opened before the await so the browser does not block it as a pop-up.
    const win = window.open('', '_blank');
    let opened = false;
    try {
      const r = await pdf();
      if (typeof r === 'string') return setError(r);
      const url = URL.createObjectURL(r.blob);
      if (win) win.location.href = url; else window.location.href = url;
      opened = true;
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } finally {
      if (!opened) win?.close();
      setPreviewing(false);
    }
  }

  function generate() {
    run(async () => {
      const r = await pdf();
      if (typeof r === 'string') return { ok: false, error: r };
      if (r.exists && !window.confirm(`A payslip for ${person?.name} for this month is already saved. Replace it?`)) return { ok: false, error: '' };
      const fd = new FormData();
      fd.set('userId', userId); fd.set('month', month); fd.set('generated', '1');
      fd.set('file', new File([r.blob], r.fileName, { type: 'application/pdf' }));
      return uploadPayslip(fd);
    });
  }

  const busy = pending || previewing;
  const valid = !!person && !!month && /^\d+$/.test(lop) && Number(lop) <= daysIn(month);
  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); generate(); }}>
      <div className="grid">
        <div className="field">
          <label htmlFor="pg-user">Employee</label>
          <select id="pg-user" className="wp-input" value={userId} onChange={(e) => pick(e.target.value, month)} required>
            <option value="">Select employee…</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.username})</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="pg-month">Month</label><input id="pg-month" type="month" className="wp-input" max={maxMonth} value={month} onChange={(e) => pick(userId, e.target.value)} required /></div>
        <div className="field"><label htmlFor="pg-lop">Loss of pay (days)</label><input id="pg-lop" type="number" min={0} max={month ? daysIn(month) : 31} step={1} className="wp-input" value={lop} onChange={(e) => setLop(e.target.value)} required /></div>
      </div>
      <div className="row">
        <button type="button" className="wp-button ghost" disabled={busy || !valid} onClick={preview}>{previewing ? 'PREPARING…' : 'PREVIEW'}</button>
        <button className="wp-button" disabled={busy || !valid}>{pending ? 'GENERATING…' : 'GENERATE & SAVE'}</button>
        {error && <span className="wp-error">{error}</span>}
      </div>
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </form>
  );
}
