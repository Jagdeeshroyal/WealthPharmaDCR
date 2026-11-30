'use client';

import { useState } from 'react';
import { resetPassword } from '../../actions';
import SavedModal from '../SavedModal';
import { useSubmit } from '../useSubmit';
import PasswordInput from '../../PasswordInput';

export default function ResetPasswordButton({ userId, name }: { userId: number; name: string }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const { pending, error, saved, closeSaved, run } = useSubmit();
  const close = () => { setOpen(false); setPassword(''); };

  return (
    <>
      <button className="wp-button sm ghost" onClick={() => setOpen(true)}>RESET PASSWORD</button>
      {open && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby={`rp-${userId}`}>
          <form className="modal" onSubmit={(e) => { e.preventDefault(); run(() => resetPassword(userId, password), close); }}>
            <h3 id={`rp-${userId}`} style={{ marginTop: 0 }}>Reset password for {name}</h3>
            <p>Set a temporary password. {name} will be signed out on all devices.</p>
            <PasswordInput id={`rpi-${userId}`} value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} autoComplete="new-password" required aria-label="New password" />
            {error && <p className="wp-error">{error}</p>}
            <div className="row" style={{ justifyContent: 'center' }}>
              <button type="button" className="wp-button ghost" onClick={close}>CANCEL</button>
              <button className="wp-button" disabled={pending}>{pending ? 'SAVING…' : 'RESET'}</button>
            </div>
          </form>
        </div>
      )}
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </>
  );
}
