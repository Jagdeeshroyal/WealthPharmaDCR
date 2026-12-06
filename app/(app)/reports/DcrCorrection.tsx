'use client';

import { useState } from 'react';
import { deleteDcr, unlockDcr } from '../../actions';
import SavedModal from '../SavedModal';
import { useSubmit } from '../useSubmit';

/** A superior's UNLOCK (owner edits and re-saves) and DELETE (owner files the day again) for a team member's DCR. */
export default function DcrCorrection({ dcrId, name, date, unlocked }: { dcrId: number; name: string; date: string; unlocked: boolean }) {
  const [mode, setMode] = useState<'unlock' | 'delete' | null>(null);
  const [reason, setReason] = useState('');
  const { pending, error, setError, saved, closeSaved, run } = useSubmit();
  const open = (m: 'unlock' | 'delete') => { setError(''); setReason(''); setMode(m); };

  return (
    <>
      {!unlocked && <button type="button" className="wp-button outline sm" onClick={() => open('unlock')}>UNLOCK</button>}
      <button type="button" className="wp-button danger sm" onClick={() => open('delete')}>DELETE</button>
      {mode && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby={`dc-${dcrId}`} onKeyDown={(e) => e.key === 'Escape' && setMode(null)}>
          <form className="modal" onSubmit={(e) => { e.preventDefault(); run(() => (mode === 'unlock' ? unlockDcr : deleteDcr)(dcrId, reason), () => setMode(null)); }}>
            <h3 id={`dc-${dcrId}`} style={{ marginTop: 0 }}>{mode === 'unlock' ? 'Unlock' : 'Delete'} DCR of {name} — {date}?</h3>
            <p>{mode === 'unlock'
              ? `The DCR stays as it is. ${name} can edit it and save it again; it locks after saving.`
              : `The whole DCR for this day is deleted. ${name} has to file the day again from scratch.`}</p>
            <textarea className="wp-input" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} minLength={5} maxLength={500} required autoFocus placeholder="Reason (what is wrong)" aria-label="Reason" />
            {error && <p className="wp-error">{error}</p>}
            <div className="row" style={{ justifyContent: 'center' }}>
              <button type="button" className="wp-button ghost" onClick={() => setMode(null)}>CANCEL</button>
              <button className={`wp-button${mode === 'delete' ? ' danger' : ''}`} disabled={pending}>
                {pending ? 'SAVING…' : mode === 'unlock' ? 'UNLOCK' : 'DELETE'}
              </button>
            </div>
          </form>
        </div>
      )}
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </>
  );
}
