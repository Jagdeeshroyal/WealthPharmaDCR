'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { dismissNotification } from '../actions';

/** Unread in-app notices, shown at the top of every page until dismissed. */
export default function Notifications({ items }: { items: { id: number; message: string; created_at: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (!items.length) return null;
  return (
    <div className="stack" style={{ gap: 8, marginBottom: 16 }}>
      {items.map((n) => (
        <div key={n.id} className="notice warn row" style={{ gap: 12, alignItems: 'flex-start' }}>
          <span style={{ flex: 1 }}>{n.message}</span>
          <button type="button" className="wp-button ghost sm" disabled={pending}
            onClick={() => start(async () => { await dismissNotification(n.id); router.refresh(); })}>OK</button>
        </div>
      ))}
    </div>
  );
}
