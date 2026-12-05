import { requireTerritoryManager } from '@/lib/auth';
import { all } from '@/lib/db';
import TownForm from './TownForm';
import EditTown from './EditTown';

interface TownRow { id: number; parent_town_id: number | null; name: string; district: string; state: string; pincode: string; distance_km: number; doctors: number; employees: string | null }

export default async function TownsPage() {
  await requireTerritoryManager();
  const towns = await all<TownRow>(`
    SELECT t.*,
      (SELECT COUNT(*) FROM doctors d WHERE d.town_id = t.id AND d.status = 'APPROVED' AND d.deleted_at IS NULL) AS doctors,
      (SELECT GROUP_CONCAT(u.name, ', ') FROM user_towns ut JOIN users u ON u.id = ut.user_id WHERE ut.town_id = t.id) AS employees
    FROM towns t ORDER BY t.state, t.district, t.name`);
  // Main territories first, each followed by its sub-territories.
  const mains = towns.filter((t) => t.parent_town_id == null);
  const ordered = [...mains.flatMap((m) => [m, ...towns.filter((t) => t.parent_town_id === m.id)])];
  const parents = mains.map((m) => ({ id: m.id, name: `${m.name} (${m.district})` }));

  return (
    <div className="stack">
      <div className="page-head"><h1>Territories</h1><p>Main territories are selected in the DCR; their sub-territories are ticked under them. Doctors can belong to either. Assign main territories to employees from the Team tab.</p></div>
      <section className="wp-card"><h2>Add territory or sub-territory</h2><TownForm parents={parents} /></section>
      <section>
        <h2>All territories ({mains.length}) and sub-territories ({towns.length - mains.length})</h2>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Territory</th><th>District</th><th>State</th><th>Pincode</th><th className="num">Distance (km)</th><th className="num">Doctors</th><th>Assigned to</th><th></th></tr></thead>
            <tbody>
              {towns.length === 0 && <tr><td colSpan={8} className="empty">No territories yet.</td></tr>}
              {ordered.map((t) => (
                <tr key={t.id}><td>{t.parent_town_id ? <span className="sub-town">↳ {t.name}</span> : <strong>{t.name}</strong>}</td><td>{t.district}</td><td>{t.state}</td><td>{t.pincode}</td><td className="num">{t.distance_km}</td><td className="num">{t.doctors}</td><td className="small">{t.employees ?? <span className="muted">—</span>}</td>
                  <td><EditTown id={t.id} values={{ name: t.name, district: t.district, state: t.state, pincode: t.pincode, distanceKm: String(t.distance_km), parentId: t.parent_town_id ? String(t.parent_town_id) : '' }} parents={parents} /></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
