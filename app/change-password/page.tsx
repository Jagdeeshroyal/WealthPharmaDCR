import { redirect } from 'next/navigation';
import { requireSession } from '@/lib/auth';
import { logout } from '../actions';
import ForcedChangeForm from './ForcedChangeForm';

export const dynamic = 'force-dynamic';

export default async function ChangePasswordPage() {
  const user = await requireSession();
  if (!user.must_change_password) redirect('/');
  return (
    <div className="login-wrap">
      <div className="wp-card login-card stack" style={{ gap: 16 }}>
        <div className="brand login-brand"><img className="brandLogo" src="/wealth-pharma-logo.png" alt="Wealth Pharma logo" /><span>WEALTH PHARMA<small>PRIVATE LIMITED</small></span></div>
        <p>Welcome, {user.name}. Your password was set by an administrator. Please choose a new one to continue.</p>
        <ForcedChangeForm />
        <form action={logout}><button className="wp-button sm ghost">Log out</button></form>
      </div>
    </div>
  );
}
