'use client';

import { useState } from 'react';
import { setUserBase } from '../../actions';
import SavedModal from '../SavedModal';
import { useSubmit } from '../useSubmit';

/** EDIT button that sets an employee's base (headquarters) territory. */
export default function BaseEdit({ userId, name, value, towns }: { userId: number; name: string; value: number | null; towns: { id: number; name: string; district: string }[] }) {
  const [open, setOpen] = useState(false);
  const [townId, setTownId] = useState(value ? String(value) : '');
  const { pending, error, saved, closeSaved, run } = useSubmit();
  return (
    <>
      <button type="button" className="wp-button ghost sm" onClick={() => { setTownId(value ? String(value) : ''); setOpen(true); }}>EDIT</button>
      {open && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby={`bs-${userId}`}>
          <form className="modal" onSubmit={(e) => { e.preventDefault(); run(() => setUserBase(userId, Number(townId)), () => setOpen(false)); }}>
            <h3 id={`bs-${userId}`} style={{ marginTop: 0 }}>Base — {name}</h3>
            <div className="field" style={{ textAlign: 'left' }}>
              <label htmlFor={`bsi-${userId}`}>Base (headquarters)</label>
              <select id={`bsi-${userId}`} className="wp-input" value={townId} onChange={(e) => setTownId(e.target.value)} required>
                <option value="">Select base…</option>
                {towns.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.district})</option>)}
              </select>
            </div>
            <p className="small">A DCR for the base territory alone has no travel km.</p>
            {error && <p className="wp-error">{error}</p>}
            <div className="row" style={{ justifyContent: 'center' }}>
              <button type="button" className="wp-button ghost" onClick={() => setOpen(false)}>CANCEL</button>
              <button className="wp-button" disabled={pending}>{pending ? 'SAVING…' : 'SAVE'}</button>
            </div>
          </form>
        </div>
      )}
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </>
  );
}
