'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { submitDcr } from '../../actions';
import SavedModal from '../SavedModal';
import DateInput from '../../DateInput';

export interface TownOpt { id: number; name: string; district: string }
export interface DoctorOpt { id: number; name: string; specialization: string; townId: number }

interface Row { key: number; doctorId: string; targeted: string; confirmed: string; reason: string }

const INITIAL_ROWS = 12; // rows shown on load; only filled rows are submitted (min is minDoctors)
let nextKey = 1;
const blankRow = (): Row => ({ key: nextKey++, doctorId: '', targeted: '', confirmed: '', reason: '' });
const blankRows = (n: number) => Array.from({ length: n }, blankRow);
const inr = (n: number) => n.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

export default function DcrForm({ today, minDate, towns, doctors, submittedDates, minDoctors, vacation }: {
  today: string; minDate: string; towns: TownOpt[]; doctors: DoctorOpt[]; submittedDates: string[]; minDoctors: number;
  /** date → reason (holiday / approved leave): DCR isn't allowed on these days. */
  vacation: Record<string, string>;
}) {
  const router = useRouter();
  const [date, setDate] = useState(today);
  const [townId, setTownId] = useState('');
  const [rows, setRows] = useState<Row[]>(() => blankRows(INITIAL_ROWS));
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  const townDoctors = useMemo(() => doctors.filter((d) => String(d.townId) === townId), [doctors, townId]);
  const filled = rows.filter((r) => r.doctorId);
  const totals = filled.reduce((t, r) => ({ targeted: t.targeted + (Number(r.targeted) || 0), confirmed: t.confirmed + (Number(r.confirmed) || 0) }), { targeted: 0, confirmed: 0 });
  const alreadySubmitted = submittedDates.includes(date);
  const onVacation = vacation[date];
  const doctorById = useMemo(() => new Map(doctors.map((d) => [String(d.id), d])), [doctors]);
  // Town select sized to its longest option + 2 characters (plus padding/arrow).
  const townChars = Math.max('Select territory…'.length, ...towns.map((t) => `${t.name} (${t.district})`.length)) + 2;

  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const remove = (key: number) => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.key !== key) : rs));

  const changeTown = (id: string) => {
    setTownId(id);
    setRows(blankRows(INITIAL_ROWS)); // doctors are town-specific
  };

  const validate = (): string => {
    if (!date) return 'Enter a valid date as DD/MM/YYYY.';
    if (!townId) return 'Select the territory covered.';
    if (alreadySubmitted) return 'DCR for this date is already submitted.';
    if (onVacation) return `On Vacation (${onVacation}) — DCR can't be submitted for this date.`;
    for (const [i, r] of rows.entries()) {
      const any = r.doctorId || r.targeted || r.confirmed || r.reason;
      if (!any) continue;
      if (!r.doctorId) return `Row ${i + 1}: select a doctor.`;
      if (Number(r.targeted) < 0) return `Row ${i + 1}: Medical Store cannot be negative.`;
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
        entries: filled.map((r) => ({ doctorId: Number(r.doctorId), targetedSale: Number(r.targeted), confirmedSale: Number(r.confirmed), reason: r.reason })),
      });
      if (res.ok) setSaved(true);
      else setError(res.error);
    });
  };

  const onOk = () => {
    setSaved(false);
    setTownId('');
    setRows(blankRows(INITIAL_ROWS));
    router.refresh();
  };

  return (
    <form onSubmit={submit} className="stack">
      <div className="wp-card">
        <div className="fit-row">
          <div className="field">
            <label htmlFor="date">Date</label>
            <DateInput id="date" className="fit-date" value={date} min={minDate} max={today} onChange={setDate} required maxMessage="DCR can't be filed for a future date." />
            {alreadySubmitted && <span className="wp-error">Already submitted for this date.</span>}
            {!alreadySubmitted && onVacation && <span className="wp-error">On Vacation — {onVacation}. DCR not allowed.</span>}
          </div>
          <div className="field">
            <label htmlFor="town">Territory covered</label>
            <select id="town" className="wp-input" style={{ width: `calc(${townChars}ch + 64px)` }} value={townId} onChange={(e) => changeTown(e.target.value)} required>
              <option value="">Select territory…</option>
              {towns.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.district})</option>)}
            </select>
          </div>
        </div>
        {towns.length === 0 && <p className="muted small">No territories yet — a manager must add territories first.</p>}
        {townId && townDoctors.length < minDoctors && (
          <p className="wp-error">Only {townDoctors.length} approved doctor(s) in this territory. Add doctors under Manage → Doctors (needs manager approval).</p>
        )}
      </div>

      <div className="table-wrap">
        <table className="dcr-table">
          <thead>
            <tr><th>#</th><th>Name</th><th>Speciality</th><th className="num">Medical Store (₹)</th><th className="num">Business (₹) <span className="req">*</span></th><th>Reason</th><th></th></tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const taken = new Set(rows.filter((o) => o.key !== r.key).map((o) => o.doctorId));
              return (
                <tr key={r.key}>
                  <td className="idx">{i + 1}</td>
                  <td>
                    <select className="wp-input" value={r.doctorId} disabled={!townId} onChange={(e) => update(r.key, { doctorId: e.target.value })} aria-label={`Doctor row ${i + 1}`}>
                      <option value="">{townId ? 'Select doctor…' : 'Select territory first'}</option>
                      {townDoctors.filter((d) => !taken.has(String(d.id))).map((d) => <option key={d.id} value={d.id}>Dr. {d.name}</option>)}
                    </select>
                  </td>
                  <td className="spec"><input className="wp-input" readOnly tabIndex={-1} value={doctorById.get(r.doctorId)?.specialization ?? ''} aria-label={`Speciality row ${i + 1}`} /></td>
                  <td className="num"><input className="wp-input" type="number" min="0" step="1" inputMode="numeric" value={r.targeted} onChange={(e) => update(r.key, { targeted: e.target.value })} aria-label={`Medical store row ${i + 1}`} /></td>
                  <td className="num"><input className="wp-input" type="number" min="0" step="1" inputMode="numeric" value={r.confirmed} onChange={(e) => update(r.key, { confirmed: e.target.value })} aria-label={`Business row ${i + 1}`} /></td>
                  <td><input className="wp-input" maxLength={500} value={r.reason} onChange={(e) => update(r.key, { reason: e.target.value })} aria-label={`Reason row ${i + 1}`} /></td>
                  <td><button type="button" className="wp-button ghost sm" onClick={() => remove(r.key)} disabled={rows.length <= 1} aria-label={`Remove row ${i + 1}`}>✕</button></td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr><td></td><td>{filled.length} doctor(s)</td><td></td><td className="num">{inr(totals.targeted)}</td><td className="num">{inr(totals.confirmed)}</td><td colSpan={2}></td></tr>
          </tfoot>
        </table>
      </div>

      <div className="row">
        <button type="button" className="wp-button outline" onClick={() => setRows((rs) => [...rs, blankRow()])} disabled={!townId}>+ ADD DOCTOR ROW</button>
        <span className="spacer" />
        {error && <span className="wp-error">{error}</span>}
        <button className="wp-button" disabled={pending || !!onVacation}>{pending ? 'SUBMITTING…' : 'SUBMIT DCR'}</button>
      </div>

      {saved && <SavedModal message="Your DCR has been submitted." onOk={onOk} />}
    </form>
  );
}
