'use client';

import { useState } from 'react';
import { addDoctor, updateDoctor } from '../../../actions';
import DateInput from '../../../DateInput';
import SavedModal from '../../SavedModal';
import { useSubmit } from '../../useSubmit';
import { DraftNotice, useDraft } from '../../useDraft';

const empty = {
  name: '', specialization: '', medicalShopName: '', medicalShopNumber: '', townId: '', address: '',
  mobile: '', dob: '', anniversary: '', players: '', supportValue: '', visits: '',
};
type Key = keyof typeof empty;
export type DoctorValues = typeof empty;

const Opt = () => <span className="opt">(optional)</span>;

export default function DoctorForm({ towns, today, doctorId, initial, onCancel, onSaved }: {
  towns: { id: number; name: string; district: string }[]; today: string;
  /** Set to edit an existing doctor instead of adding one. */
  doctorId?: number; initial?: DoctorValues; onCancel?: () => void; onSaved?: () => void;
}) {
  const [f, setF] = useState(initial ?? empty);
  const { pending, error, saved, closeSaved, run } = useSubmit();
  const draft = useDraft(`doctor:${doctorId ?? 'new'}`, f, (d) => setF((p) => ({ ...p, ...d })));
  const p = doctorId ? `e${doctorId}-` : '';
  const submit = () => run(
    () => (doctorId ? updateDoctor(doctorId, { ...f, townId: Number(f.townId) }) : addDoctor({ ...f, townId: Number(f.townId) })),
    () => { draft.clear(); if (!doctorId) setF(empty); },
  );
  const set = (k: Key) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <DraftNotice draft={draft} onDiscard={() => setF(initial ?? empty)} />
      <div className="grid">
        <div className="field"><label htmlFor={p + 'dn'}>Doctor name</label><input id={p + 'dn'} className="wp-input" value={f.name} onChange={set('name')} maxLength={120} required /></div>
        <div className="field"><label htmlFor={p + 'sp'}>Speciality</label><input id={p + 'sp'} className="wp-input" value={f.specialization} onChange={set('specialization')} maxLength={120} placeholder="e.g. Cardiologist" required /></div>
        <div className="field"><label htmlFor={p + 'msn'}>Medical shop name</label><input id={p + 'msn'} className="wp-input" value={f.medicalShopName} onChange={set('medicalShopName')} maxLength={120} required /></div>
        <div className="field"><label htmlFor={p + 'msno'}>Medical shop number <Opt /></label><input id={p + 'msno'} className="wp-input" value={f.medicalShopNumber} onChange={set('medicalShopNumber')} maxLength={40} /></div>
        <div className="field"><label htmlFor={p + 'tw'}>Territory</label>
          <select id={p + 'tw'} className="wp-input" value={f.townId} onChange={set('townId')} required>
            <option value="">Select territory…</option>
            {towns.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.district})</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor={p + 'mob'}>Mobile number <Opt /></label><input id={p + 'mob'} type="tel" inputMode="tel" className="wp-input" value={f.mobile} onChange={set('mobile')} maxLength={20} pattern="\+?[\d\s\-]{7,20}" /></div>
        <div className="field"><label htmlFor={p + 'dob'}>Date of birth <Opt /></label><DateInput id={p + 'dob'} value={f.dob} onChange={(v) => setF((p) => ({ ...p, dob: v }))} max={today} maxMessage="Date of birth can't be in the future." /></div>
        <div className="field"><label htmlFor={p + 'ann'}>Marriage date <Opt /></label><DateInput id={p + 'ann'} value={f.anniversary} onChange={(v) => setF((p) => ({ ...p, anniversary: v }))} min={f.dob || undefined} max={today} minMessage="Marriage date must be after date of birth." maxMessage="Marriage date can't be in the future." /></div>
        <div className="field"><label htmlFor={p + 'sv'}>Support value <Opt /></label><input id={p + 'sv'} type="number" min={0} step="any" inputMode="decimal" className="wp-input" value={f.supportValue} onChange={set('supportValue')} /></div>
        <div className="field"><label htmlFor={p + 'vis'}>Visits <Opt /></label><input id={p + 'vis'} type="number" min={0} step={1} inputMode="numeric" className="wp-input" value={f.visits} onChange={set('visits')} /></div>
      </div>
      <div className="field"><label htmlFor={p + 'pl'}>Players <Opt /></label><input id={p + 'pl'} className="wp-input" value={f.players} onChange={set('players')} maxLength={1000} placeholder="Comma separated, e.g. Brand A, Brand B" /></div>
      <div className="field"><label htmlFor={p + 'addr'}>Address <Opt /></label><textarea id={p + 'addr'} className="wp-input" rows={2} value={f.address} onChange={set('address')} maxLength={500} /></div>
      <div className="row">
        {onCancel && <button type="button" className="wp-button ghost" onClick={onCancel} disabled={pending}>CANCEL</button>}
        <button className="wp-button" disabled={pending}>{pending ? 'SAVING…' : doctorId ? 'SAVE CHANGES' : 'ADD DOCTOR'}</button>
        {error && <span className="wp-error">{error}</span>}
      </div>
      {saved && <SavedModal message={saved} onOk={() => { closeSaved(); onSaved?.(); }} />}
    </form>
  );
}
