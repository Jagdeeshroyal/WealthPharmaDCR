'use client';

import { useState } from 'react';
import { addTown } from '../../../actions';
import SavedModal from '../../SavedModal';
import { useSubmit } from '../../useSubmit';

export default function TownForm() {
  const empty = { name: '', district: '', state: '', pincode: '', distanceKm: '' };
  const [f, setF] = useState(empty);
  const { pending, error, saved, closeSaved, run } = useSubmit();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); run(() => addTown({ ...f, distanceKm: Number(f.distanceKm) }), () => setF(empty)); }}>
      <div className="grid">
        <div className="field"><label htmlFor="tn">Territory</label><input id="tn" className="wp-input" value={f.name} onChange={set('name')} maxLength={100} required /></div>
        <div className="field"><label htmlFor="td">District</label><input id="td" className="wp-input" value={f.district} onChange={set('district')} maxLength={100} required /></div>
        <div className="field"><label htmlFor="ts">State</label><input id="ts" className="wp-input" value={f.state} onChange={set('state')} maxLength={100} required /></div>
        <div className="field"><label htmlFor="tp">Pincode</label><input id="tp" className="wp-input" value={f.pincode} onChange={set('pincode')} inputMode="numeric" pattern="\d{6}" maxLength={6} title="6-digit pincode" required /></div>
        <div className="field"><label htmlFor="tk">Distance (km)</label><input id="tk" type="number" min="0" step="0.1" className="wp-input" value={f.distanceKm} onChange={set('distanceKm')} required /></div>
      </div>
      <div className="row">
        <button className="wp-button" disabled={pending}>{pending ? 'SAVING…' : 'ADD TERRITORY'}</button>
        {error && <span className="wp-error">{error}</span>}
      </div>
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </form>
  );
}
