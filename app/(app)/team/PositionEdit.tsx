'use client';

import { useState } from 'react';
import { updatePosition } from '../../actions';
import SavedModal from '../SavedModal';
import { useSubmit } from '../useSubmit';
import { managersFor, type ManagerOption, type RoleOption } from './hierarchy';

/** Promote / transfer a team member: change their role and reporting manager. */
export default function PositionEdit({ userId, name, designation, managerId, roles, managers, exclude }: {
  userId: number; name: string; designation: string; managerId: number | null; roles: RoleOption[]; managers: ManagerOption[]; exclude: number[];
}) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ designation, managerId: managerId ?? 0 });
  const { pending, error, saved, closeSaved, run } = useSubmit();
  const options = (key: string) => managersFor(managers, roles.find((r) => r.key === key)?.level ?? 0, exclude);
  const pickRole = (key: string) => {
    const ok = options(key);
    setF({ designation: key, managerId: ok.some((m) => m.id === f.managerId) ? f.managerId : ok[0]?.id ?? 0 });
  };

  return (
    <>
      <button type="button" className="wp-button ghost sm" onClick={() => { setF({ designation, managerId: managerId ?? 0 }); setOpen(true); }}>CHANGE</button>
      {open && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby={`pe-${userId}`}>
          <form className="modal" onSubmit={(e) => { e.preventDefault(); run(() => updatePosition(userId, f.designation, f.managerId), () => setOpen(false)); }}>
            <h3 id={`pe-${userId}`} style={{ marginTop: 0 }}>Role &amp; reporting — {name}</h3>
            <div className="field"><label htmlFor={`pr-${userId}`}>Role</label>
              <select id={`pr-${userId}`} className="wp-input" value={f.designation} onChange={(e) => pickRole(e.target.value)}>
                {roles.map((r) => <option key={r.key} value={r.key}>{r.label} (L{r.level})</option>)}
              </select>
            </div>
            <div className="field"><label htmlFor={`pm-${userId}`}>Reports to</label>
              <select id={`pm-${userId}`} className="wp-input" value={f.managerId} onChange={(e) => setF({ ...f, managerId: Number(e.target.value) })}>
                {options(f.designation).map((m) => <option key={m.id} value={m.id}>{m.name} — {m.roleLabel}</option>)}
              </select>
            </div>
            <p className="small muted">Past DCRs and leaves stay with {name} and become visible to the new reporting line.</p>
            {error && <p className="wp-error">{error}</p>}
            <div className="row" style={{ justifyContent: 'center' }}>
              <button type="button" className="wp-button ghost" onClick={() => setOpen(false)}>CANCEL</button>
              <button className="wp-button" disabled={pending}>{pending ? 'SAVING…' : 'SAVE'}</button>
            </div>
          </form>
        </div>
      )}
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </>
  );
}
