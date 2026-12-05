import { requireUser } from '@/lib/auth';
import { ManageTabs } from '../Tabs';
import { managesTerritories } from '@/lib/constants';

export default async function ManageLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="stack">
      <div>
        <div className="wp-eyebrow dark">Manage</div>
        <p className="muted small" style={{ margin: '4px 0 12px' }}>Master data used by DCR — not needed for daily work.</p>
        <ManageTabs canManageTerritories={managesTerritories(user)} />
      </div>
      {children}
    </div>
  );
}
