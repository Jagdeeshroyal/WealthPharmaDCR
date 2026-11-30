'use client';

import { useState } from 'react';
import { decideUpload } from '../../../actions';
import SavedModal from '../../SavedModal';
import { useSubmit } from '../../useSubmit';
import UploadTable, { type PreviewRow } from './UploadTable';

export interface PendingUpload { id: number; fileName: string; by: string; createdAt: string; doctors: PreviewRow[] }

/** Manager's view of one pending Excel upload: OPEN shows the list, then approve or reject all of it. */
export default function UploadReview({ upload }: { upload: PendingUpload }) {
  const [open, setOpen] = useState(false);
  const { pending, error, saved, closeSaved, run } = useSubmit();
  const decide = (approve: boolean) => run(() => decideUpload(upload.id, approve), () => setOpen(false));

  return (
    <>
      <button className="wp-button sm" onClick={() => setOpen(true)}>OPEN</button>
      {open && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby={`ur-${upload.id}`} onKeyDown={(e) => e.key === 'Escape' && !pending && setOpen(false)}>
          <div className="modal wide">
            <h3 id={`ur-${upload.id}`}>Doctor upload from {upload.by}</h3>
            <p>{upload.fileName} · {upload.doctors.length} doctor(s) · uploaded {upload.createdAt}</p>
            <div className="modal-body"><UploadTable rows={upload.doctors} /></div>
            {error && <p className="wp-error">{error}</p>}
            <div className="row modal-actions">
              <button type="button" className="wp-button ghost" onClick={() => setOpen(false)} disabled={pending}>CLOSE</button>
              <span className="spacer" />
              <button type="button" className="wp-button danger" onClick={() => decide(false)} disabled={pending}>REJECT ALL</button>
              <button type="button" className="wp-button success" onClick={() => decide(true)} disabled={pending}>{pending ? 'SAVING…' : 'APPROVE ALL'}</button>
            </div>
          </div>
        </div>
      )}
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </>
  );
}
