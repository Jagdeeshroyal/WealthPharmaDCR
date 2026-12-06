import ForgotPasswordForm from './ForgotPasswordForm';

export default function ForgotPasswordPage() {
  return (
    <div className="login-wrap">
      <div className="wp-card login-card stack" style={{ gap: 16 }}>
        <div className="brand login-brand"><img className="brandLogo" src="/wealth-pharma-logo.png" alt="Wealth Pharma logo" /><span>WEALTH PHARMA<small>PRIVATE LIMITED</small></span></div>
        <ForgotPasswordForm />
      </div>
    </div>
  );
}
