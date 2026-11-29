import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { evaluateUser } from '@/lib/compliance';
import { logout } from '../actions';
import Tabs, { ManageLink } from './Tabs';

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
            <span><strong>{user.name}</strong> · {isManager ? 'Manager' : 'Employee'}</span>
            <ManageLink />
            <form action={logout}><button className="linkbtn">Sign out</button></form>
          </div>
        </div>
        <Tabs isManager={isManager} dcrBlocked={status.blocked} />
      </header>
      <main className="main">{children}</main>
    </>
  );
}
