import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { evaluateUser } from '@/lib/compliance';
import Tabs, { ManageLink } from './Tabs';
import TableLabels from './TableLabels';
import ProfileMenu from './ProfileMenu';
import Notifications from './Notifications';
import { DraftScope } from './useDraft';
import { all } from '@/lib/db';
import { filesDcr, homePath, roleLabel } from '@/lib/constants';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [status, notices] = await Promise.all([
    evaluateUser(user),
    all<{ id: number; message: string; created_at: string }>(
      'SELECT id, message, created_at FROM notifications WHERE user_id = ? AND read_at IS NULL ORDER BY id', user.id),
  ]);
  const isManager = user.role === 'MANAGER';
  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Link href={homePath(user)} className="brand"><img className="brandLogo" src="/wealth-pharma-logo.png" alt="Wealth Pharma logo" /><span>WEALTH PHARMA<small>PRIVATE LIMITED</small></span></Link>
          <div className="who">
            <ManageLink />
            <ProfileMenu name={user.name} role={roleLabel(user)} />
          </div>
        </div>
        <Tabs isManager={isManager} dcrBlocked={status.blocked} showDcr={filesDcr(user)} />
      </header>
      <main className="main"><Notifications items={notices} /><DraftScope userId={user.id}>{children}</DraftScope></main>
      <TableLabels />
    </>
  );
}
