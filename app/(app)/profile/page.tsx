import { requireUser } from '@/lib/auth';
import { getUser } from '@/lib/db';
import { fmtDate } from '@/lib/dates';
import { roleLabel } from '@/lib/constants';
import ChangePasswordForm from './ChangePasswordForm';

export default async function ProfilePage() {
  const user = await requireUser();
  const manager = user.manager_id ? await getUser(user.manager_id) : null;
  const rows: [string, string][] = [
    ['Name', user.name],
    ['Employee ID', user.username],
    ['Email', user.email],
    ['Role', roleLabel(user)],
    ['Reports to', manager?.name ?? '—'],
    ['Joining date', fmtDate(user.joining_date)],
  ];
  return (
    <div className="stack">
      <div className="page-head"><h1>My Profile</h1></div>
      <section className="wp-card">
        <dl className="profile-details">
          {rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </section>
      <section className="wp-card">
        <h2>Change password</h2>
        <ChangePasswordForm />
      </section>
    </div>
  );
}
