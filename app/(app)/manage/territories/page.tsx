import { requireManager } from '@/lib/auth';
import { all } from '@/lib/db';
import TownForm from './TownForm';

interface TownRow { id: number; name: string; district: string; state: string; pincode: string; distance_km: number; doctors: number; employees: string | null }

export default async function TownsPage() {
  await requireManager();
  const towns = await all<TownRow>(`
    SELECT t.*,
      (SELECT COUNT(*) FROM doctors d WHERE d.town_id = t.id AND d.status = 'APPROVED') AS doctors,
      (SELECT GROUP_CONCAT(u.name, ', ') FROM user_towns ut JOIN users u ON u.id = ut.user_id WHERE ut.town_id = t.id) AS employees
    FROM towns t ORDER BY t.state, t.district, t.name`);

  return (
    <div className="stack">
      <div className="page-head"><h1>Territories</h1><p>Territories employees can select when submitting a DCR. Assign territories to employees from the Team tab.</p></div>
      <section className="wp-card"><h2>Add territory</h2><TownForm /></section>
      <section>
        <h2>All territories ({towns.length})</h2>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Territory</th><th>District</th><th>State</th><th>Pincode</th><th className="num">Distance (km)</th><th className="num">Doctors</th><th>Assigned to</th></tr></thead>
            <tbody>
              {towns.length === 0 && <tr><td colSpan={7} className="empty">No territories yet.</td></tr>}
              {towns.map((t) => (
                <tr key={t.id}><td>{t.name}</td><td>{t.district}</td><td>{t.state}</td><td>{t.pincode}</td><td className="num">{t.distance_km}</td><td className="num">{t.doctors}</td><td className="small">{t.employees ?? <span className="muted">—</span>}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
