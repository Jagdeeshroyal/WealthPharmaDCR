'use client';

import { useState } from 'react';
import { markLeft } from '../../actions';
import SavedModal from '../SavedModal';
import { useSubmit } from '../useSubmit';

export default function MarkLeftButton({ userId, name, nextUp }: { userId: number; name: string; nextUp: string }) {
  const [open, setOpen] = useState(false);
  const { pending, error, saved, closeSaved, run } = useSubmit();

  return (
    <>
      <button type="button" className="wp-button ghost sm" onClick={() => setOpen(true)}>MARK LEFT</button>
      {open && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby={`ml-${userId}`}>
          <form className="modal" onSubmit={(e) => { e.preventDefault(); run(() => markLeft(userId), () => setOpen(false)); }}>
            <h3 id={`ml-${userId}`} style={{ marginTop: 0 }}>Mark {name} as left?</h3>
            <p>{name} will no longer be able to log in. Anyone reporting to {name} will report to {nextUp}. Past records are kept.</p>
            {error && <p className="wp-error">{error}</p>}
            <div className="row" style={{ justifyContent: 'center' }}>
              <button type="button" className="wp-button ghost" onClick={() => setOpen(false)}>CANCEL</button>
              <button className="wp-button" disabled={pending}>{pending ? 'SAVING…' : 'MARK LEFT'}</button>
            </div>
          </form>
        </div>
      )}
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </>
  );
}
