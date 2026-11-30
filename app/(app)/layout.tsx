import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { evaluateUser } from '@/lib/compliance';
import Tabs, { ManageLink } from './Tabs';
import TableLabels from './TableLabels';
import ProfileMenu from './ProfileMenu';
import { roleLabel } from '@/lib/constants';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const status = await evaluateUser(user);
  const isManager = user.role === 'MANAGER';
  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Link href="/dcr" className="brand"><img className="brandLogo" src="/wealth-pharma-logo.png" alt="Wealth Pharma logo" /><span>WEALTH PHARMA<small>PRIVATE LIMITED</small></span></Link>
          <div className="who">
            <ManageLink />
            <ProfileMenu name={user.name} role={roleLabel(user)} />
          </div>
        </div>
        <Tabs isManager={isManager} dcrBlocked={status.blocked} />
      </header>
      <main className="main">{children}</main>
      <TableLabels />
    </>
  );
}
