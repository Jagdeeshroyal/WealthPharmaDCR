'use client';

import { useState } from 'react';
import { addTown } from '../../../actions';
import SavedModal from '../../SavedModal';
import { useSubmit } from '../../useSubmit';
import { DraftNotice, useDraft } from '../../useDraft';

export type TownValues = { name: string; district: string; state: string; pincode: string; distanceKm: string; parentId: string };
export type ParentOpt = { id: number; name: string };

/** Add a territory, or edit one when `townId` is given. */
export default function TownForm({ townId, initial, parents, onCancel, onSaved }: { townId?: number; initial?: TownValues; parents: ParentOpt[]; onCancel?: () => void; onSaved?: () => void }) {
  const empty = { name: '', district: '', state: '', pincode: '', distanceKm: '', parentId: '' };
  const [f, setF] = useState<TownValues>(initial ?? empty);
  const p = townId ? `e${townId}-` : '';
  const { pending, error, saved, closeSaved, run } = useSubmit();
  const draft = useDraft(`town:${townId ?? 'new'}`, f, (d) => setF((p) => ({ ...p, ...d, parentId: !d.parentId || parents.some((t) => String(t.id) === d.parentId) ? d.parentId ?? '' : p.parentId })));
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); run(() => addTown({ ...f, distanceKm: Number(f.distanceKm), parentId: f.parentId ? Number(f.parentId) : null }, townId), () => { draft.clear(); if (townId) onSaved?.(); else setF(empty); }); }}>
      <DraftNotice draft={draft} onDiscard={() => setF(initial ?? empty)} />
      <div className="grid">
        <div className="field"><label htmlFor={p + 'tparent'}>Sub-territory of</label>
          <select id={p + 'tparent'} className="wp-input" value={f.parentId} onChange={set('parentId')}>
            <option value="">— None (main territory) —</option>
            {parents.filter((t) => t.id !== townId).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor={p + 'tn'}>Territory</label><input id={p + 'tn'} className="wp-input" value={f.name} onChange={set('name')} maxLength={100} required /></div>
        <div className="field"><label htmlFor={p + 'td'}>District</label><input id={p + 'td'} className="wp-input" value={f.district} onChange={set('district')} maxLength={100} required /></div>
        <div className="field"><label htmlFor={p + 'ts'}>State</label><input id={p + 'ts'} className="wp-input" value={f.state} onChange={set('state')} maxLength={100} required /></div>
        <div className="field"><label htmlFor={p + 'tp'}>Pincode</label><input id={p + 'tp'} className="wp-input" value={f.pincode} onChange={set('pincode')} inputMode="numeric" pattern="\d{6}" maxLength={6} title="6-digit pincode" required /></div>
        <div className="field"><label htmlFor={p + 'tk'}>Distance (km)</label><input id={p + 'tk'} type="number" min="0" step="0.1" className="wp-input" value={f.distanceKm} onChange={set('distanceKm')} required /></div>
      </div>
      <div className="row">
        {onCancel && <button type="button" className="wp-button ghost" onClick={onCancel}>CANCEL</button>}
        <button className="wp-button" disabled={pending}>{pending ? 'SAVING…' : townId ? 'SAVE' : f.parentId ? 'ADD SUB-TERRITORY' : 'ADD TERRITORY'}</button>
        {error && <span className="wp-error">{error}</span>}
      </div>
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </form>
  );
}
