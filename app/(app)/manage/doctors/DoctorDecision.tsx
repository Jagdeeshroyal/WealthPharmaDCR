'use client';

import { decideDoctor } from '../../../actions';
import { useSubmit } from '../../useSubmit';

export default function DoctorDecision({ id }: { id: number }) {
  const { pending, error, run } = useSubmit();
  return (
    <div className="row" style={{ gap: 6 }}>
      <button className="wp-button success sm" disabled={pending} onClick={() => run(() => decideDoctor(id, true), undefined, false)}>APPROVE</button>
      <button className="wp-button danger sm" disabled={pending} onClick={() => run(() => decideDoctor(id, false), undefined, false)}>REJECT</button>
      {error && <span className="wp-error">{error}</span>}
    </div>
  );
}
