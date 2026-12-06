'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';

const DraftUser = createContext<number | null>(null);

/** Scopes browser-saved form drafts to the logged-in user. */
export function DraftScope({ userId, children }: { userId: number; children: React.ReactNode }) {
  return <DraftUser.Provider value={userId}>{children}</DraftUser.Provider>;
}

type Opts<T> = {
  /** Default true. */
  enabled?: boolean;
  /** Nothing worth keeping; default: equal to the value the form started with. */
  isEmpty?: (v: T) => boolean;
  /** Keys never written to the browser (passwords). */
  omit?: (keyof T)[];
};

/**
 * Keeps a form's unsubmitted entries in localStorage so they survive a session lockout,
 * tab switch or reload. Restores once on mount via `restore`; clears itself when the form is emptied.
 */
export function useDraft<T extends object>(name: string, value: T, restore: (saved: Partial<T>) => void, opts: Opts<T> = {}) {
  const userId = useContext(DraftUser);
  const enabled = (opts.enabled ?? true) && userId != null;
  const key = `draft:${userId}:${name}`;
  const o: Partial<T> = { ...value };
  opts.omit?.forEach((k) => delete o[k]);
  const json = JSON.stringify(o);
  const initial = useRef(json);
  const ready = useRef(false);
  const [restored, setRestored] = useState(false);
  const isEmpty = opts.isEmpty ? opts.isEmpty(value) : json === initial.current;

  useEffect(() => {
    if (!enabled) return;
    try {
      const raw = localStorage.getItem(key);
      if (raw && raw !== initial.current) {
        restore(JSON.parse(raw));
        setRestored(true);
      } else if (raw) localStorage.removeItem(key);
    } catch { /* corrupt or blocked storage: start blank */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!enabled) return;
    // Skip the first run: it sees the pre-restore value and would wipe the saved draft.
    if (!ready.current) { ready.current = true; return; }
    try {
      if (isEmpty) localStorage.removeItem(key);
      else localStorage.setItem(key, json);
    } catch { /* storage full or blocked */ }
    if (isEmpty) setRestored(false);
  }, [enabled, key, json, isEmpty]);

  return {
    restored,
    dismiss: () => setRestored(false),
    /** Forget the saved draft now (e.g. right after a successful submit). */
    clear: () => { setRestored(false); try { localStorage.removeItem(key); } catch { /* ignore */ } },
  };
}

/** "Restored" note with a Discard button; `onDiscard` should reset the form to empty. */
export function DraftNotice({ draft, onDiscard }: { draft: { restored: boolean; dismiss: () => void }; onDiscard: () => void }) {
  if (!draft.restored) return null;
  return (
    <p className="row muted small" style={{ margin: 0 }}>
      Restored your unsaved entries.
      <button type="button" className="wp-button ghost sm" onClick={() => { draft.dismiss(); onDiscard(); }}>DISCARD</button>
    </p>
  );
}
