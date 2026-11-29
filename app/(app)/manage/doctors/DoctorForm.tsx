'use client';

import { useState } from 'react';
import { addDoctor } from '../../../actions';
import SavedModal from '../../SavedModal';
import { useSubmit } from '../../useSubmit';

export default function DoctorForm({ towns }: { towns: { id: number; name: string; district: string }[] }) {
  const empty = { firstName: '', lastName: '', specialization: '', townId: '', dob: '', anniversary: '' };
  const [f, setF] = useState(empty);
  const { pending, error, saved, closeSaved, run } = useSubmit();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); run(() => addDoctor({ ...f, townId: Number(f.townId) }), () => setF(empty)); }}>
      <div className="grid">
        <div className="field"><label htmlFor="fn">First name</label><input id="fn" className="wp-input" value={f.firstName} onChange={set('firstName')} maxLength={80} required /></div>
        <div className="field"><label htmlFor="ln">Last name</label><input id="ln" className="wp-input" value={f.lastName} onChange={set('lastName')} maxLength={80} required /></div>
        <div className="field"><label htmlFor="sp">Specialization</label><input id="sp" className="wp-input" value={f.specialization} onChange={set('specialization')} maxLength={120} placeholder="e.g. Cardiologist" required /></div>
        <div className="field"><label htmlFor="tw">Town</label>
          <select id="tw" className="wp-input" value={f.townId} onChange={set('townId')} required>
            <option value="">Select town…</option>
            {towns.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.district})</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="dob">Date of birth <span className="opt">(optional)</span></label><input id="dob" type="date" className="wp-input" value={f.dob} onChange={set('dob')} /></div>
        <div className="field"><label htmlFor="ann">Anniversary <span className="opt">(optional)</span></label><input id="ann" type="date" className="wp-input" value={f.anniversary} onChange={set('anniversary')} /></div>
      </div>
      <div className="row">
        <button className="wp-button" disabled={pending}>{pending ? 'SAVING…' : 'ADD DOCTOR'}</button>
        {error && <span className="wp-error">{error}</span>}
      </div>
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </form>
  );
}
