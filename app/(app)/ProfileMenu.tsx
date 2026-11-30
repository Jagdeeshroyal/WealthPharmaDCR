'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { logout } from '../actions';

/** Top-right avatar with a dropdown: View profile, Log out. */
export default function ProfileMenu({ name, role }: { name: string; role: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);

  return (
    <div className="profile" ref={ref}>
      <button type="button" className="avatar" aria-haspopup="menu" aria-expanded={open} aria-label="Profile menu" onClick={() => setOpen((o) => !o)}>{initials}</button>
      {open && (
        <div className="profile-menu" role="menu">
          <div className="profile-head"><strong>{name}</strong><span>{role}</span></div>
          <Link href="/profile" role="menuitem" onClick={() => setOpen(false)}>View profile</Link>
          <form action={logout}><button role="menuitem">Log out</button></form>
        </div>
      )}
    </div>
  );
}
