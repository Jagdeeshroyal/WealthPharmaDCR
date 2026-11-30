'use client';

import { useState } from 'react';
import { setJoiningDate } from '../../actions';
import DateInput from '../../DateInput';
import SavedModal from '../SavedModal';
import { useSubmit } from '../useSubmit';

export default function JoiningDate({ userId, name, value }: { userId: number; name: string; value: string }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(value);
  const { pending, error, saved, closeSaved, run } = useSubmit();

  return (
    <>
      <button type="button" className="wp-button ghost sm" onClick={() => { setDate(value); setOpen(true); }}>EDIT</button>
      {open && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby={`jd-${userId}`}>
          <form className="modal" onSubmit={(e) => { e.preventDefault(); run(() => setJoiningDate(userId, date), () => setOpen(false)); }}>
            <h3 id={`jd-${userId}`} style={{ marginTop: 0 }}>Joining date — {name}</h3>
            <div className="field"><label htmlFor={`jdi-${userId}`}>Joining date</label><DateInput id={`jdi-${userId}`} value={date} onChange={setDate} required /></div>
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
