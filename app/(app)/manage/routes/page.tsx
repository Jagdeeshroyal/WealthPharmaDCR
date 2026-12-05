import { requireTerritoryManager } from '@/lib/auth';
import { all } from '@/lib/db';
import Routes from './Routes';

export default async function RoutesPage() {
  await requireTerritoryManager();
  const [territories, subs, routes] = await Promise.all([
    all<{ id: number; name: string; district: string; distance_km: number }>('SELECT id, name, district, distance_km FROM towns WHERE parent_town_id IS NULL ORDER BY name'),
    all<{ id: number; name: string; parentId: number }>('SELECT id, name, parent_town_id AS parentId FROM towns WHERE parent_town_id IS NOT NULL ORDER BY name'),
    all<{ key: string; territoryId: number; km: number; savedBy: string; savedOn: string }>(
      'SELECT r.route_key AS key, r.territory_id AS territoryId, r.round_trip_km AS km, u.name AS savedBy, substr(r.created_at, 1, 10) AS savedOn FROM route_distances r JOIN users u ON u.id = r.approved_by'),
  ]);
  return (
    <div className="stack">
      <div className="page-head">
        <h1>Routes</h1>
        <p>Round-trip km from base for a territory plus the sub-territories covered that day. A DCR on a saved route gets its km automatically;
          any other combination is claimed by the employee and approved by the manager, which adds it here.</p>
      </div>
      <Routes territories={territories} subs={subs} routes={routes} />
    </div>
  );
}
