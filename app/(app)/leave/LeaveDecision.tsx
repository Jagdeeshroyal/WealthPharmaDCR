'use client';

import { useState } from 'react';
import { decideLeave } from '../../actions';
import { useSubmit } from '../useSubmit';

export default function LeaveDecision({ id, name }: { id: number; name: string }) {
  const [note, setNote] = useState('');
  const { pending, error, run } = useSubmit();
  return (
    <div className="stack" style={{ gap: 6, minWidth: 220 }}>
      <input className="wp-input" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} aria-label={`Note for ${name}`} />
      <div className="row" style={{ gap: 6 }}>
        <button className="wp-button success sm" disabled={pending} onClick={() => run(() => decideLeave(id, true, note), undefined, false)}>APPROVE</button>
        <button className="wp-button danger sm" disabled={pending} onClick={() => run(() => decideLeave(id, false, note), undefined, false)}>REJECT</button>
      </div>
      {error && <span className="wp-error">{error}</span>}
    </div>
  );
}
