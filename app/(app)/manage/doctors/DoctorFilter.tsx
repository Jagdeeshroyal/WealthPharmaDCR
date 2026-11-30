'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';

/** Territory dropdown + name search; updates the list as you change them (no Filter button). */
export default function DoctorFilter({ towns, town, q }: { towns: { id: number; name: string }[]; town: string; q: string }) {
  const router = useRouter();
  const path = usePathname();
  const [, start] = useTransition();
  const [terr, setTerr] = useState(town);
  const [text, setText] = useState(q);
  const first = useRef(true);

  const exportQs = new URLSearchParams([...(terr ? [['town', terr]] : []), ...(text.trim() ? [['q', text.trim()]] : [])]).toString();

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const t = setTimeout(() => {
      const p = new URLSearchParams();
      if (terr) p.set('town', terr);
      if (text.trim()) p.set('q', text.trim());
      const qs = p.toString();
      start(() => router.replace(qs ? `${path}?${qs}` : path, { scroll: false }));
    }, 250);
    return () => clearTimeout(t);
  }, [terr, text, path, router]);

  return (
    <div className="row filter-row">
      <input type="search" className="wp-input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search doctor name…" aria-label="Search doctor name" />
      <select className="wp-input" value={terr} onChange={(e) => setTerr(e.target.value)} aria-label="Filter by territory">
        <option value="">All territories</option>
        {towns.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      <a className="wp-button outline sm" href={`/manage/doctors/export${exportQs ? `?${exportQs}` : ''}`} download>EXPORT TO EXCEL</a>
    </div>
  );
}
