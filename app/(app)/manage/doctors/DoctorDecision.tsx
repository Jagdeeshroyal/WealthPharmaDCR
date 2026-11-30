'use client';

import { decideDoctor, decideDoctorEdit } from '../../../actions';
import { useSubmit } from '../../useSubmit';

/** Approve/reject a new doctor, or (with `edit`) an employee's requested change to one. */
export default function DoctorDecision({ id, edit }: { id: number; edit?: boolean }) {
  const { pending, error, run } = useSubmit();
  const decide = edit ? decideDoctorEdit : decideDoctor;
  return (
    <div className="row" style={{ gap: 6 }}>
      <button className="wp-button success sm" disabled={pending} onClick={() => run(() => decide(id, true), undefined, false)}>APPROVE</button>
      <button className="wp-button danger sm" disabled={pending} onClick={() => run(() => decide(id, false), undefined, false)}>REJECT</button>
      {error && <span className="wp-error">{error}</span>}
    </div>
  );
}
