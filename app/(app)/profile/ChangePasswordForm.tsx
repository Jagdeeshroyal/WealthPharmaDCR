'use client';

import { useState } from 'react';
import { changePassword } from '../../actions';
import SavedModal from '../SavedModal';
import { useSubmit } from '../useSubmit';
import PasswordInput from '../../PasswordInput';

/** `onDone` replaces the saved modal, e.g. to leave the forced change-password page. */
export default function ChangePasswordForm({ onDone }: { onDone?: () => void } = {}) {
  const empty = { current: '', next: '', confirm: '' };
  const [f, setF] = useState(empty);
  const [mismatch, setMismatch] = useState(false);
  const { pending, error, saved, closeSaved, run } = useSubmit();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => { setF({ ...f, [k]: e.target.value }); setMismatch(false); };

  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => {
      e.preventDefault();
      if (f.next !== f.confirm) { setMismatch(true); return; }
      run(() => changePassword({ current: f.current, next: f.next }), () => { setF(empty); onDone?.(); });
    }}>
      <div className="grid">
        <div className="field"><label htmlFor="pc">Current password</label><PasswordInput id="pc" value={f.current} onChange={set('current')} autoComplete="current-password" required /></div>
        <div className="field"><label htmlFor="pn">New password</label><PasswordInput id="pn" value={f.next} onChange={set('next')} minLength={8} autoComplete="new-password" required /></div>
        <div className="field"><label htmlFor="pf">Confirm new password</label><PasswordInput id="pf" value={f.confirm} onChange={set('confirm')} minLength={8} autoComplete="new-password" required /></div>
      </div>
      <div className="row">
        <button className="wp-button" disabled={pending}>{pending ? 'SAVING…' : 'CHANGE PASSWORD'}</button>
        {mismatch && <span className="wp-error">New passwords do not match.</span>}
        {!mismatch && error && <span className="wp-error">{error}</span>}
      </div>
      {saved && !onDone && <SavedModal message={saved} onOk={closeSaved} />}
    </form>
  );
}
