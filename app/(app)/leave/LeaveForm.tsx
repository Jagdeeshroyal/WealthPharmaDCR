'use client';

import { useState } from 'react';
import { applyLeave } from '../../actions';
import SavedModal from '../SavedModal';
import { useSubmit } from '../useSubmit';

export default function LeaveForm({ today, types }: { today: string; types: string[] }) {
  const empty = { fromDate: today, toDate: today, leaveType: types[0], reason: '' };
  const [f, setF] = useState(empty);
  const { pending, error, saved, closeSaved, run } = useSubmit();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); run(() => applyLeave(f), () => setF(empty)); }}>
      <div className="grid">
        <div className="field"><label htmlFor="lt">Leave type</label><select id="lt" className="wp-input" value={f.leaveType} onChange={set('leaveType')}>{types.map((t) => <option key={t}>{t}</option>)}</select></div>
        <div className="field"><label htmlFor="lf">From</label><input id="lf" type="date" className="wp-input" value={f.fromDate} onChange={set('fromDate')} required /></div>
        <div className="field"><label htmlFor="lto">To</label><input id="lto" type="date" className="wp-input" value={f.toDate} min={f.fromDate} onChange={set('toDate')} required /></div>
      </div>
      <div className="field"><label htmlFor="lr">Reason</label><textarea id="lr" className="wp-input" value={f.reason} onChange={set('reason')} maxLength={1000} required /></div>
      <div className="row">
        <button className="wp-button" disabled={pending}>{pending ? 'SUBMITTING…' : 'SUBMIT LEAVE PLAN'}</button>
        {error && <span className="wp-error">{error}</span>}
      </div>
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </form>
  );
}
