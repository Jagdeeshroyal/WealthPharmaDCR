'use client';

import { useEffect, useRef } from 'react';

export default function SavedModal({ message, onOk }: { message?: string; onOk: () => void }) {
  const ok = useRef<HTMLButtonElement>(null);
  useEffect(() => ok.current?.focus(), []);
  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="saved-title" onKeyDown={(e) => e.key === 'Escape' && onOk()}>
      <div className="modal">
        <div className="check" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </div>
        <h3 id="saved-title">Saved</h3>
        <p>{message ?? 'Your record has been saved successfully.'}</p>
        <button ref={ok} className="wp-button success" style={{ minWidth: 120 }} onClick={onOk}>OK</button>
      </div>
    </div>
  );
}
