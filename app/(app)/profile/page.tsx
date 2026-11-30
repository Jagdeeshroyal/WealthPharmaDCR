import { requireUser } from '@/lib/auth';
import { getUser } from '@/lib/db';
import { fmtDate } from '@/lib/dates';

// Placeholder profile page — to be built out later.
export default async function ProfilePage() {
  const user = await requireUser();
  const manager = user.manager_id ? await getUser(user.manager_id) : null;
  const rows: [string, string][] = [
    ['Name', user.name],
    ['Username', user.username],
    ['Email', user.email],
    ['Role', user.is_admin ? 'Admin' : user.role === 'MANAGER' ? 'Manager' : 'Employee'],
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
    </div>
  );
}
