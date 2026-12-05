'use client';

import { useState } from 'react';
import { approveTravelKm } from '../../actions';
import { useSubmit } from '../useSubmit';

/** Approve a km claim as entered, or after correcting it. */
export default function ApproveKm({ dcrId, claimed }: { dcrId: number; claimed: number }) {
  const [km, setKm] = useState(String(claimed));
  const { pending, error, run } = useSubmit();
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
        <input className="wp-input" style={{ width: 100 }} type="number" min="1" max="2000" step="0.1" value={km} onChange={(e) => setKm(e.target.value)} aria-label="Approved km" />
        <button className="wp-button success sm" disabled={pending} onClick={() => run(() => approveTravelKm(dcrId, Number(km)), undefined, false)}>APPROVE</button>
      </div>
      {error && <span className="wp-error">{error}</span>}
    </div>
  );
}
