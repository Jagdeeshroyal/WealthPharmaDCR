'use client';

import { useRef, useState } from 'react';
import { deletePayslip, uploadPayslip } from '../../actions';
import SavedModal from '../SavedModal';
import { useSubmit } from '../useSubmit';

/** Admin: upload an employee's payslip PDF for a month. */
export default function PayslipUpload({ people, maxMonth }: { people: { id: number; name: string; username: string }[]; maxMonth: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [userId, setUserId] = useState('');
  const [month, setMonth] = useState(maxMonth);
  const { pending, error, saved, closeSaved, run } = useSubmit();
  return (
    <form ref={formRef} className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); run(() => uploadPayslip(fd), () => formRef.current?.reset()); }}>
      <div className="grid">
        <div className="field">
          <label htmlFor="ps-user">Employee</label>
          <select id="ps-user" name="userId" className="wp-input" value={userId} onChange={(e) => setUserId(e.target.value)} required>
            <option value="">Select employee…</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.username})</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="ps-month">Month</label><input id="ps-month" name="month" type="month" className="wp-input" max={maxMonth} value={month} onChange={(e) => setMonth(e.target.value)} required /></div>
        <div className="field"><label htmlFor="ps-file">Payslip PDF (max 1 MB)</label><input id="ps-file" name="file" type="file" accept="application/pdf,.pdf" className="wp-input" required /></div>
      </div>
      <div className="row">
        <button className="wp-button" disabled={pending}>{pending ? 'UPLOADING…' : 'UPLOAD'}</button>
        {error && <span className="wp-error">{error}</span>}
      </div>
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </form>
  );
}

export function DeletePayslip({ id, label }: { id: number; label: string }) {
  const { pending, error, run } = useSubmit();
  return (
    <div className="row" style={{ gap: 6 }}>
      <button className="wp-button danger sm" disabled={pending} onClick={() => confirm(`Delete the payslip for ${label}?`) && run(() => deletePayslip(id), undefined, false)}>DELETE</button>
      {error && <span className="wp-error">{error}</span>}
    </div>
  );
}
