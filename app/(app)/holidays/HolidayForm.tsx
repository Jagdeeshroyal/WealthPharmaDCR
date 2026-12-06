'use client';

import { useState } from 'react';
import { addHoliday, deleteHoliday } from '../../actions';
import DateInput from '../../DateInput';
import SavedModal from '../SavedModal';
import { useSubmit } from '../useSubmit';
import { DraftNotice, useDraft } from '../useDraft';

export default function HolidayForm({ defaultDate }: { defaultDate: string }) {
  const [date, setDate] = useState(defaultDate);
  const [name, setName] = useState('');
  const { pending, error, saved, closeSaved, run } = useSubmit();
  const draft = useDraft('holiday', { date, name }, (d) => { if (d.date) setDate(d.date); setName(d.name ?? ''); }, { isEmpty: (v) => !v.name.trim() });

  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); run(() => addHoliday({ date, name }), () => { draft.clear(); setName(''); }); }}>
      <DraftNotice draft={draft} onDiscard={() => { setDate(defaultDate); setName(''); }} />
      <div className="grid">
        <div className="field"><label htmlFor="hd">Date</label><DateInput id="hd" value={date} onChange={setDate} required /></div>
        <div className="field"><label htmlFor="hn">Holiday</label><input id="hn" className="wp-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} required /></div>
      </div>
      <div className="row">
        <button className="wp-button" disabled={pending}>{pending ? 'ADDING…' : 'ADD HOLIDAY'}</button>
        {error && <span className="wp-error">{error}</span>}
      </div>
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </form>
  );
}

export function DeleteHoliday({ id, name }: { id: number; name: string }) {
  const { pending, error, run } = useSubmit();
  return (
    <div className="row" style={{ gap: 6 }}>
      <button className="wp-button danger sm" disabled={pending} onClick={() => confirm(`Remove ${name}?`) && run(() => deleteHoliday(id), undefined, false)}>REMOVE</button>
      {error && <span className="wp-error">{error}</span>}
    </div>
  );
}
