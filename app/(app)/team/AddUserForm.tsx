'use client';

import { useState } from 'react';
import { addUser } from '../../actions';
import type { Role } from '@/lib/db';
import SavedModal from '../SavedModal';
import { useSubmit } from '../useSubmit';
import PasswordInput from '../../PasswordInput';
import DateInput from '../../DateInput';

export default function AddUserForm({ today, canAddAdmin }: { today: string; canAddAdmin: boolean }) {
  const empty = { name: '', username: '', email: '', password: '', role: 'EMPLOYEE' as Role, isAdmin: false, title: '', joiningDate: today };
  const [f, setF] = useState(empty);
  const { pending, error, saved, closeSaved, run } = useSubmit();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); run(() => addUser(f), () => setF(empty)); }}>
      <div className="grid">
        <div className="field"><label htmlFor="un">Name</label><input id="un" className="wp-input" value={f.name} onChange={set('name')} required /></div>
        <div className="field"><label htmlFor="uu">Username</label><input id="uu" className="wp-input" value={f.username} onChange={set('username')} pattern="[A-Za-z0-9._\-]{3,30}" title="3–30 letters, digits, dot, dash or underscore" autoCapitalize="none" spellCheck={false} autoComplete="off" required /></div>
        <div className="field"><label htmlFor="ue">Email (for notifications)</label><input id="ue" type="email" className="wp-input" value={f.email} onChange={set('email')} required /></div>
        <div className="field"><label htmlFor="up">Initial password</label><PasswordInput id="up" value={f.password} onChange={set('password')} minLength={8} autoComplete="new-password" required /></div>
        <div className="field"><label htmlFor="ur">Role</label>
          <select id="ur" className="wp-input" value={f.isAdmin ? 'ADMIN' : f.role} onChange={(e) => { const v = e.target.value; setF({ ...f, isAdmin: v === 'ADMIN', role: v === 'EMPLOYEE' ? 'EMPLOYEE' : 'MANAGER' }); }}>
            <option value="EMPLOYEE">Employee</option><option value="MANAGER">Manager</option>{canAddAdmin && <option value="ADMIN">Admin</option>}
          </select>
        </div>
        {f.isAdmin && <div className="field"><label htmlFor="ut">Title (shown instead of Admin)</label><input id="ut" className="wp-input" value={f.title} onChange={set('title')} placeholder="e.g. Director &amp; CEO" maxLength={60} /></div>}
        <div className="field"><label htmlFor="uj">Joining date</label><DateInput id="uj" value={f.joiningDate} onChange={(v) => setF((p) => ({ ...p, joiningDate: v }))} required /></div>
      </div>
      <p className="small muted" style={{ margin: 0 }}>New members report to you. Sick and Earned Leave for the joining year are pro-rated from the joining date.</p>
      <div className="row">
        <button className="wp-button" disabled={pending}>{pending ? 'SAVING…' : 'ADD MEMBER'}</button>
        {error && <span className="wp-error">{error}</span>}
      </div>
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </form>
  );
}
