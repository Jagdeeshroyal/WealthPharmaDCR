'use client';

import { useState } from 'react';
import { addUser } from '../../actions';
import SavedModal from '../SavedModal';
import { useSubmit } from '../useSubmit';
import { DraftNotice, useDraft } from '../useDraft';
import PasswordInput from '../../PasswordInput';
import DateInput from '../../DateInput';
import { managersFor, type ManagerOption, type RoleOption } from './hierarchy';

export default function AddUserForm({ today, canAddAdmin, roles, managers, meId, towns }: { today: string; canAddAdmin: boolean; roles: RoleOption[]; managers: ManagerOption[]; meId: number; towns: { id: number; name: string; district: string }[] }) {
  const lowest = roles[roles.length - 1];
  const empty = { name: '', username: '', email: '', password: '', designation: lowest?.key ?? '', managerId: meId, isAdmin: false, joiningDate: today, baseTownId: '' };
  const [f, setF] = useState(empty);
  const { pending, error, saved, closeSaved, run } = useSubmit();
  // The password is never written to the browser.
  const draft = useDraft('add-user', f, (d) => setF((p) => ({ ...p, ...d, designation: d.designation && roles.some((r) => r.key === d.designation) ? d.designation : p.designation })), { omit: ['password'] });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const level = roles.find((r) => r.key === f.designation)?.level ?? 0;
  const options = managersFor(managers, level);
  const pickRole = (key: string) => {
    const lv = roles.find((r) => r.key === key)?.level ?? 0;
    const ok = managersFor(managers, lv);
    setF({ ...f, designation: key, managerId: ok.some((m) => m.id === f.managerId) ? f.managerId : ok[0]?.id ?? meId });
  };

  if (!roles.length) return <p className="muted">There are no roles below yours to add.</p>;
  return (
    <form className="stack" style={{ gap: 16 }} onSubmit={(e) => { e.preventDefault(); run(() => addUser({ ...f, baseTownId: f.baseTownId ? Number(f.baseTownId) : null }), () => { draft.clear(); setF(empty); }); }}>
      <DraftNotice draft={draft} onDiscard={() => setF(empty)} />
      <div className="grid">
        <div className="field"><label htmlFor="un">Name</label><input id="un" className="wp-input" value={f.name} onChange={set('name')} required /></div>
        <div className="field"><label htmlFor="uu">Employee ID</label><input id="uu" className="wp-input" value={f.username} onChange={set('username')} pattern="[A-Za-z0-9._\-]{3,30}" title="3–30 letters, digits, dot, dash or underscore" autoCapitalize="none" spellCheck={false} autoComplete="off" required /></div>
        <div className="field"><label htmlFor="ue">Email (for notifications)</label><input id="ue" type="email" className="wp-input" value={f.email} onChange={set('email')} required /></div>
        <div className="field"><label htmlFor="up">Initial password</label><PasswordInput id="up" value={f.password} onChange={set('password')} minLength={8} autoComplete="new-password" required /></div>
        <div className="field"><label htmlFor="ur">Role</label>
          <select id="ur" className="wp-input" value={f.designation} onChange={(e) => pickRole(e.target.value)}>
            {roles.map((r) => <option key={r.key} value={r.key}>{r.label} (L{r.level})</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="um">Reports to</label>
          <select id="um" className="wp-input" value={f.managerId} onChange={(e) => setF({ ...f, managerId: Number(e.target.value) })}>
            {options.map((m) => <option key={m.id} value={m.id}>{m.name} — {m.roleLabel}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="uj">Joining date</label><DateInput id="uj" value={f.joiningDate} onChange={(v) => setF((p) => ({ ...p, joiningDate: v }))} required /></div>
        <div className="field"><label htmlFor="ub">Base (headquarters)</label>
          <select id="ub" className="wp-input" value={f.baseTownId} onChange={set('baseTownId')} required>
            <option value="">Select base…</option>
            {towns.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.district})</option>)}
          </select>
        </div>
        {canAddAdmin && <label className="row small" style={{ gap: 8, alignSelf: 'end' }}><input type="checkbox" checked={f.isAdmin} onChange={(e) => setF({ ...f, isAdmin: e.target.checked })} /> Admin access (holidays, password resets)</label>}
      </div>
      <p className="small muted" style={{ margin: 0 }}>If a layer isn&apos;t hired yet, pick the next level up as the reporting manager. Sick and Casual Leave for the joining year are pro-rated from the joining date.</p>
      <div className="row">
        <button className="wp-button" disabled={pending}>{pending ? 'SAVING…' : 'ADD MEMBER'}</button>
        {error && <span className="wp-error">{error}</span>}
      </div>
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </form>
  );
}
