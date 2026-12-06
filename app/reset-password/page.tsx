import Link from 'next/link';
import { resetTokenUser } from '@/lib/passwordReset';
import ResetPasswordForm from './ResetPasswordForm';

export const dynamic = 'force-dynamic';

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = '' } = await searchParams;
  const valid = (await resetTokenUser(token)) !== null;
  return (
    <div className="login-wrap">
      <div className="wp-card login-card stack" style={{ gap: 16 }}>
        <div className="brand login-brand"><img className="brandLogo" src="/wealth-pharma-logo.png" alt="Wealth Pharma logo" /><span>WEALTH PHARMA<small>PRIVATE LIMITED</small></span></div>
        {valid ? <ResetPasswordForm token={token} /> : (
          <>
            <p className="wp-error">This reset link is invalid or has expired.</p>
            <Link href="/forgot-password" className="wp-button">REQUEST A NEW LINK</Link>
          </>
        )}
      </div>
    </div>
  );
}
