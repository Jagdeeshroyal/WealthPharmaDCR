'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { rejectJointDcr, submitDcr } from '../../actions';
import SavedModal from '../SavedModal';
import { DraftNotice, useDraft } from '../useDraft';
import DateInput from '../../DateInput';
import { routeKey } from '@/lib/routes';
import { isSunday } from '@/lib/dates';

export interface TownOpt { id: number; name: string; district: string; distance_km: number }
export interface SubOpt { id: number; name: string; townId: number }
export interface JointOpt { key: string; label: string; name: string | null }
export interface DoctorOpt { id: number; name: string; specialization: string; shop: string; townId: number }

interface Row { key: number; doctorId: string; confirmed: string; reason: string }
/** A joint-work DCR an employee filed for this user, opened for review. */
export interface ReviewDraft { id: number; date: string; townId: number; fromName: string; subIds: number[]; rows: Omit<Row, 'key'>[] }
/** The user's own DCR a superior unlocked for correction: date fixed, everything else editable. */
export interface EditDcr { id: number; date: string; townId: number; byName: string; reason: string; subIds: number[]; rows: Omit<Row, 'key'>[] }

const INITIAL_ROWS = 12; // rows shown on load; only filled rows are submitted (min is minDoctors)
let nextKey = 1;
const blankRow = (): Row => ({ key: nextKey++, doctorId: '', confirmed: '', reason: '' });
const blankRows = (n: number) => Array.from({ length: n }, blankRow);
const isBlankRow = (r: Omit<Row, 'key'>) => !r.doctorId && !r.confirmed && !r.reason;

const inr = (n: number) => n.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

export default function DcrForm({ today, todayOpen, minDate, initialDate, edit, towns, subs, routes, baseTownId, selfApproves, doctors, submittedDates, minDoctors, vacation, joint, review, draftDates }: {
  today: string; minDate: string;
  /** False before 3 PM: today's DCR isn't open yet. */
  todayOpen: boolean; towns: TownOpt[]; doctors: DoctorOpt[]; submittedDates: string[]; minDoctors: number;
  /** Sub-territories of the user's territories. */
  subs: SubOpt[];
  /** route key → approved round-trip km. */
  routes: Record<string, number>;
  /** The user's base (headquarters): that territory alone has no travel km. */
  baseTownId: number | null;
  /** Top DCR level (ZSM): a new route's km is approved on submit. */
  selfApproves: boolean;
  /** date → reason (holiday / approved leave): DCR isn't allowed on these days. */
  vacation: Record<string, string>;
  /** Joint-work managers in the user's reporting line; name is null when the post isn't filled. */
  joint: JointOpt[];
  /** When set, the form edits this draft: date and territory are fixed. */
  review?: ReviewDraft;
  /** When set, the form corrects this unlocked DCR. */
  edit?: EditDcr;
  /** Date to open the form on (a day whose DCR was deleted, to file again). */
  initialDate?: string;
  /** date → employee name: a joint DCR for that date is waiting for review. */
  draftDates: Record<string, string>;
}) {
  const router = useRouter();
  const loaded = review ?? edit;
  const [date, setDate] = useState(loaded?.date ?? initialDate ?? today);
  const [townId, setTownId] = useState(loaded ? String(loaded.townId) : '');
  const [jointWith, setJointWith] = useState<string[]>([]);
  const [subIds, setSubIds] = useState<number[]>(loaded?.subIds ?? []);
  const [claimedKm, setClaimedKm] = useState('');
  const [rows, setRows] = useState<Row[]>(() => (loaded ? loaded.rows.map((r) => ({ ...r, key: nextKey++ })) : blankRows(INITIAL_ROWS)));
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');
  // Only a fresh DCR keeps a browser draft; reviews, corrections and re-files start from server data.
  const draft = useDraft('dcr',
    { date, townId, jointWith, subIds, claimedKm, rows: rows.filter((x) => !isBlankRow(x)).map(({ key: _, ...x }) => x) },
    (d) => {
      // Keep only territories, sub-territories and doctors still available.
      if (!towns.some((t) => String(t.id) === d.townId)) return;
      const docIds = new Set(doctors.map((x) => String(x.id)));
      const subOk = new Set(subs.filter((x) => String(x.townId) === d.townId).map((x) => x.id));
      const kept = (d.rows ?? []).map((x) => (docIds.has(x.doctorId) ? x : { ...x, doctorId: '' })).filter((x) => !isBlankRow(x));
      setDate(d.date || today);
      setTownId(d.townId!);
      setJointWith(d.jointWith ?? []);
      setSubIds((d.subIds ?? []).filter((id) => subOk.has(id)));
      setClaimedKm(d.claimedKm ?? '');
      setRows([...kept.map((x) => ({ ...x, key: nextKey++ })), ...blankRows(Math.max(0, INITIAL_ROWS - kept.length))]);
    },
    { enabled: !loaded && !initialDate, isEmpty: (v) => !v.townId && !v.rows.length });
  const discardDraft = () => {
    setDate(today);
    setTownId('');
    setJointWith([]);
    setSubIds([]);
    setClaimedKm('');
    setRows(blankRows(INITIAL_ROWS));
  };

  const townSubs = subs.filter((s) => String(s.townId) === townId);
  const town = towns.find((t) => String(t.id) === townId);
  // Known route → its km; territory only → 2 x distance; otherwise the user enters km for approval.
  const atBase = !!town && town.id === baseTownId && !subIds.length;
  const knownKm = !town ? null : atBase ? 0 : routes[routeKey(town.id, subIds)] ?? (subIds.length ? null : town.distance_km * 2);
  // Doctors of the territory and of the sub-territories ticked.
  const townDoctors = useMemo(() => doctors.filter((d) => String(d.townId) === townId || subIds.includes(d.townId)), [doctors, townId, subIds]);
  const subName = useMemo(() => new Map(subs.map((s) => [s.id, s.name])), [subs]);
  const filled = rows.filter((r) => r.doctorId);
  const totalBusiness = filled.reduce((t, r) => t + (Number(r.confirmed) || 0), 0);
  const alreadySubmitted = !loaded && submittedDates.includes(date);
  const draftFrom = loaded ? undefined : draftDates[date];
  const onVacation = vacation[date];
  const sunday = !!date && isSunday(date);
  // Why this date is closed for DCR: Sunday, a holiday ("Holiday — <name>") or approved leave (its leave type).
  const offMessage = !date ? '' : !loaded && date > today ? "DCR can't be filed for a future date."
    : sunday ? 'Sunday — weekly off. DCR not allowed.'
    : !loaded && date === today && !todayOpen ? "Today's DCR opens at 3:00 PM."

    : !onVacation ? '' : onVacation.startsWith('Holiday') ? `${onVacation}. DCR not allowed.`
    : `On approved leave (${onVacation}). DCR not allowed.`;
  // On a closed day only the date can be changed.
  const locked = !!offMessage;
  const doctorById = useMemo(() => new Map(doctors.map((d) => [String(d.id), d])), [doctors]);
  // Town select sized to its longest option + 2 characters (plus padding/arrow).
  const townChars = Math.max('Select territory…'.length, ...towns.map((t) => `${t.name} (${t.district})`.length)) + 2;

  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const remove = (key: number) => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.key !== key) : rs));

  const changeTown = (id: string) => {
    setTownId(id);
    setSubIds([]);
    setClaimedKm('');
    setRows(blankRows(INITIAL_ROWS)); // doctors are town-specific
  };

  // Unticking a sub-territory removes rows for its doctors.
  const toggleSub = (id: number, on: boolean) => {
    setSubIds((ids) => (on ? [...ids, id] : ids.filter((i) => i !== id)));
    setClaimedKm('');
    if (!on) setRows((rs) => rs.map((r) => (doctorById.get(r.doctorId)?.townId === id ? { ...r, doctorId: '', confirmed: '', reason: '' } : r)));
  };

  const validate = (): string => {
    if (!date) return 'Enter a valid date as DD/MM/YYYY.';
    if (!townId) return 'Select the territory covered.';
    if (alreadySubmitted) return 'DCR for this date is already submitted.';
    if (draftFrom) return `A joint DCR from ${draftFrom} for this date is waiting for your review. Review it instead.`;
    if (offMessage) return offMessage;
    if (knownKm == null && !(Number(claimedKm) > 0)) return 'Enter the round-trip km you travelled for this route.';
    for (const [i, r] of rows.entries()) {
      const any = r.doctorId || r.confirmed || r.reason;
      if (!any) continue;
      if (!r.doctorId) return `Row ${i + 1}: select a doctor.`;
      if (r.confirmed === '' || Number(r.confirmed) < 0) return `Row ${i + 1}: enter Business.`;
    }
    if (filled.length < minDoctors) return `At least ${minDoctors} doctors are required. You added ${filled.length}.`;
    return '';
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = validate();
    setError(v);
    if (v) return;
    start(async () => {
      const res = await submitDcr({
        date,
        townId: Number(townId),
        jointWith,
        reviewId: review?.id,
        editId: edit?.id,
        subTerritoryIds: subIds,
        claimedKm: knownKm == null ? Number(claimedKm) : undefined,
        entries: filled.map((r) => ({ doctorId: Number(r.doctorId), confirmedSale: Number(r.confirmed), reason: r.reason })),
      });
      if (!res.ok) return setError(res.error);
      draft.clear();
      setSaved(true);
    });
  };

  const reject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!review) return;
    if (!rejectReason.trim()) return setRejectError('Enter a reason for rejecting.');
    start(async () => {
      const res = await rejectJointDcr(review.id, rejectReason);
      if (!res.ok) return setRejectError(res.error);
      router.push('/dcr');
      router.refresh();
    });
  };

  const onOk = () => {
    setSaved(false);
    if (loaded || initialDate) {
      router.push('/dcr');
      router.refresh();
      return;
    }
    setTownId('');
    setJointWith([]);
    setSubIds([]);
    setClaimedKm('');
    setRows(blankRows(INITIAL_ROWS));
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="stack">
      <DraftNotice draft={draft} onDiscard={discardDraft} />
      <div className="wp-card">
        <div className="fit-row">
          <div className="field">
            <label htmlFor="date">Date</label>
            <DateInput id="date" className="fit-date" disabled={!!loaded} value={date} min={loaded ? undefined : minDate} max={today} onChange={setDate} required maxMessage="DCR can't be filed for a future date." />
            {alreadySubmitted && <span className="wp-error">Already submitted for this date.</span>}
            {!alreadySubmitted && offMessage && <span className="wp-error">{offMessage}</span>}
            {draftFrom && <span className="wp-error">Joint DCR from {draftFrom} waiting for your review.</span>}
          </div>
          <div className="field">
            <label htmlFor="town">Territory covered</label>
            <select id="town" className="wp-input" style={{ width: `calc(${townChars}ch + 64px)` }} value={townId} onChange={(e) => changeTown(e.target.value)} disabled={!!review || locked} required>
              <option value="">Select territory…</option>
              {towns.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.district})</option>)}
            </select>
          </div>
          {joint.length > 0 && (
            <fieldset className="field joint-with">
              <legend>Joint work with</legend>
              <div className="joint-opts">
              {joint.map((j) => (
                <label key={j.key} className={`joint-opt${j.name ? '' : ' disabled'}${jointWith.includes(j.key) ? ' on' : ''}`} title={j.name ? `${j.label}: ${j.name}` : `No ${j.label} assigned yet`}>
                  <input type="checkbox" disabled={!j.name || locked} checked={jointWith.includes(j.key)}
                    onChange={(e) => setJointWith((w) => (e.target.checked ? [...w, j.key] : w.filter((k) => k !== j.key)))} />
                  {j.key === j.label.toUpperCase() ? j.label : j.key}{j.name && <span className="muted"> · {j.name}</span>}
                </label>
              ))}
              </div>
            </fieldset>
          )}
        </div>
        {townSubs.length > 0 && (
          <fieldset className="field sub-territories">
            <legend>Sub-territories covered <span className="muted small">(tick all you visited, or none)</span></legend>
            <div className="sub-opts">
              {townSubs.map((s) => (
                <label key={s.id} className={`joint-opt${subIds.includes(s.id) ? ' on' : ''}`}>
                  <input type="checkbox" disabled={locked} checked={subIds.includes(s.id)}
                    onChange={(e) => toggleSub(s.id, e.target.checked)} />
                  {s.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {town && (knownKm != null
          ? <p className="travel-km">{atBase ? <>Base (headquarters) — <strong>no travel km</strong></> : <>Travel (round trip): <strong>{knownKm} km</strong></>}</p>
          : <div className="field travel-km">
              <label htmlFor="claimed-km">Round-trip km travelled</label>
              <input id="claimed-km" className="wp-input" style={{ width: 140 }} type="number" min="1" max="2000" step="0.1" inputMode="decimal" disabled={locked} value={claimedKm} onChange={(e) => setClaimedKm(e.target.value)} />
              <span className="muted small">{selfApproves ? 'New route — the km you enter is saved for this route and filled in automatically next time.' : 'New route — your manager approves the km, then it is filled in automatically next time.'}</span>
            </div>)}
        {towns.length === 0 && <p className="muted small">No territories yet — a manager must add territories first.</p>}
        {townId && townDoctors.length < minDoctors && (
          <p className="wp-error">Only {townDoctors.length} approved doctor(s) in this territory and the sub-territories ticked. Add doctors under Manage → Doctors (needs manager approval).</p>
        )}
      </div>

      <div className="table-wrap">
        <table className="dcr-table">
          <thead>
            <tr><th>#</th><th>Name</th><th>Speciality</th><th>Medical Store</th><th className="num">Business (₹) <span className="req">*</span></th><th>Reason</th><th></th></tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const taken = new Set(rows.filter((o) => o.key !== r.key).map((o) => o.doctorId));
              return (
                <tr key={r.key}>
                  <td className="idx">{i + 1}</td>
                  <td>
                    <select className="wp-input" value={r.doctorId} disabled={!townId || locked} onChange={(e) => update(r.key, { doctorId: e.target.value })} aria-label={`Doctor row ${i + 1}`}>
                      <option value="">{townId ? 'Select doctor…' : 'Select territory first'}</option>
                      {townDoctors.filter((d) => !taken.has(String(d.id))).map((d) => <option key={d.id} value={d.id}>Dr. {d.name}{subName.has(d.townId) ? ` — ${subName.get(d.townId)}` : ''}</option>)}
                    </select>
                  </td>
                  <td className="spec"><input className="wp-input" readOnly tabIndex={-1} value={doctorById.get(r.doctorId)?.specialization ?? ''} aria-label={`Speciality row ${i + 1}`} /></td>
                  <td className="spec"><input className="wp-input" readOnly tabIndex={-1} value={doctorById.get(r.doctorId)?.shop ?? ''} aria-label={`Medical store row ${i + 1}`} /></td>
                  <td className="num"><input className="wp-input" type="number" min="0" step="1" inputMode="numeric" disabled={locked} value={r.confirmed} onChange={(e) => update(r.key, { confirmed: e.target.value })} aria-label={`Business row ${i + 1}`} /></td>
                  <td><input className="wp-input" maxLength={500} disabled={locked} value={r.reason} onChange={(e) => update(r.key, { reason: e.target.value })} aria-label={`Reason row ${i + 1}`} /></td>
                  <td><button type="button" className="wp-button ghost sm" onClick={() => remove(r.key)} disabled={rows.length <= 1 || locked} aria-label={`Remove row ${i + 1}`}>✕</button></td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr><td></td><td>{filled.length} doctor(s)</td><td></td><td></td><td className="num">{inr(totalBusiness)}</td><td colSpan={2}></td></tr>
          </tfoot>
        </table>
      </div>

      <div className="row">
        <button type="button" className="wp-button outline" onClick={() => setRows((rs) => [...rs, blankRow()])} disabled={!townId || locked}>+ ADD DOCTOR ROW</button>
        <span className="spacer" />
        {error && <span className="wp-error">{error}</span>}
        {loaded && <button type="button" className="wp-button outline" onClick={() => router.push('/dcr')}>CANCEL</button>}
        {review && <button type="button" className="wp-button danger" disabled={pending} onClick={() => { setRejectError(''); setRejecting(true); }}>REJECT</button>}
        <button className="wp-button" disabled={pending || locked}>{pending ? 'SUBMITTING…' : edit ? 'SAVE DCR' : 'SUBMIT DCR'}</button>
      </div>

      {rejecting && review && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="rj-title" onKeyDown={(e) => e.key === 'Escape' && setRejecting(false)}>
          <div className="modal">
            <h3 id="rj-title" style={{ marginTop: 0 }}>Reject joint DCR?</h3>
            <p>{review.fromName} will be emailed the reason. This draft is removed from your DCRs; their own DCR is not changed.</p>
            <textarea className="wp-input" rows={3} maxLength={500} placeholder="Reason" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} aria-label="Reason for rejecting" autoFocus />
            {rejectError && <p className="wp-error">{rejectError}</p>}
            <div className="row" style={{ justifyContent: 'center' }}>
              <button type="button" className="wp-button ghost" onClick={() => setRejecting(false)}>CANCEL</button>
              <button type="button" className="wp-button danger" disabled={pending} onClick={reject}>{pending ? 'REJECTING…' : 'REJECT'}</button>
            </div>
          </div>
        </div>
      )}

      {saved && <SavedModal message={review ? 'Joint DCR submitted.' : edit ? 'DCR corrected and saved.' : 'Your DCR has been submitted.'} onOk={onOk} />}
    </form>
  );
}
