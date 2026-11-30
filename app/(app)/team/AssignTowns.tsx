'use client';

import { useState } from 'react';
import { setUserTowns } from '../../actions';
import SavedModal from '../SavedModal';
import { useSubmit } from '../useSubmit';

export default function AssignTowns({ userId, name, towns, selected }: { userId: number; name: string; towns: { id: number; name: string; district: string }[]; selected: number[] }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Set<number>>(new Set(selected));
  const { pending, error, saved, closeSaved, run } = useSubmit();
  const toggle = (id: number) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <>
      <div><button className="wp-button ghost sm" style={{ marginTop: 6 }} onClick={() => { setPicked(new Set(selected)); setOpen(true); }}>ASSIGN</button></div>
      {open && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby={`at-${userId}`}>
          <form className="modal" style={{ width: 'min(440px,100%)', textAlign: 'left' }} onSubmit={(e) => { e.preventDefault(); run(() => setUserTowns(userId, [...picked]), () => setOpen(false)); }}>
            <h3 id={`at-${userId}`} style={{ marginTop: 0 }}>Territories for {name}</h3>
            <p>Only these territories are shown in their DCR. Leave all unticked to allow every territory.</p>
            <div className="town-picks">
              {towns.map((t) => (
                <label key={t.id}><input type="checkbox" checked={picked.has(t.id)} onChange={() => toggle(t.id)} /> {t.name} <span className="muted small">({t.district})</span></label>
              ))}
            </div>
            {error && <p className="wp-error">{error}</p>}
            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 16 }}>
              <button type="button" className="wp-button ghost" onClick={() => setOpen(false)}>CANCEL</button>
              <button className="wp-button" disabled={pending}>{pending ? 'SAVING…' : `SAVE (${picked.size})`}</button>
            </div>
          </form>
        </div>
      )}
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </>
  );
}
