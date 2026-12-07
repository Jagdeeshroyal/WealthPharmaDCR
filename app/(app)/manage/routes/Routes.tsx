'use client';

import { useState } from 'react';
import { deleteRoute, saveRoute } from '../../../actions';
import { routeKey, subIdsOf, territoryIdsOf } from '@/lib/routes';
import { fmtDate } from '@/lib/dates';
import SavedModal from '../../SavedModal';
import { useSubmit } from '../../useSubmit';
import { DraftNotice, useDraft } from '../../useDraft';

type Territory = { id: number; name: string; district: string; distance_km: number };
type Sub = { id: number; name: string; parentId: number };
type Route = { key: string; territoryId: number; km: number; savedBy: string; savedOn: string };


export default function Routes({ territories, subs, routes }: { territories: Territory[]; subs: Sub[]; routes: Route[] }) {
  const [townId, setTownId] = useState('');
  const [subIds, setSubIds] = useState<number[]>([]);
  const [km, setKm] = useState('');
  const [filter, setFilter] = useState('');
  const { pending, error, saved, closeSaved, run } = useSubmit();
  const draft = useDraft('route', { townId, subIds, km }, (d) => {
    if (!d.townId || !territories.some((t) => String(t.id) === d.townId)) return;
    setTownId(d.townId);
    setSubIds((d.subIds ?? []).filter((id) => subs.some((s) => s.id === id && String(s.parentId) === d.townId)));
    setKm(d.km ?? '');
  }, { isEmpty: (v) => !v.km && !v.subIds.length });

  const subName = new Map(subs.map((s) => [s.id, s.name]));
  const townName = new Map(territories.map((t) => [t.id, t.name]));
  const townSubs = subs.filter((s) => String(s.parentId) === townId);
  const existing = townId ? routes.find((r) => r.key === routeKey(Number(townId), subIds)) : undefined;
  const label = (r: Route) => subIdsOf(r.key).map((id) => subName.get(id) ?? `#${id}`).join(', ') || 'Territory only';
  const shown = routes
    .filter((r) => !filter || territoryIdsOf(r.key).includes(Number(filter)))
    .map((r) => ({ ...r, multi: territoryIdsOf(r.key).length > 1, town: territoryIdsOf(r.key).map((id) => townName.get(id) ?? `#${id}`).join(' + '), subs: label(r) }))
    .sort((a, b) => a.town.localeCompare(b.town) || subIdsOf(a.key).length - subIdsOf(b.key).length || a.subs.localeCompare(b.subs));

  const pickTown = (id: string) => { setTownId(id); setSubIds([]); setKm(''); };
  const edit = (r: Route) => { setTownId(String(r.territoryId)); setSubIds(subIdsOf(r.key)); setKm(String(r.km)); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    run(() => saveRoute(Number(townId), subIds, Number(km)), () => { draft.clear(); setSubIds([]); setKm(''); });
  };

  return (
    <>
      <form className="wp-card stack" style={{ gap: 16 }} onSubmit={save}>
        <h2 style={{ margin: 0 }}>Add or update a route</h2>
        <DraftNotice draft={draft} onDiscard={() => { setTownId(''); setSubIds([]); setKm(''); }} />
        <div className="field">
          <label htmlFor="rt-town">Territory</label>
          <select id="rt-town" className="wp-input" style={{ maxWidth: 360 }} value={townId} onChange={(e) => pickTown(e.target.value)} required>
            <option value="">Select territory…</option>
            {territories.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.district})</option>)}
          </select>
        </div>
        {townId && (
          <fieldset className="field sub-territories" style={{ marginTop: 0 }}>
            <legend>Sub-territories on this route {townSubs.length === 0 && <span className="muted small">— none added under this territory</span>}</legend>
            <div className="sub-opts">
              {townSubs.map((s) => (
                <label key={s.id} className={`joint-opt${subIds.includes(s.id) ? ' on' : ''}`}>
                  <input type="checkbox" checked={subIds.includes(s.id)} onChange={(e) => setSubIds((ids) => (e.target.checked ? [...ids, s.id] : ids.filter((i) => i !== s.id)))} />
                  {s.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <div className="field">
          <label htmlFor="rt-km">Round-trip km</label>
          <input id="rt-km" className="wp-input" style={{ width: 140 }} type="number" min="1" max="2000" step="0.1" inputMode="decimal" value={km} onChange={(e) => setKm(e.target.value)} required />
          {existing && <span className="muted small">Saved already as {existing.km} km — saving replaces it.</span>}
        </div>
        <div className="row">
          <button className="wp-button" disabled={pending || !townId}>{pending ? 'SAVING…' : existing ? 'UPDATE ROUTE' : 'SAVE ROUTE'}</button>
          {error && <span className="wp-error">{error}</span>}
        </div>
      </form>

      <section>
        <div className="row" style={{ alignItems: 'center' }}>
          <h2 style={{ margin: 0 }}>Saved routes ({shown.length})</h2>
          <span className="spacer" />
          <select className="wp-input" style={{ width: 'auto' }} value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter by territory">
            <option value="">All territories</option>
            {territories.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Territory</th><th>Sub-territories</th><th className="num">Round trip (km)</th><th>Saved by</th><th>On</th><th></th></tr></thead>
            <tbody>
              {shown.length === 0 && <tr><td colSpan={6} className="empty">No routes saved yet. Territory only defaults to 2 × its distance.</td></tr>}
              {shown.map((r) => (
                <tr key={r.key}><td>{r.town}</td><td>{r.subs}</td><td className="num">{r.km}</td><td>{r.savedBy}</td><td className="small">{fmtDate(r.savedOn)}</td>
                  <td><div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                    {!r.multi && <button type="button" className="wp-button ghost sm" onClick={() => edit(r)}>EDIT</button>}
                    <button type="button" className="wp-button ghost sm" disabled={pending} aria-label={`Delete route ${r.town} ${r.subs}`}
                      onClick={() => confirm(`Delete route ${r.town} → ${r.subs}?`) && run(() => deleteRoute(r.key), undefined, false)}>✕</button>
                  </div></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {saved && <SavedModal message={saved} onOk={closeSaved} />}
    </>
  );
}
