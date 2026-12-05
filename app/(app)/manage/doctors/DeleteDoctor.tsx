'use client';

import { useState } from 'react';
import { deleteDoctor } from '../../../actions';
import SavedModal from '../../SavedModal';
import { useSubmit } from '../../useSubmit';

/** DELETE button with a confirmation popup. */
export default function DeleteDoctor({ id, name }: { id: number; name: string }) {
  const [open, setOpen] = useState(false);
  const { pending, error, saved, closeSaved, run } = useSubmit();
  return (
    <>
      <button type="button" className="wp-button ghost sm" onClick={() => setOpen(true)} aria-label={`Delete Dr. ${name}`} title="Delete">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6M14 11v6" />
        </svg>
      </button>
      {open && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby={`dd-${id}`} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
          <form className="modal" onSubmit={(e) => { e.preventDefault(); run(() => deleteDoctor(id), () => setOpen(false)); }}>
            <h3 id={`dd-${id}`} style={{ marginTop: 0 }}>Delete Dr. {name}?</h3>
            <p>Dr. {name} will be removed from the doctor list and can no longer be selected in a DCR. Past DCRs are kept.</p>
            {error && <p className="wp-error">{error}</p>}
            <div className="row" style={{ justifyContent: 'center' }}>
              <button type="button" className="wp-button ghost" onClick={() => setOpen(false)}>CANCEL</button>
              <button className="wp-button danger" disabled={pending}>{pending ? 'DELETING…' : 'DELETE'}</button>
            </div>
          </form>
        </div>
      )}
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </>
  );
}
