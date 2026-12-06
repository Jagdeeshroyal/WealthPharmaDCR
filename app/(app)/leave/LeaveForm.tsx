'use client';

import { useState } from 'react';
import { applyLeave } from '../../actions';
import DateInput from '../../DateInput';
import SavedModal from '../SavedModal';
import { useSubmit } from '../useSubmit';
import { DraftNotice, useDraft } from '../useDraft';

export default function LeaveForm({ today, types, unpaidType }: { today: string; types: string[]; unpaidType: string }) {
  const empty = { fromDate: today, toDate: today, leaveType: types[0], reason: '' };
  const [f, setF] = useState(empty);
  const { pending, error, saved, closeSaved, run } = useSubmit();
  const draft = useDraft('leave', f, (d) => setF((p) => ({ ...p, ...d, leaveType: d.leaveType && types.includes(d.leaveType) ? d.leaveType : p.leaveType })));
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); run(() => applyLeave(f), () => { draft.clear(); setF(empty); }); }}>
      <DraftNotice draft={draft} onDiscard={() => setF(empty)} />
      <div className="grid">
        <div className="field"><label htmlFor="lt">Leave type</label><select id="lt" className="wp-input" value={f.leaveType} onChange={set('leaveType')}>{types.map((t) => <option key={t}>{t}</option>)}</select></div>
        <div className="field"><label htmlFor="lf">From</label><DateInput id="lf" value={f.fromDate} onChange={(v) => setF((p) => ({ ...p, fromDate: v }))} required /></div>
        <div className="field"><label htmlFor="lto">To</label><DateInput id="lto" value={f.toDate} min={f.fromDate || undefined} minMessage="To date can't be before From date." onChange={(v) => setF((p) => ({ ...p, toDate: v }))} required /></div>
      </div>
      {f.leaveType === unpaidType && <p className="small wp-error" style={{ margin: 0 }}>Unpaid leave is loss of pay: these days are deducted from your salary. It needs no leave balance.</p>}
      <div className="field"><label htmlFor="lr">Reason</label><textarea id="lr" className="wp-input" value={f.reason} onChange={set('reason')} maxLength={1000} required /></div>
      <div className="row">
        <button className="wp-button" disabled={pending}>{pending ? 'SUBMITTING…' : 'SUBMIT LEAVE PLAN'}</button>
        {error && <span className="wp-error">{error}</span>}
      </div>
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </form>
  );
}
