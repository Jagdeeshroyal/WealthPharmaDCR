'use client';

import { useState } from 'react';
import { unblockUser } from '../../actions';
import SavedModal from '../SavedModal';
import { useSubmit } from '../useSubmit';

export default function UnblockButton({ userId, name }: { userId: number; name: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const { pending, error, saved, closeSaved, run } = useSubmit();

  return (
    <>
      <button className="wp-button sm" onClick={() => setOpen(true)}>UNBLOCK</button>
      {open && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby={`ub-${userId}`}>
          <form className="modal" onSubmit={(e) => { e.preventDefault(); run(() => unblockUser(userId, reason), () => { setOpen(false); setReason(''); }); }}>
            <h3 id={`ub-${userId}`} style={{ marginTop: 0 }}>Unblock {name}</h3>
            <p>Why did the employee fail to submit DCR?</p>
            <textarea className="wp-input" value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={1000} required autoFocus aria-label="Reason" />
            {error && <p className="wp-error">{error}</p>}
            <div className="row" style={{ justifyContent: 'center' }}>
              <button type="button" className="wp-button ghost" onClick={() => setOpen(false)}>CANCEL</button>
              <button className="wp-button" disabled={pending}>{pending ? 'SAVING…' : 'UNBLOCK'}</button>
            </div>
          </form>
        </div>
      )}
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </>
  );
}
