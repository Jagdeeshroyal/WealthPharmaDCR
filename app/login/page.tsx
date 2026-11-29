import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import LoginForm from './LoginForm';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (await currentUser()) redirect('/dcr');
  return (
    <div className="login-wrap">
      <div className="wp-card login-card">
        <div className="brand login-brand"><img className="brandLogo" src="/wealth-pharma-logo.png" alt="Wealth Pharma logo" /><span>WEALTH PHARMA<small>PRIVATE LIMITED</small></span></div>
        <LoginForm />
      </div>
    </div>
  );
}
