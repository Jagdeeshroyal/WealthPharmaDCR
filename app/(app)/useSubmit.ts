'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { Result } from '../actions';

/** Runs a server action, tracks pending/error, shows the Saved modal on success and refreshes data. */
export function useSubmit() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<string | null>(null);

  const run = (fn: () => Promise<Result>, onSuccess?: () => void, showModal = true) => {
    setError('');
    start(async () => {
      const res = await fn();
      if (!res.ok) return setError(res.error);
      onSuccess?.();
      if (showModal) setSaved(res.message ?? 'Saved successfully.');
      router.refresh();
    });
  };

  return { pending, error, setError, saved, closeSaved: () => setSaved(null), run };
}
