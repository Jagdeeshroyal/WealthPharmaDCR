import { requireUser } from '@/lib/auth';
import { BLOCK_AFTER_DAYS, REMIND_AFTER_DAYS, evaluateUser } from '@/lib/compliance';
import { DCR_BACKDATE_DAYS, MIN_DOCTORS } from '@/lib/constants';
import { all, inList, townsForUser } from '@/lib/db';
import { addDays, fmtDate, ymd } from '@/lib/dates';
import { vacationDays } from '@/lib/vacation';
import DcrForm, { type DoctorOpt } from './DcrForm';

export default async function DcrPage() {
  const user = await requireUser();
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

  const today = ymd();
  const minDate = addDays(today, -DCR_BACKDATE_DAYS);
  const towns = await townsForUser(user.id);
  const townIds = towns.map((t) => t.id);
  const [doctors, submitted, vacation] = await Promise.all([
    all<DoctorOpt>(`SELECT id, name, specialization, town_id AS townId FROM doctors WHERE status = 'APPROVED' AND town_id IN (${inList(townIds.length)}) ORDER BY name`, ...(townIds.length ? townIds : [0])),
    all<{ report_date: string }>('SELECT report_date FROM dcr WHERE user_id = ? AND report_date >= ?', user.id, minDate),
    vacationDays([user.id], minDate, today),
  ]);

  return (
    <div className="stack">
      <div className="page-head">
        <h1>Daily Call Record</h1>
        <p>Select the territory you covered, then add at least {MIN_DOCTORS} doctors you met.</p>
      </div>
      {status.daysMissing >= REMIND_AFTER_DAYS && (
        <div className="notice warn">
          No DCR submitted for <strong>{status.daysMissing} days</strong>. DCR will be blocked after {BLOCK_AFTER_DAYS} days without a submission.
        </div>
      )}
      <DcrForm today={today} minDate={minDate} towns={towns} doctors={doctors} submittedDates={submitted.map((r) => r.report_date)} minDoctors={MIN_DOCTORS}
        vacation={Object.fromEntries(vacation.map((v) => [v.date, v.reason]))} />
    </div>
  );
}
