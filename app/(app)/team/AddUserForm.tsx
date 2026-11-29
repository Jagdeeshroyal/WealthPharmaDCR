'use client';

import { useState } from 'react';
import { addUser } from '../../actions';
import type { Role } from '@/lib/db';
import SavedModal from '../SavedModal';
import { useSubmit } from '../useSubmit';
import PasswordInput from '../../PasswordInput';

export default function AddUserForm() {
  const empty = { name: '', email: '', password: '', role: 'EMPLOYEE' as Role };
  const [f, setF] = useState(empty);
  const { pending, error, saved, closeSaved, run } = useSubmit();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); run(() => addUser(f), () => setF(empty)); }}>
      <div className="grid">
        <div className="field"><label htmlFor="un">Name</label><input id="un" className="wp-input" value={f.name} onChange={set('name')} required /></div>
        <div className="field"><label htmlFor="ue">Email</label><input id="ue" type="email" className="wp-input" value={f.email} onChange={set('email')} required /></div>
        <div className="field"><label htmlFor="up">Initial password</label><PasswordInput id="up" value={f.password} onChange={set('password')} minLength={8} autoComplete="new-password" required /></div>
        <div className="field"><label htmlFor="ur">Role</label>
          <select id="ur" className="wp-input" value={f.role} onChange={set('role')}><option value="EMPLOYEE">Employee</option><option value="MANAGER">Manager</option></select>
        </div>
      </div>
      <p className="small muted" style={{ margin: 0 }}>New members report to you.</p>
      <div className="row">
        <button className="wp-button" disabled={pending}>{pending ? 'SAVING…' : 'ADD MEMBER'}</button>
        {error && <span className="wp-error">{error}</span>}
      </div>
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </form>
  );
}
