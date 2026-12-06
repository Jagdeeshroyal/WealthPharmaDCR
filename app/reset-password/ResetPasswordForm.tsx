'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { resetPasswordWithToken } from '../actions';
import PasswordInput from '../PasswordInput';

export default function ResetPasswordForm({ token }: { token: string }) {
  const [f, setF] = useState({ next: '', confirm: '' });
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => { setF({ ...f, [k]: e.target.value }); setError(''); };

  if (done) return (
    <div className="stack" style={{ gap: 16 }}>
      <p>{done}</p>
      <Link href="/login" className="wp-button">SIGN IN</Link>
    </div>
  );

  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => {
      e.preventDefault();
      if (f.next !== f.confirm) return setError('New passwords do not match.');
      start(async () => {
        const res = await resetPasswordWithToken({ token, next: f.next });
        if (res.ok) setDone(res.message ?? 'Password reset.'); else setError(res.error);
      });
    }}>
      <div className="field"><label htmlFor="rn">New password</label><PasswordInput id="rn" value={f.next} onChange={set('next')} minLength={8} autoComplete="new-password" required /></div>
      <div className="field"><label htmlFor="rc">Confirm new password</label><PasswordInput id="rc" value={f.confirm} onChange={set('confirm')} minLength={8} autoComplete="new-password" required /></div>
      {error && <div className="wp-error">{error}</div>}
      <button className="wp-button" disabled={pending}>{pending ? 'SAVING…' : 'RESET PASSWORD'}</button>
    </form>
  );
}
