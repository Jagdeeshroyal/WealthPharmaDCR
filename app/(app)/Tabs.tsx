'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function Tabs({ isManager, dcrBlocked }: { isManager: boolean; dcrBlocked: boolean }) {
  const path = usePathname();
  const tabs = [
    { href: '/dcr', label: 'DCR', disabled: dcrBlocked },
    { href: '/reports', label: isManager ? 'Reports' : 'My Reports' },
    { href: '/leave', label: 'Leave Plan' },
    { href: '/holidays', label: 'Holidays' },
    ...(isManager ? [{ href: '/team', label: 'Team' }] : []),
  ];
  return (
    <nav className="tabs">
      {tabs.map((t) =>
        t.disabled ? (
          <span key={t.href} className={`tab disabled${path.startsWith(t.href) ? ' active' : ''}`} title="DCR is blocked. Contact your manager.">{t.label} 🔒</span>
        ) : (
          <Link key={t.href} href={t.href} className={`tab${path.startsWith(t.href) ? ' active' : ''}`}>{t.label}</Link>
        ),
      )}
    </nav>
  );
}

export function ManageLink() {
  const path = usePathname();
  return <Link href="/manage/doctors" className={`linkbtn${path.startsWith('/manage') ? ' on' : ''}`}>⚙ Manage</Link>;
}

export function ManageTabs({ isManager }: { isManager: boolean }) {
  const path = usePathname();
  const tabs = [{ href: '/manage/doctors', label: 'Doctors' }, ...(isManager ? [{ href: '/manage/territories', label: 'Territories' }] : [])];
  return (
    <nav className="subtabs">
      {tabs.map((t) => <Link key={t.href} href={t.href} className={`wp-chip${path.startsWith(t.href) ? ' active' : ''}`}>{t.label}</Link>)}
    </nav>
  );
}
