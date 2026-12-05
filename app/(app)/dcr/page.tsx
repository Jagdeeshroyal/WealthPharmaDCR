import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { BLOCK_AFTER_DAYS, REMIND_AFTER_DAYS, evaluateUser } from '@/lib/compliance';
import { DCR_BACKDATE_DAYS, DESIGNATIONS, MIN_DOCTORS, filesDcr, selfApprovesKm } from '@/lib/constants';
import { redirect } from 'next/navigation';
import { all, inList, jointDesignations, jointManagers, townsForUser } from '@/lib/db';
import { addDays, fmtDate, ymd } from '@/lib/dates';
import { vacationDays } from '@/lib/vacation';
import DcrForm, { type DoctorOpt, type ReviewDraft, type SubOpt } from './DcrForm';

interface DraftRow { id: number; report_date: string; town_id: number; town: string; district: string; distance_km: number; from_name: string; doctors: number; confirmed: number }

const inr = (n: number) => n.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

export default async function DcrPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser();
  if (!filesDcr(user)) redirect('/reports');
  const status = await evaluateUser(user);

  if (status.blocked) {
    return (
      <div className="stack">
        <div className="page-head"><h1>Daily Call Record</h1></div>
        <div className="notice danger">
          <strong>DCR access is blocked.</strong> No DCR was submitted for {BLOCK_AFTER_DAYS} or more days (last activity {fmtDate(status.lastActivity)}).
          Only your manager can unblock it, with a reason for the missed submissions.
        </div>
      </div>
    );
  }

  if (!user.base_town_id) {
    return (
      <div className="stack">
        <div className="page-head"><h1>Daily Call Record</h1></div>
        <div className="notice danger"><strong>Your base location isn’t set.</strong> Ask your manager to set it on the Team page before filing a DCR.</div>
      </div>
    );
  }

  const today = ymd();
  const minDate = addDays(today, -DCR_BACKDATE_DAYS);
  // Joint-work DCRs that employees filed for this user, waiting for review.
  const drafts = await all<DraftRow>(`
    SELECT d.id, d.report_date, d.town_id, t.name AS town, t.district, t.distance_km, u.name AS from_name,
           COUNT(e.id) AS doctors, COALESCE(SUM(e.confirmed_sale), 0) AS confirmed
    FROM dcr d JOIN users u ON u.id = d.joint_from JOIN towns t ON t.id = d.town_id LEFT JOIN dcr_entries e ON e.dcr_id = d.id
    WHERE d.user_id = ? AND d.status = 'DRAFT' GROUP BY d.id ORDER BY d.report_date`, user.id);
  const sp = await searchParams;
  const reviewing = drafts.find((d) => String(d.id) === sp.review);

  let review: ReviewDraft | undefined;
  let towns = await townsForUser(user.id);
  if (reviewing) {
    const [rows, subRows] = await Promise.all([
      all<{ doctor_id: number; confirmed_sale: number; reason: string | null }>(
        'SELECT doctor_id, confirmed_sale, reason FROM dcr_entries WHERE dcr_id = ? ORDER BY id', reviewing.id),
      all<{ town_id: number }>('SELECT town_id FROM dcr_sub_territories WHERE dcr_id = ?', reviewing.id),
    ]);
    review = {
      id: reviewing.id, date: reviewing.report_date, townId: reviewing.town_id, fromName: reviewing.from_name,
      subIds: subRows.map((r) => r.town_id),
      rows: rows.map((r) => ({ doctorId: String(r.doctor_id), confirmed: String(r.confirmed_sale), reason: r.reason ?? '' })),
    };
    towns = [{ id: reviewing.town_id, name: reviewing.town, district: reviewing.district, distance_km: reviewing.distance_km }];
  }

  const townIds = towns.map((t) => t.id);
  const jointKeys = jointDesignations(user.designation);
  const townParams = townIds.length ? townIds : [0];
  // Doctors of the user's territories and of their sub-territories.
  const [doctors, submitted, vacation, managers, subs, routes] = await Promise.all([
    all<DoctorOpt>(`SELECT d.id, d.name, d.specialization, d.medical_shop_name AS shop, d.town_id AS townId FROM doctors d JOIN towns t ON t.id = d.town_id
      WHERE d.status = 'APPROVED' AND d.deleted_at IS NULL AND COALESCE(t.parent_town_id, t.id) IN (${inList(townIds.length)}) ORDER BY d.name`, ...townParams),
    all<{ report_date: string }>("SELECT report_date FROM dcr WHERE user_id = ? AND report_date >= ? AND status = 'SUBMITTED'", user.id, minDate),
    vacationDays([user.id], minDate, today),
    jointManagers(user.id, jointKeys),
    all<SubOpt>(`SELECT id, name, parent_town_id AS townId FROM towns WHERE parent_town_id IN (${inList(townIds.length)}) ORDER BY name`, ...townParams),
    all<{ route_key: string; round_trip_km: number }>(`SELECT route_key, round_trip_km FROM route_distances WHERE territory_id IN (${inList(townIds.length)})`, ...townParams),
  ]);
  const joint = jointKeys.map((k) => ({ key: k, label: DESIGNATIONS.find((d) => d.key === k)!.label, name: managers[k]?.name ?? null }));

  return (
    <div className="stack">
      <div className="page-head">
        <h1>{review ? 'Review Joint DCR' : 'Daily Call Record'}</h1>
        <p>{review
          ? <>Filed by {review.fromName} for {fmtDate(review.date)}. Check the calls, correct anything wrong, then submit — or reject it.</>
          : <>Select the territory you covered and any sub-territories you visited, then add at least {MIN_DOCTORS} doctors you met.</>}</p>
      </div>
      {!review && status.daysMissing >= REMIND_AFTER_DAYS && (
        <div className="notice warn">
          No DCR submitted for <strong>{status.daysMissing} days</strong>. DCR will be blocked after {BLOCK_AFTER_DAYS} days without a submission.
        </div>
      )}
      {!review && drafts.length > 0 && (
        <section>
          <h2>Joint DCRs waiting for your review ({drafts.length})</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Filed by</th><th>Territory</th><th className="num">Doctors</th><th className="num">Business</th><th></th></tr></thead>
              <tbody>
                {drafts.map((d) => (
                  <tr key={d.id}>
                    <td>{fmtDate(d.report_date)}</td><td>{d.from_name}</td><td>{d.town} ({d.district})</td>
                    <td className="num">{d.doctors}</td><td className="num">{inr(d.confirmed)}</td>
                    <td><Link className="wp-button sm" href={`/dcr?review=${d.id}`}>REVIEW</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <DcrForm key={review?.id ?? 'new'} today={today} minDate={minDate} towns={towns} baseTownId={user.base_town_id} selfApproves={selfApprovesKm(user)} subs={subs} routes={Object.fromEntries(routes.map((r) => [r.route_key, r.round_trip_km]))} doctors={doctors} submittedDates={submitted.map((r) => r.report_date)} minDoctors={MIN_DOCTORS}
        joint={review ? [] : joint} review={review}
        draftDates={Object.fromEntries(drafts.map((d) => [d.report_date, d.from_name]))}
        vacation={Object.fromEntries(vacation.map((v) => [v.date, v.reason]))} />
    </div>
  );
}
