'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createSession, destroySession, endOtherSessions, requireAdmin, requireSession, requireManager, requireTerritoryManager, requireUser } from '@/lib/auth';
import { evaluateUser } from '@/lib/compliance';
import { DCR_BACKDATE_DAYS, DCR_OPEN_HOUR, filesDcr, LEAVE_QUOTA, PAYSLIP_MAX_BYTES, LEAVE_TYPES, MIN_DOCTORS, designationOf, levelOf } from '@/lib/constants';
import { daysInYear, leaveBalances, yearsOf } from '@/lib/leaveBalance';
import { all, batch, first, getUser, inList, isSubordinate, jointDesignations, jointManagers, run, salesApprover, selfApproves, stmt, subordinateIds, townsForUser, type Role, type User } from '@/lib/db';
import { checkDoctor, doctorKey, MAX_UPLOAD_ROWS, type CleanDoctor, type DoctorInput } from '@/lib/doctorRules';
import { addDays, daysBetween, fmtDate, hourNow, isSunday, isYmd, nowStamp, ymd } from '@/lib/dates';
import { appUrl, sendMail } from '@/lib/mail';
import { vacationDays } from '@/lib/vacation';
import { hashPassword, randomToken, sha256Hex, verifyPassword } from '@/lib/password';
import { routeKey, type KmStatus } from '@/lib/routes';
import { resetTokenUser } from '@/lib/passwordReset';
import { payslipData } from '@/lib/payslip';
import type { PayslipData } from '@/lib/salary';
import { canApproveMonth, computeExpenses, fmtMonth, inr as rupees, isMonth, roundRs, totals, visibleMonths } from '@/lib/expenses';

export type Result = { ok: true; message?: string } | { ok: false; error: string };

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const fail = (error: string): Result => ({ ok: false, error });

/* ---------- Auth ---------- */

export async function login(_: Result | null, form: FormData): Promise<Result> {
  const username = str(form.get('username')).toLowerCase();
  const password = String(form.get('password') ?? '');
  const row = await first<{ id: number; password_hash: string }>('SELECT id, password_hash FROM users WHERE username = ? AND active = 1', username);
  // Local dev only (`next dev`): an empty password logs in as any active user, for testing roles.
  const devBypass = process.env.NODE_ENV === 'development' && password === '';
  if (!row || !(devBypass || (await verifyPassword(password, row.password_hash)))) return fail('Invalid employee ID or password.');
  await createSession(row.id);
  redirect('/');
}

export async function logout() {
  await destroySession();
  redirect('/login');
}

export async function changePassword(input: { current: string; next: string }): Promise<Result> {
  const user = await requireSession();
  const current = typeof input.current === 'string' ? input.current : '';
  const next = typeof input.next === 'string' ? input.next : '';
  if (next.length < 8) return fail('New password must be at least 8 characters.');
  if (next === current) return fail('New password must be different from the current one.');
  const row = await first<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', user.id);
  if (!row || !(await verifyPassword(current, row.password_hash))) return fail('Current password is incorrect.');
  await run('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?', await hashPassword(next), user.id);
  await endOtherSessions(user.id);
  return { ok: true, message: 'Password changed. Other devices have been signed out.' };
}

/* ---------- Forgot password ---------- */

const RESET_MINUTES = 30;
const RESET_RESEND_MS = 2 * 60 * 1000;
const sameName = (a: string, b: string) => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase();

/** Emails a one-time reset link when the employee ID, email and full name all match an active user. */
export async function requestPasswordReset(input: { employeeId: string; email: string; name: string }): Promise<Result> {
  const employeeId = str(input.employeeId, 30).toLowerCase(), email = str(input.email, 200).toLowerCase(), name = str(input.name, 100);
  if (!employeeId || !email || !name) return fail('Please fill in all the details.');
  const user = await first<{ id: number; name: string; email: string }>(
    'SELECT id, name, email FROM users WHERE username = ? AND lower(email) = ? AND active = 1', employeeId, email);
  if (!user || !sameName(user.name, name)) return fail('Please check the details provided.');
  const now = Date.now();
  const sent = { ok: true as const, message: `A password reset link has been sent to ${user.email}. It is valid for ${RESET_MINUTES} minutes.` };
  // Don't send a second email if one went out moments ago.
  if (await first('SELECT 1 FROM password_resets WHERE user_id = ? AND created_at > ?', user.id, new Date(now - RESET_RESEND_MS).toISOString())) return sent;
  const token = randomToken();
  await batch([
    await stmt('DELETE FROM password_resets WHERE user_id = ? OR expires_at <= ?', user.id, new Date(now).toISOString()),
    await stmt('INSERT INTO password_resets (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)',
      await sha256Hex(token), user.id, new Date(now + RESET_MINUTES * 60 * 1000).toISOString(), new Date(now).toISOString()),
  ]);
  await sendMail({ to: user.email, subject: 'Reset your Wealth Pharma DCR password',
    text: `Hello ${user.name},\n\nWe received a request to reset your password. Open this link to choose a new one (valid for ${RESET_MINUTES} minutes):\n\n${await appUrl(`/reset-password?token=${token}`)}\n\nIf you did not ask for this, ignore this email; your password will not change.` });
  return sent;
}

export async function resetPasswordWithToken(input: { token: string; next: string }): Promise<Result> {
  const next = typeof input.next === 'string' ? input.next : '';
  if (next.length < 8) return fail('New password must be at least 8 characters.');
  const userId = await resetTokenUser(input.token);
  if (!userId) return fail('This reset link is invalid or has expired. Please request a new one.');
  await batch([
    await stmt('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?', await hashPassword(next), userId),
    await stmt('DELETE FROM password_resets WHERE user_id = ?', userId),
    await stmt('DELETE FROM sessions WHERE user_id = ?', userId),
  ]);
  return { ok: true, message: 'Your password has been reset. You can now sign in.' };
}

/* ---------- DCR ---------- */

export interface DcrInput {
  date: string;
  /** Territories covered that day (one or more). */
  townIds: number[];
  entries: { doctorId: number; confirmedSale: number; reason?: string }[];
  /** Joint work: also file this DCR, as a draft to review, for these managers from the user's reporting chain. */
  jointWith?: string[];
  /** Submitting a joint-work draft filed for this user: its date and territory are kept. */
  reviewId?: number;
  /** Sub-territories of the chosen territories also covered that day (any number, or none). */
  subTerritoryIds?: number[];
  /** Round-trip km the user travelled, needed only when the route combination isn't known yet. */
  claimedKm?: number;
  /** Re-saving the user's own DCR that a superior unlocked: its date is kept, everything else is replaced. */
  editId?: number;
}

const MAX_KM = 2000;
const MAX_TERRITORIES = 20;
type Travel = { ok: true; key: string; km: number; status: KmStatus } | { ok: false; error: string };

/** The day's round-trip km: a known combination, one territory only (2 x its distance), or the user's claim (pending approval). */
async function travelFor(townIds: number[], subIds: number[], claimedKm: unknown, baseTownId: number | null): Promise<Travel> {
  const key = routeKey(townIds, subIds);
  const single = townIds.length === 1 && !subIds.length;
  // At base (headquarters) alone with no sub-territories: no travel.
  if (single && townIds[0] === baseTownId) return { ok: true, key, km: 0, status: 'AUTO' };
  const route = await first<{ round_trip_km: number }>('SELECT round_trip_km FROM route_distances WHERE route_key = ?', key);
  if (route) return { ok: true, key, km: route.round_trip_km, status: 'AUTO' };
  if (single) {
    const town = await first<{ distance_km: number }>('SELECT distance_km FROM towns WHERE id = ?', townIds[0]);
    return { ok: true, key, km: (town?.distance_km ?? 0) * 2, status: 'AUTO' };
  }
  if (typeof claimedKm !== 'number' || !Number.isFinite(claimedKm) || claimedKm <= 0 || claimedKm > MAX_KM)
    return { ok: false, error: `This route has no approved distance yet. Enter the round-trip km you travelled (1–${MAX_KM}).` };
  return { ok: true, key, km: Math.round(claimedKm * 10) / 10, status: 'PENDING' };
}

/** Territories a DCR covered, sorted (DCRs filed before multi-territory have only their town_id). */
async function dcrTerritories(dcrId: number, townId: number): Promise<number[]> {
  const rows = await all<{ town_id: number }>('SELECT town_id FROM dcr_territories WHERE dcr_id = ?', dcrId);
  return [...new Set([townId, ...rows.map((r) => r.town_id)])].sort((a, b) => a - b);
}

type Draft = { id: number; report_date: string; town_id: number; joint_from: number };
const findDraft = (id: number, userId: number) =>
  first<Draft>("SELECT id, report_date, town_id, joint_from FROM dcr WHERE id = ? AND user_id = ? AND status = 'DRAFT'", id, userId);
/** The user's submitted DCR with an open UNLOCK from a superior. */
const findUnlocked = (id: number, userId: number) =>
  first<{ id: number; report_date: string; town_id: number; by_id: number }>(`SELECT d.id, d.report_date, d.town_id, c.by_id FROM dcr d
    JOIN dcr_corrections c ON c.user_id = d.user_id AND c.report_date = d.report_date AND c.action = 'UNLOCK' AND c.done_at IS NULL
    WHERE d.id = ? AND d.user_id = ? AND d.status = 'SUBMITTED' ORDER BY c.id DESC`, id, userId);

export async function submitDcr(input: DcrInput): Promise<Result> {
  const user = await requireUser();
  if (!filesDcr(user)) return fail('DCR is filed only up to Zonal Sales Manager level.');
  if ((await evaluateUser(user)).blocked) return fail('Your DCR access is blocked. Please contact your manager.');
  if (!user.base_town_id) return fail('Your base location isn’t set. Ask your manager to set it on the Team page.');

  const draft = input.reviewId != null ? await findDraft(input.reviewId, user.id) : null;
  if (input.reviewId != null && !draft) return fail('This joint DCR was not found or is already reviewed.');
  const edit = !draft && input.editId != null ? await findUnlocked(input.editId, user.id) : null;
  if (!draft && input.editId != null && !edit) return fail('This DCR is not unlocked for editing. Ask your superior to unlock it.');
  const date = draft?.report_date ?? edit?.report_date ?? input.date;
  // A joint draft keeps its territories; otherwise the ones selected. The lowest id is the DCR's primary territory.
  const townIds = draft
    ? await dcrTerritories(draft.id, draft.town_id)
    : [...new Set((Array.isArray(input.townIds) ? input.townIds : []).filter((n) => Number.isInteger(n)))].sort((a, b) => a - b);
  if (!townIds.length) return fail('Select the territory covered.');
  if (townIds.length > MAX_TERRITORIES) return fail(`Select at most ${MAX_TERRITORIES} territories.`);
  const townId = townIds[0];
  const isMine = async (allowed: number[]) => {
    const mine = new Set([...(await townsForUser(user.id)).map((t) => t.id), ...allowed]);
    return townIds.every((id) => mine.has(id));
  };

  const today = ymd();
  if (edit) {
    // The corrected DCR's own territories stay allowed even if no longer assigned.
    if (!(await isMine(await dcrTerritories(edit.id, edit.town_id)))) return fail('Select your own territories.');
  } else if (!draft) {
    if (!isYmd(date)) return fail('Select a valid date.');
    if (date > today) return fail('DCR cannot be submitted for a future date.');
    if (date === today && hourNow() < DCR_OPEN_HOUR) return fail("Today's DCR opens at 3:00 PM.");
    // A day whose DCR a superior deleted can be re-filed even if it is past the backdate window.
    const reopened = await first("SELECT 1 FROM dcr_corrections WHERE user_id = ? AND report_date = ? AND action = 'DELETE' AND done_at IS NULL", user.id, date);
    if (!reopened && date < addDays(today, -DCR_BACKDATE_DAYS)) return fail(`DCR can only be submitted for the last ${DCR_BACKDATE_DAYS} days.`);
    const existing = await first<{ status: string }>('SELECT status FROM dcr WHERE user_id = ? AND report_date = ?', user.id, date);
    if (existing) return fail(existing.status === 'DRAFT'
      ? `A joint DCR for ${fmtDate(date)} is waiting for your review. Review it instead.`
      : `DCR for ${fmtDate(date)} is already submitted.`);
    if (!(await isMine([]))) return fail('Select your own territories.');
  }
  if (isSunday(date)) return fail(`${fmtDate(date)} is a Sunday — weekly off. DCR not allowed.`);
  const [vacation] = await vacationDays([user.id], date, date);
  if (vacation) return fail(vacation.reason.startsWith('Holiday')
    ? `${fmtDate(date)}: ${vacation.reason}. DCR not allowed.`
    : `${fmtDate(date)}: on approved leave (${vacation.reason}). DCR not allowed.`);

  const entries = Array.isArray(input.entries) ? input.entries : [];
  if (entries.length < MIN_DOCTORS) return fail(`At least ${MIN_DOCTORS} doctors must be reported. You added ${entries.length}.`);
  const subIds = [...new Set((Array.isArray(input.subTerritoryIds) ? input.subTerritoryIds : []).filter((n) => Number.isInteger(n)))];
  if (subIds.length) {
    const found = await all<{ id: number }>(`SELECT id FROM towns WHERE parent_town_id IN (${inList(townIds.length)}) AND id IN (${inList(subIds.length)})`, ...townIds, ...subIds);
    if (found.length !== subIds.length) return fail('Select sub-territories of the chosen territories.');
  }
  const areas = [...townIds, ...subIds];
  const valid = new Set((await all<{ id: number }>(`SELECT id FROM doctors WHERE town_id IN (${inList(areas.length)}) AND status = 'APPROVED' AND deleted_at IS NULL`, ...areas)).map((d) => d.id));
  const seen = new Set<number>();
  for (const [i, e] of entries.entries()) {
    const row = `Row ${i + 1}: `;
    if (seen.has(e.doctorId)) return fail(`${row}doctor is selected more than once.`);
    seen.add(e.doctorId);
    if (!valid.has(e.doctorId)) return fail(`${row}select a doctor from the chosen territories or sub-territories.`);
    const v = e.confirmedSale;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return fail(`${row}Business must be a number of 0 or more.`);
  }

  const travel = await travelFor(townIds, subIds, input.claimedKm, user.base_town_id);
  if (!travel.ok) return fail(travel.error);
  // With no sales manager above (e.g. DSM today, ZSM), km for a new route is approved on submit and saved as the route.
  const selfApproved = travel.status === 'PENDING' && (await selfApproves(user));
  if (selfApproved) travel.status = 'APPROVED';

  // Joint work isn't offered when reviewing a draft or correcting an unlocked DCR.
  const jointKeys = draft || edit ? [] : jointDesignations(user.designation);
  const joint = await jointManagers(user.id, jointKeys);
  const jointTo: { id: number; name: string }[] = [];
  for (const k of new Set(!draft && !edit && Array.isArray(input.jointWith) ? input.jointWith : [])) {
    if (!jointKeys.includes(k)) return fail(`Joint work with ${designationOf(k)?.label ?? k} is not allowed for your role.`);
    const m = joint[k];
    if (!m) return fail(`No ${designationOf(k)?.label ?? k} in your reporting line.`);
    if (await first('SELECT 1 FROM dcr WHERE user_id = ? AND report_date = ?', m.id, date)) return fail(`${m.name} already has a DCR for ${fmtDate(date)} (submitted or waiting for review).`);
    jointTo.push(m);
  }

  // D1 batch = one transaction; entries reference each DCR via its (user_id, report_date).
  const stamp = nowStamp();
  // Reviewing a joint draft: the employee's own DCR stays as filed; tell them what the manager changed.
  const changes = draft ? await jointChanges(draft.id, entries) : [];
  const notice = draft && changes.length
    ? [await stmt('INSERT INTO notifications (user_id, message, created_at) VALUES (?, ?, ?)', draft.joint_from,
        `${user.name} changed your joint DCR for ${fmtDate(date)} before submitting it: ${changes.join('; ')}. Your own DCR is unchanged.`, stamp)]
    : [];
  const insertEntries = (uid: number) => Promise.all(entries.map((e) => stmt(
    'INSERT INTO dcr_entries (dcr_id, doctor_id, targeted_sale, confirmed_sale, reason) VALUES ((SELECT id FROM dcr WHERE user_id = ? AND report_date = ?), ?, 0, ?, ?)',
    uid, date, e.doctorId, e.confirmedSale, str(e.reason, 500) || null)));
  const insertSubs = (uid: number) => Promise.all(subIds.map((id) => stmt(
    'INSERT INTO dcr_sub_territories (dcr_id, town_id) VALUES ((SELECT id FROM dcr WHERE user_id = ? AND report_date = ?), ?)', uid, date, id)));
  const insertTerritories = (uid: number) => Promise.all(townIds.map((id) => stmt(
    'INSERT INTO dcr_territories (dcr_id, town_id) VALUES ((SELECT id FROM dcr WHERE user_id = ? AND report_date = ?), ?)', uid, date, id)));
  const own = draft
    ? [await stmt('DELETE FROM dcr_entries WHERE dcr_id = ?', draft.id), await stmt('DELETE FROM dcr_sub_territories WHERE dcr_id = ?', draft.id),
        await stmt("UPDATE dcr SET status = 'SUBMITTED', submitted_at = ?, route_key = ?, travel_km = ?, km_status = ? WHERE id = ?", stamp, travel.key, travel.km, travel.status, draft.id)]
    : edit
    ? [await stmt('DELETE FROM dcr_entries WHERE dcr_id = ?', edit.id), await stmt('DELETE FROM dcr_sub_territories WHERE dcr_id = ?', edit.id),
        await stmt('DELETE FROM dcr_territories WHERE dcr_id = ?', edit.id),
        await stmt('UPDATE dcr SET town_id = ?, submitted_at = ?, route_key = ?, travel_km = ?, km_status = ?, km_decided_by = NULL WHERE id = ?',
          townId, stamp, travel.key, travel.km, travel.status, edit.id),
        ...(await insertTerritories(user.id))]
    : [await stmt("INSERT INTO dcr (user_id, report_date, town_id, submitted_at, status, route_key, travel_km, km_status) VALUES (?, ?, ?, ?, 'SUBMITTED', ?, ?, ?)",
        user.id, date, townId, stamp, travel.key, travel.km, travel.status),
        ...(await insertTerritories(user.id))];
  const drafts = await Promise.all(jointTo.map(async (m) => [
    await stmt("INSERT INTO dcr (user_id, report_date, town_id, submitted_at, status, joint_from, route_key, travel_km, km_status) VALUES (?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?)",
      m.id, date, townId, stamp, user.id, travel.key, travel.km, travel.status),
    ...(await insertEntries(m.id)), ...(await insertSubs(m.id)), ...(await insertTerritories(m.id)),
  ]));
  // A km claim for an unknown route waits for the user's manager.
  const route = selfApproved
    ? [await stmt('INSERT INTO route_distances (route_key, territory_id, round_trip_km, approved_by, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(route_key) DO NOTHING',
        travel.key, townId, travel.km, user.id, stamp)]
    : [];
  const claim = travel.status === 'PENDING' && user.manager_id
    ? [await stmt('INSERT INTO notifications (user_id, message, created_at) VALUES (?, ?, ?)', user.manager_id,
        `${user.name} claimed ${travel.km} km for ${fmtDate(date)} on a route that isn't in Manage → Routes. Approve it under Team → Travel km to approve.`, stamp)]
    : [];
  // Saving an unlocked DCR or re-filing a deleted one closes the correction and tells the superior.
  const opened = draft ? [] : await all<{ by_id: number; action: string }>(
    'SELECT by_id, action FROM dcr_corrections WHERE user_id = ? AND report_date = ? AND done_at IS NULL', user.id, date);
  const corrected = opened.length
    ? [await stmt('UPDATE dcr_corrections SET done_at = ? WHERE user_id = ? AND report_date = ? AND done_at IS NULL', stamp, user.id, date),
        ...(await Promise.all([...new Set(opened.map((o) => o.by_id))].map((by) => stmt('INSERT INTO notifications (user_id, message, created_at) VALUES (?, ?, ?)', by,
          `${user.name} ${edit ? 'corrected and saved' : 're-filed'} the DCR for ${fmtDate(date)}.`, stamp))))]
    : [];
  await batch([...own, ...(await insertEntries(user.id)), ...(await insertSubs(user.id)), ...drafts.flat(), ...notice, ...claim, ...route, ...corrected]);

  for (const m of jointTo) {
    const mgr = await getUser(m.id);
    if (mgr) await sendMail({ to: mgr.email, cc: user.email, subject: `Joint DCR to review: ${user.name} — ${fmtDate(date)}`,
      text: `Dear ${mgr.name},\n\n${user.name} filed a DCR for ${fmtDate(date)} with joint work with you. Please check the calls, correct anything wrong and submit it (or reject it):\n${await appUrl('/dcr')}\n\nWealth Pharma DCR` });
  }
  revalidatePath('/', 'layout');
  return { ok: true, message: draft ? 'Joint DCR submitted.' : edit ? 'DCR corrected and saved.' : undefined };
}

/** A superior's correction of a team member's submitted DCR for one day: unlock it for editing, or delete it. */
async function correctable(dcrId: number, reasonInput: string) {
  const me = await requireManager();
  const reason = str(reasonInput, 500);
  if (reason.length < 5) return { error: 'Enter the reason (at least 5 characters).' } as const;
  const d = await first<{ id: number; user_id: number; report_date: string }>("SELECT id, user_id, report_date FROM dcr WHERE id = ? AND status = 'SUBMITTED'", dcrId);
  if (!d) return { error: 'This DCR was not found.' } as const;
  if (!(await isSubordinate(me.id, d.user_id))) return { error: 'You can only correct DCRs of your team.' } as const;
  const emp = await getUser(d.user_id);
  if (!emp) return { error: 'User not found.' } as const;
  return { me, reason, d, emp } as const;
}

export async function unlockDcr(dcrId: number, reasonInput: string): Promise<Result> {
  const c = await correctable(dcrId, reasonInput);
  if ('error' in c) return fail(c.error!);
  const { me, reason, d, emp } = c;
  if (await first("SELECT 1 FROM dcr_corrections WHERE user_id = ? AND report_date = ? AND action = 'UNLOCK' AND done_at IS NULL", d.user_id, d.report_date))
    return fail('This DCR is already unlocked.');
  const stamp = nowStamp();
  await batch([
    await stmt("INSERT INTO dcr_corrections (user_id, report_date, action, reason, by_id, created_at) VALUES (?, ?, 'UNLOCK', ?, ?, ?)", d.user_id, d.report_date, reason, me.id, stamp),
    await stmt('INSERT INTO notifications (user_id, message, created_at) VALUES (?, ?, ?)', d.user_id,
      `${me.name} unlocked your DCR for ${fmtDate(d.report_date)} so you can correct it (${reason}). Open it from the DCR tab, fix it and save.`, stamp),
  ]);
  await sendMail({ to: emp.email, cc: me.email, subject: `DCR unlocked for correction: ${fmtDate(d.report_date)}`,
    text: `Dear ${emp.name},

${me.name} unlocked your DCR for ${fmtDate(d.report_date)} so you can correct it.

Reason: ${reason}

Open it, make the changes and save:
${await appUrl(`/dcr?edit=${d.id}`)}

Wealth Pharma DCR` });
  revalidatePath('/', 'layout');
  return { ok: true, message: `DCR of ${emp.name} for ${fmtDate(d.report_date)} unlocked for editing.` };
}

export async function deleteDcr(dcrId: number, reasonInput: string): Promise<Result> {
  const c = await correctable(dcrId, reasonInput);
  if ('error' in c) return fail(c.error!);
  const { me, reason, d, emp } = c;
  const stamp = nowStamp();
  // Joint copies still waiting for a manager's review came from this DCR: they go too. Submitted copies are the managers' own DCRs and stay.
  const drafts = await all<{ id: number }>("SELECT id FROM dcr WHERE joint_from = ? AND report_date = ? AND status = 'DRAFT'", d.user_id, d.report_date);
  const ids = [d.id, ...drafts.map((r) => r.id)];
  await batch([
    await stmt(`DELETE FROM dcr_entries WHERE dcr_id IN (${inList(ids.length)})`, ...ids),
    await stmt(`DELETE FROM dcr_sub_territories WHERE dcr_id IN (${inList(ids.length)})`, ...ids),
    await stmt(`DELETE FROM dcr_territories WHERE dcr_id IN (${inList(ids.length)})`, ...ids),
    await stmt(`DELETE FROM dcr WHERE id IN (${inList(ids.length)})`, ...ids),
    // An open unlock for that day is replaced by the delete.
    await stmt('UPDATE dcr_corrections SET done_at = ? WHERE user_id = ? AND report_date = ? AND done_at IS NULL', stamp, d.user_id, d.report_date),
    await stmt("INSERT INTO dcr_corrections (user_id, report_date, action, reason, by_id, created_at) VALUES (?, ?, 'DELETE', ?, ?, ?)", d.user_id, d.report_date, reason, me.id, stamp),
    await stmt('INSERT INTO notifications (user_id, message, created_at) VALUES (?, ?, ?)', d.user_id,
      `${me.name} deleted your DCR for ${fmtDate(d.report_date)} (${reason}). Please file that day again from the DCR tab.`, stamp),
  ]);
  await sendMail({ to: emp.email, cc: me.email, subject: `DCR deleted: ${fmtDate(d.report_date)} — please re-enter`,
    text: `Dear ${emp.name},

${me.name} deleted your DCR for ${fmtDate(d.report_date)}.

Reason: ${reason}

Please file the DCR for that day again:
${await appUrl(`/dcr?date=${d.report_date}`)}

Wealth Pharma DCR` });
  revalidatePath('/', 'layout');
  return { ok: true, message: `DCR of ${emp.name} for ${fmtDate(d.report_date)} deleted. They can file it again.` };
}

/** The employee dismisses a deleted DCR they don't need to file again (e.g. entered for a holiday by mistake). */
export async function dismissDeletedDcr(id: number): Promise<void> {
  const user = await requireUser();
  await run("UPDATE dcr_corrections SET done_at = ? WHERE id = ? AND user_id = ? AND action = 'DELETE' AND done_at IS NULL", nowStamp(), id, user.id);
  revalidatePath('/', 'layout');
}

const inr = (n: number) => n.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

/** What a manager changed in a joint draft (as filed by the employee) compared with what they are submitting. */
async function jointChanges(draftId: number, final: DcrInput['entries']): Promise<string[]> {
  const before = await all<{ doctor_id: number; confirmed_sale: number; reason: string | null }>(
    'SELECT doctor_id, confirmed_sale, reason FROM dcr_entries WHERE dcr_id = ?', draftId);
  const ids = [...new Set([...before.map((b) => b.doctor_id), ...final.map((f) => f.doctorId)])];
  const names = new Map((ids.length ? await all<{ id: number; name: string }>(`SELECT id, name FROM doctors WHERE id IN (${inList(ids.length)})`, ...ids) : [])
    .map((d) => [d.id, `Dr. ${d.name}`]));
  const old = new Map(before.map((b) => [b.doctor_id, b]));
  const out: string[] = [];
  for (const b of before) if (!final.some((f) => f.doctorId === b.doctor_id)) out.push(`removed ${names.get(b.doctor_id)} (${inr(b.confirmed_sale)})`);
  for (const f of final) {
    const b = old.get(f.doctorId);
    if (!b) { out.push(`added ${names.get(f.doctorId)} (${inr(f.confirmedSale)})`); continue; }
    if (b.confirmed_sale !== f.confirmedSale) out.push(`${names.get(f.doctorId)}: business ${inr(b.confirmed_sale)} → ${inr(f.confirmedSale)}`);
    if ((b.reason ?? '') !== (str(f.reason, 500) || '')) out.push(`${names.get(f.doctorId)}: reason changed`);
  }
  return out;
}

export async function dismissNotification(id: number): Promise<Result> {
  const user = await requireUser();
  await run('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL', nowStamp(), id, user.id);
  revalidatePath('/', 'layout');
  return { ok: true };
}

/** Reject a joint-work draft: it is dropped and the employee who filed it is told why. */
export async function rejectJointDcr(id: number, reasonInput: string): Promise<Result> {
  const user = await requireUser();
  const reason = str(reasonInput, 500);
  if (!reason) return fail('Enter a reason for rejecting.');
  const draft = await findDraft(id, user.id);
  if (!draft) return fail('This joint DCR was not found or is already reviewed.');
  await batch([await stmt('DELETE FROM dcr_entries WHERE dcr_id = ?', id), await stmt('DELETE FROM dcr_sub_territories WHERE dcr_id = ?', id),
    await stmt('DELETE FROM dcr_territories WHERE dcr_id = ?', id), await stmt('DELETE FROM dcr WHERE id = ?', id),
    await stmt('INSERT INTO notifications (user_id, message, created_at) VALUES (?, ?, ?)', draft.joint_from,
      `${user.name} rejected your joint DCR for ${fmtDate(draft.report_date)}. Reason: ${reason}`, nowStamp())]);
  const emp = await getUser(draft.joint_from);
  if (emp) await sendMail({ to: emp.email, cc: user.email, subject: `Joint DCR rejected: ${fmtDate(draft.report_date)}`,
    text: `Dear ${emp.name},\n\n${user.name} rejected the joint-work DCR for ${fmtDate(draft.report_date)}.\n\nReason: ${reason}\n\nWealth Pharma DCR` });
  revalidatePath('/', 'layout');
  return { ok: true, message: 'Joint DCR rejected.' };
}

/* ---------- Travel km ---------- */

/** Approve (optionally correcting) a km claim; the route combination is saved so later DCRs on it are automatic. */
export async function approveTravelKm(dcrId: number, km: number): Promise<Result> {
  const me = await requireManager();
  if (typeof km !== 'number' || !Number.isFinite(km) || km <= 0 || km > MAX_KM) return fail(`Km must be between 1 and ${MAX_KM}.`);
  const d = await first<{ user_id: number; report_date: string; town_id: number; route_key: string; travel_km: number }>(
    "SELECT user_id, report_date, town_id, route_key, travel_km FROM dcr WHERE id = ? AND status = 'SUBMITTED' AND km_status = 'PENDING'", dcrId);
  if (!d) return fail('This claim was not found or is already approved.');
  if (!(await isSubordinate(me.id, d.user_id))) return fail('You can only approve your team’s claims.');
  const value = Math.round(km * 10) / 10;
  const stamp = nowStamp();
  await batch([
    await stmt("UPDATE dcr SET travel_km = ?, km_status = 'APPROVED', km_decided_by = ? WHERE id = ? AND km_status = 'PENDING'", value, me.id, dcrId),
    await stmt('INSERT INTO route_distances (route_key, territory_id, round_trip_km, approved_by, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(route_key) DO NOTHING',
      d.route_key, d.town_id, value, me.id, stamp),
    ...(value !== d.travel_km ? [await stmt('INSERT INTO notifications (user_id, message, created_at) VALUES (?, ?, ?)', d.user_id,
      `${me.name} approved ${value} km (you claimed ${d.travel_km} km) for your DCR of ${fmtDate(d.report_date)}.`, stamp)] : []),
  ]);
  revalidatePath('/', 'layout');
  return { ok: true, message: 'Travel km approved.' };
}

/** Save (add or update) a route: a territory plus any of its sub-territories, and the round-trip km. */
export async function saveRoute(territoryId: number, subIds: number[], km: number): Promise<Result> {
  const me = await requireTerritoryManager();
  if (!(await first('SELECT 1 FROM towns WHERE id = ? AND parent_town_id IS NULL', territoryId))) return fail('Select a territory.');
  const ids = [...new Set(Array.isArray(subIds) ? subIds.filter((n) => Number.isInteger(n)) : [])];
  if (ids.length && (await all(`SELECT id FROM towns WHERE parent_town_id = ? AND id IN (${inList(ids.length)})`, territoryId, ...ids)).length !== ids.length)
    return fail('Select sub-territories of the chosen territory.');
  if (typeof km !== 'number' || !Number.isFinite(km) || km <= 0 || km > MAX_KM) return fail(`Km must be between 1 and ${MAX_KM}.`);
  const key = routeKey(territoryId, ids);
  const existed = await first('SELECT 1 FROM route_distances WHERE route_key = ?', key);
  await run(`INSERT INTO route_distances (route_key, territory_id, round_trip_km, approved_by, created_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(route_key) DO UPDATE SET round_trip_km = excluded.round_trip_km, approved_by = excluded.approved_by, created_at = excluded.created_at`,
    key, territoryId, Math.round(km * 10) / 10, me.id, nowStamp());
  revalidatePath('/manage/routes');
  return { ok: true, message: existed ? 'Route updated. Already-submitted DCRs keep their km.' : 'Route saved.' };
}

export async function deleteRoute(key: string): Promise<Result> {
  await requireTerritoryManager();
  await run('DELETE FROM route_distances WHERE route_key = ?', str(key, 2000));
  revalidatePath('/manage/routes');
  return { ok: true, message: 'Route deleted.' };
}

/* ---------- Doctors ---------- */

export type { DoctorInput } from '@/lib/doctorRules';

const DOCTOR_INSERT = `INSERT INTO doctors (name, specialization, medical_shop_name, medical_shop_number, town_id, address, mobile, dob, anniversary, players, support_value, visits, status, created_by, approved_by, upload_id)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
const doctorParams = (d: CleanDoctor, status: string, userId: number, approvedBy: number | null, uploadId: number | null) =>
  [d.name, d.specialization, d.shop, d.shopNumber, d.townId, d.address, d.mobile, d.dob, d.anniversary, d.players, d.supportValue, d.visits, status, userId, approvedBy, uploadId] as const;
/** Keys of doctors already approved or awaiting approval in these territories. */
async function existingKeys(townIds: number[]): Promise<Set<string>> {
  const ids = [...new Set(townIds)].filter(Boolean);
  if (!ids.length) return new Set();
  const rows = await all<{ name: string; medical_shop_name: string; town_id: number }>(
    `SELECT name, medical_shop_name, town_id FROM doctors WHERE status != 'REJECTED' AND deleted_at IS NULL AND town_id IN (${inList(ids.length)})`, ...ids);
  return new Set(rows.map((r) => doctorKey(r.name, r.medical_shop_name, r.town_id)));
}

/** For the upload preview: which of these (name, shop, territory) keys already exist. */
export async function findExistingDoctors(townIds: number[]): Promise<string[]> {
  await requireUser();
  return [...(await existingKeys(Array.isArray(townIds) ? townIds.slice(0, 1000).map(Number) : []))];
}

const allTownIds = async () => new Set((await all<{ id: number }>('SELECT id FROM towns')).map((t) => t.id));

export async function addDoctor(input: DoctorInput): Promise<Result> {
  const user = await requireUser();
  const res = checkDoctor(input, { today: ymd(), townIds: await allTownIds() });
  if (!res.ok) return fail(res.errors.join(' '));
  const d = res.doctor;
  if ((await existingKeys([d.townId])).has(doctorKey(d.name, d.shop, d.townId)))
    return fail(`Dr. ${d.name} at ${d.shop} already exists in this territory (or is waiting for approval).`);

  const autoApprove = user.role === 'MANAGER';
  await run(DOCTOR_INSERT, ...doctorParams(d, autoApprove ? 'APPROVED' : 'PENDING', user.id, autoApprove ? user.id : null, null));

  if (!autoApprove && user.manager_id) {
    const manager = await getUser(user.manager_id);
    if (manager) await sendMail({ to: manager.email, cc: user.email, subject: `Doctor approval needed: Dr. ${d.name}`, text: `${user.name} added Dr. ${d.name} (${d.specialization}, ${d.shop}). Please review it:\n\n${await appUrl('/manage/doctors')}` });
  }
  revalidatePath('/manage/doctors');
  return { ok: true, message: autoApprove ? 'Doctor added.' : 'Doctor submitted for manager approval.' };
}

const DOCTOR_UPDATE = `UPDATE doctors SET name = ?, specialization = ?, medical_shop_name = ?, medical_shop_number = ?, town_id = ?, address = ?, mobile = ?,
  dob = ?, anniversary = ?, players = ?, support_value = ?, visits = ?, status = ? WHERE id = ?`;
const updateParams = (d: CleanDoctor, status: string, id: number) =>
  [d.name, d.specialization, d.shop, d.shopNumber, d.townId, d.address, d.mobile, d.dob, d.anniversary, d.players, d.supportValue, d.visits, status, id] as const;

/** True if another doctor (not `id`) already has this name + shop + territory. */
async function isDuplicate(d: CleanDoctor, id: number) {
  const others = await all<{ name: string; medical_shop_name: string; town_id: number }>(
    "SELECT name, medical_shop_name, town_id FROM doctors WHERE status != 'REJECTED' AND deleted_at IS NULL AND town_id = ? AND id != ?", d.townId, id);
  return others.some((r) => doctorKey(r.name, r.medical_shop_name, r.town_id) === doctorKey(d.name, d.shop, d.townId));
}
const dupError = (d: CleanDoctor) => fail(`Dr. ${d.name} at ${d.shop} already exists in this territory (or is waiting for approval).`);

/**
 * Edit a doctor. Managers' edits apply directly.
 * Employees: edits to an approved doctor go to the manager for approval; edits to their own unapproved submission apply to it (and a rejected one is re-submitted).
 */
export async function updateDoctor(id: number, input: DoctorInput): Promise<Result> {
  const user = await requireUser();
  const doc = await first<{ status: string; created_by: number }>('SELECT status, created_by FROM doctors WHERE id = ? AND deleted_at IS NULL', id);
  if (!doc) return fail('Doctor not found.');
  const isManager = user.role === 'MANAGER';
  const allowed = isManager
    ? doc.status === 'APPROVED' || doc.created_by === user.id || (doc.status === 'PENDING' && (await isSubordinate(user.id, doc.created_by)))
    : doc.status === 'APPROVED' || doc.created_by === user.id;
  if (!allowed) return fail('You cannot edit this doctor.');

  const res = checkDoctor(input, { today: ymd(), townIds: await allTownIds() });
  if (!res.ok) return fail(res.errors.join(' '));
  const d = res.doctor;
  if (await isDuplicate(d, id)) return dupError(d);

  if (!isManager && doc.status === 'APPROVED') {
    const open = await first<{ id: number; created_by: number }>("SELECT id, created_by FROM doctor_edits WHERE doctor_id = ? AND status = 'PENDING'", id);
    if (open && open.created_by !== user.id) return fail('Someone else has already requested a change to this doctor. Wait for the manager to review it.');
    if (open) await run('UPDATE doctor_edits SET data = ?, created_at = ? WHERE id = ?', JSON.stringify(d), nowStamp(), open.id);
    else await run('INSERT INTO doctor_edits (doctor_id, data, created_by) VALUES (?, ?, ?)', id, JSON.stringify(d), user.id);
    if (user.manager_id) {
      const manager = await getUser(user.manager_id);
      if (manager) await sendMail({ to: manager.email, cc: user.email, subject: `Doctor change approval needed: Dr. ${d.name}`, text: `${user.name} requested changes to Dr. ${d.name} (${d.specialization}, ${d.shop}). Please review them:\n\n${await appUrl('/manage/doctors')}` });
    }
    revalidatePath('/manage/doctors');
    return { ok: true, message: 'Changes submitted for manager approval.' };
  }

  const status = !isManager && doc.status === 'REJECTED' ? 'PENDING' : doc.status;
  await run(DOCTOR_UPDATE, ...updateParams(d, status, id));
  revalidatePath('/manage/doctors');
  return { ok: true, message: status !== doc.status ? 'Doctor updated and re-submitted for approval.' : 'Doctor updated.' };
}

/** Manager approves (applies) or rejects an employee's requested change to a doctor. */
export async function decideDoctorEdit(id: number, approve: boolean): Promise<Result> {
  const manager = await requireManager();
  const edit = await first<{ doctor_id: number; data: string; created_by: number }>("SELECT doctor_id, data, created_by FROM doctor_edits WHERE id = ? AND status = 'PENDING'", id);
  if (!edit) return fail('Change request not found or already reviewed.');
  if (!(await isSubordinate(manager.id, edit.created_by))) return fail('You can only review changes from your team.');
  const decide = await stmt('UPDATE doctor_edits SET status = ?, decided_by = ?, decided_at = ? WHERE id = ?', approve ? 'APPROVED' : 'REJECTED', manager.id, nowStamp(), id);
  if (!approve) await batch([decide]);
  else {
    const doc = await first<{ status: string }>('SELECT status FROM doctors WHERE id = ? AND deleted_at IS NULL', edit.doctor_id);
    if (!doc) return fail('Doctor not found.');
    const d = JSON.parse(edit.data) as CleanDoctor;
    if (!(await allTownIds()).has(d.townId)) return fail('The territory in this change no longer exists. Reject it instead.');
    if (await isDuplicate(d, edit.doctor_id)) return dupError(d);
    await batch([await stmt(DOCTOR_UPDATE, ...updateParams(d, doc.status, edit.doctor_id)), decide]);
  }
  revalidatePath('/manage/doctors');
  return { ok: true, message: approve ? 'Changes approved and applied.' : 'Changes rejected.' };
}

/** Bulk add from an Excel upload. Every row is re-validated here; nothing is saved if any row fails. */
export async function uploadDoctors(fileName: string, rows: DoctorInput[]): Promise<Result> {
  const user = await requireUser();
  if (!Array.isArray(rows) || rows.length === 0) return fail('The file has no doctors.');
  if (rows.length > MAX_UPLOAD_ROWS) return fail(`Upload at most ${MAX_UPLOAD_ROWS} doctors per file.`);
  const opts = { today: ymd(), townIds: await allTownIds() };
  const checked: CleanDoctor[] = [];
  for (const [i, r] of rows.entries()) {
    const res = checkDoctor(r, opts);
    if (!res.ok) return fail(`Doctor ${i + 1}: ${res.errors.join(' ')}`);
    checked.push(res.doctor);
  }
  // Skip doctors that already exist; reject the same doctor listed twice in the file.
  const existing = await existingKeys(checked.map((d) => d.townId));
  const inFile = new Set<string>();
  const clean: CleanDoctor[] = [];
  for (const d of checked) {
    const key = doctorKey(d.name, d.shop, d.townId);
    if (inFile.has(key)) return fail(`Dr. ${d.name} at ${d.shop} is listed more than once in the file.`);
    inFile.add(key);
    if (!existing.has(key)) clean.push(d);
  }
  const skipped = checked.length - clean.length;
  if (!clean.length) return fail('All doctors in this file already exist. Nothing new to add.');

  const autoApprove = user.role === 'MANAGER';
  const status = autoApprove ? 'APPROVED' : 'PENDING';
  const upload = await first<{ id: number }>('INSERT INTO doctor_uploads (file_name, doctor_count, status, created_by, decided_by, decided_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
    str(fileName, 200) || 'upload.xlsx', clean.length, status, user.id, autoApprove ? user.id : null, autoApprove ? nowStamp() : null);
  if (!upload) return fail('Could not save the upload. Please try again.');
  await batch(await Promise.all(clean.map((d) => stmt(DOCTOR_INSERT, ...doctorParams(d, status, user.id, autoApprove ? user.id : null, upload.id)))));

  if (!autoApprove && user.manager_id) {
    const manager = await getUser(user.manager_id);
    if (manager) await sendMail({ to: manager.email, cc: user.email, subject: `Doctor upload approval needed: ${clean.length} doctors`, text: `${user.name} uploaded ${clean.length} doctors from ${fileName}. Please review them:\n\n${await appUrl('/manage/doctors')}` });
  }
  revalidatePath('/manage/doctors');
  const skipNote = skipped ? ` ${skipped} already existing doctor(s) were skipped.` : '';
  return { ok: true, message: (autoApprove ? `${clean.length} doctor(s) added.` : `${clean.length} doctor(s) submitted for manager approval.`) + skipNote };
}

/** Manager approves or rejects a whole upload. */
export async function decideUpload(id: number, approve: boolean): Promise<Result> {
  const manager = await requireManager();
  const up = await first<{ created_by: number }>("SELECT created_by FROM doctor_uploads WHERE id = ? AND status = 'PENDING'", id);
  if (!up) return fail('Upload not found or already reviewed.');
  if (!(await isSubordinate(manager.id, up.created_by))) return fail('You can only review uploads from your team.');
  const status = approve ? 'APPROVED' : 'REJECTED';
  await batch([
    await stmt("UPDATE doctors SET status = ?, approved_by = ? WHERE upload_id = ? AND status = 'PENDING' AND deleted_at IS NULL", status, manager.id, id),
    await stmt('UPDATE doctor_uploads SET status = ?, decided_by = ?, decided_at = ? WHERE id = ?', status, manager.id, nowStamp(), id),
  ]);
  revalidatePath('/manage/doctors');
  return { ok: true, message: approve ? 'Upload approved — doctors added.' : 'Upload rejected.' };
}

export async function decideDoctor(id: number, approve: boolean): Promise<Result> {
  const manager = await requireManager();
  const doc = await first<{ created_by: number }>("SELECT created_by FROM doctors WHERE id = ? AND status = 'PENDING' AND deleted_at IS NULL", id);
  if (!doc) return fail('Doctor not found or already reviewed.');
  if (!(await isSubordinate(manager.id, doc.created_by))) return fail('You can only review doctors added by your team.');
  await run('UPDATE doctors SET status = ?, approved_by = ? WHERE id = ?', approve ? 'APPROVED' : 'REJECTED', manager.id, id);
  revalidatePath('/manage/doctors');
  return { ok: true };
}

/**
 * Delete a doctor. Managers: any approved doctor, their own, or a pending one from their team.
 * Employees: only their own submission that is not yet approved.
 * The row is kept (past DCRs reference it) but hidden everywhere; open change requests are rejected.
 */
export async function deleteDoctor(id: number): Promise<Result> {
  const user = await requireUser();
  const doc = await first<{ status: string; created_by: number }>('SELECT status, created_by FROM doctors WHERE id = ? AND deleted_at IS NULL', id);
  if (!doc) return fail('Doctor not found or already deleted.');
  const allowed = user.role === 'MANAGER'
    ? doc.status === 'APPROVED' || doc.created_by === user.id || (doc.status === 'PENDING' && (await isSubordinate(user.id, doc.created_by)))
    : doc.created_by === user.id && doc.status !== 'APPROVED';
  if (!allowed) return fail('You cannot delete this doctor.');
  const now = nowStamp();
  await batch([
    await stmt('UPDATE doctors SET deleted_at = ?, deleted_by = ? WHERE id = ?', now, user.id, id),
    await stmt("UPDATE doctor_edits SET status = 'REJECTED', decided_by = ?, decided_at = ? WHERE doctor_id = ? AND status = 'PENDING'", user.id, now, id),
  ]);
  revalidatePath('/manage/doctors');
  return { ok: true, message: 'Doctor deleted.' };
}

/* ---------- Towns ---------- */

/** Add a territory, or edit one when `id` is given. */
export async function addTown(input: { name: string; district: string; state: string; pincode: string; distanceKm: number; parentId?: number | null }, id?: number): Promise<Result> {
  const user = await requireTerritoryManager();
  if (id != null && !(await first('SELECT 1 FROM towns WHERE id = ?', id))) return fail('Territory not found.');
  const name = str(input.name, 100), district = str(input.district, 100), state = str(input.state, 100), pincode = str(input.pincode, 10);
  if (!name || !district || !state) return fail('Territory, district and state are required.');
  if (!/^\d{6}$/.test(pincode)) return fail('Pincode must be 6 digits.');
  if (typeof input.distanceKm !== 'number' || !Number.isFinite(input.distanceKm) || input.distanceKm < 0) return fail('Distance must be 0 or more km.');
  if (await first('SELECT 1 FROM towns WHERE name = ? COLLATE NOCASE AND pincode = ? AND id != ?', name, pincode, id ?? 0)) return fail('This territory already exists.');
  // A sub-territory sits under a main territory (one level only).
  const parentId = input.parentId ? Number(input.parentId) : null;
  if (parentId != null) {
    if (parentId === id || !(await first('SELECT 1 FROM towns WHERE id = ? AND parent_town_id IS NULL', parentId))) return fail('Select a main territory as the parent.');
    if (id != null && (await first('SELECT 1 FROM towns WHERE parent_town_id = ?', id))) return fail('This territory has sub-territories, so it can’t become a sub-territory.');
  }
  if (id != null) {
    await run('UPDATE towns SET name = ?, district = ?, state = ?, pincode = ?, distance_km = ?, parent_town_id = ? WHERE id = ?', name, district, state, pincode, input.distanceKm, parentId, id);
    revalidatePath('/manage', 'layout');
    return { ok: true, message: 'Territory updated.' };
  }
  await run('INSERT INTO towns (name, district, state, pincode, distance_km, created_by, parent_town_id) VALUES (?, ?, ?, ?, ?, ?, ?)', name, district, state, pincode, input.distanceKm, user.id, parentId);
  revalidatePath('/manage/territories');
  return { ok: true, message: parentId ? 'Sub-territory added.' : 'Territory added.' };
}

/* ---------- Leave ---------- */

export async function applyLeave(input: { fromDate: string; toDate: string; leaveType: string; reason: string }): Promise<Result> {
  const user = await requireUser();
  if (!isYmd(input.fromDate) || !isYmd(input.toDate)) return fail('Select valid dates.');
  if (input.toDate < input.fromDate) return fail('"To" date must be on or after "From" date.');
  if (!(LEAVE_TYPES as readonly string[]).includes(input.leaveType)) return fail('Select a leave type.');
  const reason = str(input.reason, 1000);
  if (!reason) return fail('Reason is required.');
  if (await first("SELECT 1 FROM leaves WHERE user_id = ? AND status != 'REJECTED' AND from_date <= ? AND to_date >= ?", user.id, input.toDate, input.fromDate)) return fail('This overlaps an existing leave plan.');
  if (user.joining_date && input.fromDate < user.joining_date) return fail(`Leave can't start before your joining date (${fmtDate(user.joining_date)}).`);
  if (input.leaveType in LEAVE_QUOTA) {
    for (const year of yearsOf(input.fromDate, input.toDate)) {
      const bal = (await leaveBalances(user.id, user.joining_date, year)).find((b) => b.type === input.leaveType)!;
      if (daysInYear(input.fromDate, input.toDate, year) > bal.remaining) return fail(`Only ${Math.max(bal.remaining, 0)} ${input.leaveType} day(s) left for ${year}.`);
    }
  }

  await run('INSERT INTO leaves (user_id, from_date, to_date, leave_type, reason) VALUES (?, ?, ?, ?, ?)', user.id, input.fromDate, input.toDate, input.leaveType, reason);
  const manager = user.manager_id ? await getUser(user.manager_id) : null;
  if (manager) {
    await sendMail({
      to: manager.email,
      cc: user.email,
      subject: `Leave plan: ${user.name} — ${fmtDate(input.fromDate)} to ${fmtDate(input.toDate)}`,
      text: `Dear ${manager.name},\n\n${user.name} has submitted a leave plan.\n\nType: ${input.leaveType}\nDays: ${daysBetween(input.fromDate, input.toDate) + 1}\nFrom: ${fmtDate(input.fromDate)}\nTo: ${fmtDate(input.toDate)}\nReason: ${reason}\n\nApprove or reject it here:\n${await appUrl('/leave')}\n\nWealth Pharma DCR`,
    });
  }
  revalidatePath('/leave');
  return { ok: true, message: manager ? 'Leave plan submitted and emailed to your manager.' : 'Leave plan submitted.' };
}

export async function decideLeave(id: number, approve: boolean, note: string): Promise<Result> {
  const manager = await requireManager();
  const leave = await first<{ user_id: number; from_date: string; to_date: string; leave_type: string }>("SELECT * FROM leaves WHERE id = ? AND status = 'PENDING'", id);
  if (!leave) return fail('Leave not found or already reviewed.');
  if (!(await isSubordinate(manager.id, leave.user_id))) return fail('You can only review leave for your team.');
  const status = approve ? 'APPROVED' : 'REJECTED';
  const why = str(note, 500);
  await run('UPDATE leaves SET status = ?, decided_by = ?, decision_note = ? WHERE id = ?', status, manager.id, why || null, id);
  const emp = await getUser(leave.user_id);
  if (emp) {
    await sendMail({
      to: emp.email,
      cc: manager.email,
      subject: `Leave ${status.toLowerCase()}: ${fmtDate(leave.from_date)} to ${fmtDate(leave.to_date)}`,
      text: `Dear ${emp.name},\n\nYour ${leave.leave_type} from ${fmtDate(leave.from_date)} to ${fmtDate(leave.to_date)} has been ${status.toLowerCase()} by ${manager.name}.${why ? `\n\nNote: ${why}` : ''}\n\nWealth Pharma DCR`,
    });
  }
  revalidatePath('/leave');
  return { ok: true };
}

/* ---------- Team ---------- */

const roleFor = (level: number): Role => (level >= 2 ? 'MANAGER' : 'EMPLOYEE');

/** Checks that `managerId` is the caller or someone in their tree, active, and above the given level. */
async function checkReportsTo(me: { id: number }, managerId: number, level: number, label: string) {
  if (managerId !== me.id && !(await isSubordinate(me.id, managerId))) return { error: 'Reports-to must be you or someone in your team.' };
  const mgr = await getUser(managerId);
  if (!mgr || !mgr.active) return { error: 'Selected reporting manager not found.' };
  if (levelOf(mgr) <= level) return { error: `A ${label} must report to someone at a higher level.` };
  return { mgr };
}

export async function addUser(input: { name: string; username: string; email: string; password: string; designation: string; managerId: number; isAdmin?: boolean; joiningDate?: string; baseTownId?: number | null }): Promise<Result> {
  const manager = await requireManager();
  const name = str(input.name, 100), username = str(input.username, 30).toLowerCase(), email = str(input.email, 200).toLowerCase();
  if (!name) return fail('Name is required.');
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) return fail('Employee ID must be 3–30 characters: letters, digits, dot, dash or underscore.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Enter a valid email.');
  if (input.isAdmin && !manager.is_admin) return fail('Only an admin can give admin access.');
  if (typeof input.password !== 'string' || input.password.length < 8) return fail('Password must be at least 8 characters.');
  const d = designationOf(input.designation);
  if (!d) return fail('Select a role.');
  if (levelOf(manager) <= d.level) return fail(`You cannot add a ${d.label}.`);
  const reportsTo = await checkReportsTo(manager, Number(input.managerId), d.level, d.label);
  if ('error' in reportsTo) return fail(reportsTo.error!);
  const joiningDate = input.joiningDate || ymd();
  if (!isYmd(joiningDate)) return fail('Enter a valid joining date.');
  if (await first('SELECT 1 FROM users WHERE username = ?', username)) return fail('This employee ID is already taken.');
  if (await first('SELECT 1 FROM users WHERE email = ?', email)) return fail('A user with this email already exists.');
  const baseTownId = Number(input.baseTownId) || 0;
  if (!(await first('SELECT 1 FROM towns WHERE id = ? AND parent_town_id IS NULL', baseTownId))) return fail('Select the base location (headquarters).');
  const isAdmin = input.isAdmin ? 1 : 0;
  await run('INSERT INTO users (name, username, email, password_hash, role, designation, is_admin, manager_id, created_at, joining_date, base_town_id, must_change_password) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)', name, username, email, await hashPassword(input.password), roleFor(d.level), d.key, isAdmin, reportsTo.mgr.id, ymd(), joiningDate, baseTownId);
  revalidatePath('/team');
  return { ok: true, message: `${name} added as ${d.label}, reporting to ${reportsTo.mgr.name}.` };
}

/** Promotion / transfer: change someone's role and who they report to. Their past records stay with them. */
export async function updatePosition(userId: number, designation: string, managerId: number): Promise<Result> {
  const me = await requireManager();
  if (!(await isSubordinate(me.id, userId))) return fail('You can only change your own team.');
  const emp = await getUser(userId);
  const d = designationOf(designation);
  if (!emp || !emp.active) return fail('User not found.');
  if (!d) return fail('Select a role.');
  if (levelOf(me) <= d.level) return fail(`You cannot assign the ${d.label} role.`);
  const below = await subordinateIds(userId);
  if (managerId === userId || below.includes(managerId)) return fail(`${emp.name} cannot report to themselves or their own team.`);
  const reportsTo = await checkReportsTo(me, managerId, d.level, d.label);
  if ('error' in reportsTo) return fail(reportsTo.error!);
  const reports = await all<User>('SELECT * FROM users WHERE manager_id = ? AND active = 1', userId);
  if (reports.some((r) => levelOf(r) >= d.level)) return fail(`${emp.name} has team members at or above ${d.label} level. Move them first.`);
  await run('UPDATE users SET designation = ?, role = ?, manager_id = ? WHERE id = ?', d.key, roleFor(d.level), reportsTo.mgr.id, userId);
  revalidatePath('/team');
  return { ok: true, message: `${emp.name} is now ${d.label}, reporting to ${reportsTo.mgr.name}.` };
}

/** Someone left: deactivate their login and move their direct reports up to the leaver's manager. */
export async function markLeft(userId: number): Promise<Result> {
  const me = await requireManager();
  if (!(await isSubordinate(me.id, userId))) return fail('You can only change your own team.');
  const emp = await getUser(userId);
  if (!emp || !emp.active) return fail('User not found or already marked as left.');
  const up = emp.manager_id ? await getUser(emp.manager_id) : null;
  const moved = await all<{ id: number }>('SELECT id FROM users WHERE manager_id = ? AND active = 1', userId);
  await batch([
    await stmt('UPDATE users SET manager_id = ? WHERE manager_id = ? AND active = 1', emp.manager_id, userId),
    await stmt('UPDATE users SET active = 0 WHERE id = ?', userId),
    await stmt('DELETE FROM sessions WHERE user_id = ?', userId),
  ]);
  revalidatePath('/team');
  return { ok: true, message: `${emp.name} marked as left.${moved.length ? ` ${moved.length} team member(s) now report to ${up?.name ?? 'the next level'}.` : ''}` };
}

export async function resetPassword(userId: number, password: string): Promise<Result> {
  const admin = await requireAdmin();
  if (typeof password !== 'string' || password.length < 8) return fail('Password must be at least 8 characters.');
  if (!(await isSubordinate(admin.id, userId))) return fail('You can only reset passwords for your team.');
  const emp = await getUser(userId);
  if (!emp) return fail('User not found.');
  await batch([
    await stmt('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?', await hashPassword(password), userId),
    await stmt('DELETE FROM sessions WHERE user_id = ?', userId),
  ]);
  return { ok: true, message: `Password reset for ${emp.name}. Share the new password with them; they will be asked to change it at next login.` };
}

export async function setUserBase(userId: number, townId: number): Promise<Result> {
  const manager = await requireManager();
  if (!(await isSubordinate(manager.id, userId))) return fail('You can only edit your team.');
  const town = await first<{ name: string }>('SELECT name FROM towns WHERE id = ? AND parent_town_id IS NULL', Number(townId) || 0);
  if (!town) return fail('Select the base location (headquarters).');
  await run('UPDATE users SET base_town_id = ? WHERE id = ?', townId, userId);
  revalidatePath('/', 'layout');
  return { ok: true, message: `Base set to ${town.name}.` };
}

export async function setJoiningDate(userId: number, date: string): Promise<Result> {
  const manager = await requireManager();
  if (!(await isSubordinate(manager.id, userId))) return fail('You can only edit your team.');
  if (!isYmd(date)) return fail('Enter a valid joining date.');
  await run('UPDATE users SET joining_date = ? WHERE id = ?', date, userId);
  revalidatePath('/team');
  revalidatePath('/leave');
  return { ok: true, message: `Joining date set to ${fmtDate(date)}.` };
}

export async function setUserTowns(userId: number, townIds: number[]): Promise<Result> {
  const manager = await requireManager();
  if (!(await isSubordinate(manager.id, userId))) return fail('You can only assign territories to your team.');
  const ids = [...new Set(townIds.filter(Number.isInteger))];
  if (ids.length && (await all('SELECT id FROM towns WHERE parent_town_id IS NULL AND id IN (' + inList(ids.length) + ')', ...ids)).length !== ids.length) return fail('Unknown territory selected.');
  await batch([
    await stmt('DELETE FROM user_towns WHERE user_id = ?', userId),
    ...(await Promise.all(ids.map((t) => stmt('INSERT INTO user_towns (user_id, town_id) VALUES (?, ?)', userId, t)))),
  ]);
  revalidatePath('/team');
  return { ok: true, message: ids.length ? `${ids.length} territory(s) assigned.` : 'Territory assignment cleared — all territories are available.' };
}

export async function unblockUser(userId: number, reason: string): Promise<Result> {
  const manager = await requireManager();
  const why = str(reason, 1000);
  if (why.length < 5) return fail('Enter the reason the employee failed to submit DCR.');
  if (!(await isSubordinate(manager.id, userId))) return fail('You can only unblock your own team members.');
  const emp = await getUser(userId);
  if (!emp?.dcr_blocked) return fail(`${emp?.name ?? 'User'} is not blocked.`);
  const now = nowStamp();
  await batch([
    await stmt('UPDATE users SET dcr_blocked = 0, unblocked_at = ?, last_reminder_date = NULL WHERE id = ?', now, userId),
    await stmt('INSERT INTO unblock_log (user_id, manager_id, reason, created_at) VALUES (?, ?, ?, ?)', userId, manager.id, why, now),
  ]);
  await sendMail({ to: emp.email, cc: manager.email, subject: 'DCR access unblocked', text: `Dear ${emp.name},\n\nYour DCR access has been unblocked by ${manager.name}.\nReason recorded: ${why}\n\nPlease submit your DCR every day.\n${await appUrl('/dcr')}\n\nWealth Pharma DCR` });
  revalidatePath('/team');
  return { ok: true, message: `${emp.name} unblocked.` };
}

/* ---------- Holidays ---------- */

export async function addHoliday(input: { date: string; name: string }): Promise<Result> {
  const admin = await requireAdmin();
  const name = str(input.name, 100);
  if (!isYmd(input.date)) return fail('Select a valid date.');
  if (!name) return fail('Holiday name is required.');
  if (await first('SELECT 1 FROM holidays WHERE holiday_date = ?', input.date)) return fail(`${fmtDate(input.date)} is already a holiday.`);
  await run('INSERT INTO holidays (holiday_date, name, created_by) VALUES (?, ?, ?)', input.date, name, admin.id);
  revalidatePath('/holidays');
  return { ok: true, message: `${name} added on ${fmtDate(input.date)}.` };
}

export async function deleteHoliday(id: number): Promise<Result> {
  await requireAdmin();
  await run('DELETE FROM holidays WHERE id = ?', id);
  revalidatePath('/holidays');
  return { ok: true };
}

/* ---------- Expenses & payslips ---------- */

const MAX_DAY_AMOUNT = 100000;

/**
 * Approve an employee's month of expenses, with the amounts the manager may have changed per day. The approver is the
 * employee's nearest sales manager (DSM to ZSM); with none above them, employees submit their own month at the calculated amounts.
 */
export async function approveExpenses(userId: number, month: string, amounts: { date: string; da: number; travel: number }[], noteInput: string): Promise<Result> {
  const me = await requireUser();
  const own = userId === me.id;
  if (own ? !(await selfApproves(me)) : (await salesApprover(userId)) !== me.id) return fail(own ? 'Your manager approves your expenses.' : 'Not your team member.');
  if (!isMonth(month) || !visibleMonths().includes(month)) return fail('Select a month from the last 3 months or the current one.');
  if (!canApproveMonth(month)) return fail(`${fmtMonth(month)} can be approved from its last day.`);
  if (await first('SELECT 1 FROM expense_months WHERE user_id = ? AND month = ?', userId, month)) return fail('This month is already approved.');
  const { days, pendingKm } = await computeExpenses(userId, month);
  if (pendingKm) return fail(`Approve the ${pendingKm} pending travel km claim(s) for this month on the Team page first.`);
  if (!days.length) return fail('No DCRs were submitted in this month.');
  const byDate = new Map((Array.isArray(amounts) ? amounts : []).map((a) => [a?.date, a]));
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= MAX_DAY_AMOUNT;
  for (const d of days) {
    const a = byDate.get(d.report_date);
    if (!a || !ok(a.da) || !ok(a.travel)) return fail(`Enter valid amounts (0–${MAX_DAY_AMOUNT}) for ${fmtDate(d.report_date)}. The DCRs may have changed: reload the page.`);
    if (own) continue;
    d.da = roundRs(a.da);
    d.travel = roundRs(a.travel);
  }
  const t = totals(days), stamp = nowStamp(), note = str(noteInput, 500) || null;
  const monthId = 'SELECT id FROM expense_months WHERE user_id = ? AND month = ?';
  try {
    await batch([
      await stmt('INSERT INTO expense_months (user_id, month, da_total, travel_total, total, note, approved_by, approved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        userId, month, t.da, t.travel, t.total, note, me.id, stamp),
      ...(await Promise.all(days.map((d) => stmt(`INSERT INTO expense_days (month_id, report_date, territories, at_base, km, calc_da, calc_travel, da, travel)
        VALUES ((${monthId}), ?, ?, ?, ?, ?, ?, ?, ?)`, userId, month, d.report_date, d.territories, d.at_base, d.km, d.calc_da, d.calc_travel, d.da, d.travel)))),
      ...(own ? [] : [await stmt('INSERT INTO notifications (user_id, message, created_at) VALUES (?, ?, ?)', userId,
        `${me.name} approved your expenses for ${fmtMonth(month)}: ${rupees(t.total)}. See Expenses & Payslips.`, stamp)]),
    ]);
  } catch {
    if (await first('SELECT 1 FROM expense_months WHERE user_id = ? AND month = ?', userId, month)) return fail('This month is already approved.');
    throw new Error('Could not save the approval.');
  }
  revalidatePath('/expenses');
  return { ok: true, message: `Expenses for ${fmtMonth(month)} ${own ? 'submitted' : 'approved'}: ${rupees(t.total)}.` };
}

/** Admin uploads an employee's payslip PDF for a month (replaces an earlier upload for that month). */
export async function uploadPayslip(form: FormData): Promise<Result> {
  const admin = await requireAdmin();
  const userId = Number(form.get('userId')) || 0, month = String(form.get('month') ?? ''), file = form.get('file');
  const emp = await first<{ name: string }>('SELECT name FROM users WHERE id = ? AND active = 1', userId);
  if (!emp) return fail('Select the employee.');
  if (!isMonth(month) || month > ymd().slice(0, 7)) return fail('Select a valid month (not in the future).');
  if (!(file instanceof File) || !file.size) return fail('Choose the payslip PDF.');
  if (file.size > PAYSLIP_MAX_BYTES) return fail('The PDF must be 1 MB or smaller.');
  const bytes = await file.arrayBuffer();
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') return fail('The file must be a PDF.');
  const name = (str(file.name, 120) || 'payslip.pdf').replace(/[^\w.\- ]+/g, '_');
  const stamp = nowStamp();
  await batch([
    await stmt(`INSERT INTO payslips (user_id, month, file_name, content, size, uploaded_by, uploaded_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, month) DO UPDATE SET file_name = excluded.file_name, content = excluded.content, size = excluded.size,
      uploaded_by = excluded.uploaded_by, uploaded_at = excluded.uploaded_at`, userId, month, name, bytes, bytes.byteLength, admin.id, stamp),
    await stmt('INSERT INTO notifications (user_id, message, created_at) VALUES (?, ?, ?)', userId,
      `Your payslip for ${fmtMonth(month)} is available under Expenses & Payslips.`, stamp),
  ]);
  revalidatePath('/expenses');
  return { ok: true, message: `Payslip for ${emp.name}, ${fmtMonth(month)} ${form.get('generated') ? 'generated' : 'uploaded'}.` };
}

/** Admin: the figures for a generated payslip (salary from the HR panel record). The browser draws the PDF and saves it with uploadPayslip. */
export async function getPayslipData(userId: number, month: string, lopDays: number): Promise<{ ok: true; data: PayslipData; exists: boolean } | { ok: false; error: string }> {
  await requireAdmin();
  if (!isMonth(month) || !canApproveMonth(month)) return { ok: false, error: 'A payslip can be generated from the last day of the month.' };
  const data = await payslipData(Number(userId) || 0, month, Number(lopDays));
  if (typeof data === 'string') return { ok: false, error: data };
  const exists = !!(await first('SELECT 1 FROM payslips WHERE user_id = ? AND month = ?', Number(userId) || 0, month));
  return { ok: true, data, exists };
}

export async function deletePayslip(id: number): Promise<Result> {
  await requireAdmin();
  await run('DELETE FROM payslips WHERE id = ?', Number(id) || 0);
  revalidatePath('/expenses');
  return { ok: true, message: 'Payslip deleted.' };
}
