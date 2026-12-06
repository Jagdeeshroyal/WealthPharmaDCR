'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { requestPasswordReset } from '../actions';

export default function ForgotPasswordForm() {
  const [f, setF] = useState({ employeeId: '', email: '', name: '' });
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => { setF({ ...f, [k]: e.target.value }); setError(''); };

  if (sent) return (
    <div className="stack" style={{ gap: 16 }}>
      <p>{sent}</p>
      <Link href="/login" className="wp-button">BACK TO SIGN IN</Link>
    </div>
  );

  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => {
      e.preventDefault();
      start(async () => {
        const res = await requestPasswordReset(f);
        if (res.ok) setSent(res.message ?? 'Reset link sent.'); else setError(res.error);
      });
    }}>
      <div className="field"><label htmlFor="fe">Employee ID</label><input id="fe" className="wp-input" value={f.employeeId} onChange={set('employeeId')} autoComplete="username" autoCapitalize="none" spellCheck={false} required /></div>
      <div className="field"><label htmlFor="fm">Email address</label><input id="fm" type="email" className="wp-input" value={f.email} onChange={set('email')} autoComplete="email" required /></div>
      <div className="field"><label htmlFor="fn">Full name</label><input id="fn" className="wp-input" value={f.name} onChange={set('name')} autoComplete="name" required /></div>
      {error && <div className="wp-error">{error}</div>}
      <button className="wp-button" disabled={pending}>{pending ? 'CHECKING…' : 'SEND RESET LINK'}</button>
      <Link href="/login" className="wp-link">Back to sign in</Link>
    </form>
  );
}
