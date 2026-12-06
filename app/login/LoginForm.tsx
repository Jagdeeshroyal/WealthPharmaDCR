'use client';

import { useActionState } from 'react';
import Link from 'next/link';
import { login } from '../actions';
import PasswordInput from '../PasswordInput';

export default function LoginForm() {
  const [state, action, pending] = useActionState(login, null);
  return (
    <form action={action} className="stack" style={{ gap: 16 }}>
      <div className="field">
        <label htmlFor="username">Employee ID</label>
        <input id="username" name="username" className="wp-input" required autoComplete="username" autoCapitalize="none" spellCheck={false} />
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <PasswordInput id="password" name="password" required={process.env.NODE_ENV !== 'development'} autoComplete="current-password" />
      </div>
      {state && !state.ok && <div className="wp-error">{state.error}</div>}
      <button className="wp-button" disabled={pending}>{pending ? 'SIGNING IN…' : 'SIGN IN'}</button>
      <Link href="/forgot-password" className="wp-link" style={{ alignSelf: 'center' }}>Forgot password?</Link>
    </form>
  );
}
