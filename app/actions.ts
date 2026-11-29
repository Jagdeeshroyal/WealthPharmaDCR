'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createSession, destroySession, requireManager, requireUser } from '@/lib/auth';
import { evaluateUser } from '@/lib/compliance';
import { DCR_BACKDATE_DAYS, LEAVE_TYPES, MIN_DOCTORS } from '@/lib/constants';
import { all, batch, first, getUser, inList, isSubordinate, run, stmt, townsForUser, type Role } from '@/lib/db';
import { addDays, fmtDate, isYmd, nowStamp, ymd } from '@/lib/dates';
import { appUrl, sendMail } from '@/lib/mail';
import { hashPassword, verifyPassword } from '@/lib/password';

export type Result = { ok: true; message?: string } | { ok: false; error: string };

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const fail = (error: string): Result => ({ ok: false, error });

/* ---------- Auth ---------- */

export async function login(_: Result | null, form: FormData): Promise<Result> {
  const email = str(form.get('email')).toLowerCase();
  const password = String(form.get('password') ?? '');
  const row = await first<{ id: number; password_hash: string }>('SELECT id, password_hash FROM users WHERE email = ?', email);
  if (!row || !(await verifyPassword(password, row.password_hash))) return fail('Invalid email or password.');
  await createSession(row.id);
  redirect('/dcr');
}

export async function logout() {
  await destroySession();
  redirect('/login');
}

/* ---------- DCR ---------- */

export interface DcrInput {
  date: string;
  townId: number;
  entries: { doctorId: number; targetedSale: number; confirmedSale: number; reason?: string }[];
}

export async function submitDcr(input: DcrInput): Promise<Result> {
  const user = await requireUser();
  if ((await evaluateUser(user)).blocked) return fail('Your DCR access is blocked. Please contact your manager.');

  const today = ymd();
  if (!isYmd(input.date)) return fail('Select a valid date.');
  if (input.date > today) return fail('DCR cannot be submitted for a future date.');
  if (input.date < addDays(today, -DCR_BACKDATE_DAYS)) return fail(`DCR can only be submitted for the last ${DCR_BACKDATE_DAYS} days.`);
  if (await first('SELECT 1 FROM dcr WHERE user_id = ? AND report_date = ?', user.id, input.date)) return fail(`DCR for ${fmtDate(input.date)} is already submitted.`);
  if (!(await townsForUser(user.id)).some((t) => t.id === input.townId)) return fail('Select one of your towns.');

  const entries = Array.isArray(input.entries) ? input.entries : [];
  if (entries.length < MIN_DOCTORS) return fail(`At least ${MIN_DOCTORS} doctors must be reported. You added ${entries.length}.`);
  const valid = new Set((await all<{ id: number }>("SELECT id FROM doctors WHERE town_id = ? AND status = 'APPROVED'", input.townId)).map((d) => d.id));
  const seen = new Set<number>();
  for (const [i, e] of entries.entries()) {
    const row = `Row ${i + 1}: `;
    if (seen.has(e.doctorId)) return fail(`${row}doctor is selected more than once.`);
    seen.add(e.doctorId);
    if (!valid.has(e.doctorId)) return fail(`${row}select a doctor from the chosen town.`);
    for (const [label, v] of [['Targeted sale', e.targetedSale], ['Confirmed sale', e.confirmedSale]] as const) {
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return fail(`${row}${label} must be a number of 0 or more.`);
    }
  }

  // D1 batch = one transaction; entries reference the new DCR via last_insert_rowid() of the first statement.
  await batch([
    await stmt('INSERT INTO dcr (user_id, report_date, town_id, submitted_at) VALUES (?, ?, ?, ?)', user.id, input.date, input.townId, nowStamp()),
    ...(await Promise.all(entries.map((e) => stmt(
      'INSERT INTO dcr_entries (dcr_id, doctor_id, targeted_sale, confirmed_sale, reason) VALUES ((SELECT id FROM dcr WHERE user_id = ? AND report_date = ?), ?, ?, ?, ?)',
      user.id, input.date, e.doctorId, e.targetedSale, e.confirmedSale, str(e.reason, 500) || null)))),
  ]);
  revalidatePath('/', 'layout');
  return { ok: true };
}

/* ---------- Doctors ---------- */

export async function addDoctor(input: { firstName: string; lastName: string; specialization: string; townId: number; dob?: string; anniversary?: string }): Promise<Result> {
  const user = await requireUser();
  const firstName = str(input.firstName, 80), lastName = str(input.lastName, 80), specialization = str(input.specialization, 120);
  if (!firstName || !lastName || !specialization) return fail('First name, last name and specialization are required.');
  if (!(await first('SELECT 1 FROM towns WHERE id = ?', input.townId))) return fail('Select a town.');
  if ((input.dob && !isYmd(input.dob)) || (input.anniversary && !isYmd(input.anniversary))) return fail('Enter valid dates.');

  const autoApprove = user.role === 'MANAGER';
  await run('INSERT INTO doctors (first_name, last_name, specialization, town_id, dob, anniversary, status, created_by, approved_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    firstName, lastName, specialization, input.townId, input.dob || null, input.anniversary || null, autoApprove ? 'APPROVED' : 'PENDING', user.id, autoApprove ? user.id : null);

  if (!autoApprove && user.manager_id) {
    const manager = await getUser(user.manager_id);
    if (manager) await sendMail({ to: manager.email, cc: user.email, subject: `Doctor approval needed: Dr. ${firstName} ${lastName}`, text: `${user.name} added Dr. ${firstName} ${lastName} (${specialization}). Please review it:\n\n${await appUrl('/manage/doctors')}` });
  }
  revalidatePath('/manage/doctors');
  return { ok: true, message: autoApprove ? 'Doctor added.' : 'Doctor submitted for manager approval.' };
}

export async function decideDoctor(id: number, approve: boolean): Promise<Result> {
  const manager = await requireManager();
  const doc = await first<{ created_by: number }>("SELECT created_by FROM doctors WHERE id = ? AND status = 'PENDING'", id);
  if (!doc) return fail('Doctor not found or already reviewed.');
  if (!(await isSubordinate(manager.id, doc.created_by))) return fail('You can only review doctors added by your team.');
  await run('UPDATE doctors SET status = ?, approved_by = ? WHERE id = ?', approve ? 'APPROVED' : 'REJECTED', manager.id, id);
  revalidatePath('/manage/doctors');
  return { ok: true };
}

/* ---------- Towns ---------- */

export async function addTown(input: { name: string; district: string; state: string; pincode: string; distanceKm: number }): Promise<Result> {
  const user = await requireManager();
  const name = str(input.name, 100), district = str(input.district, 100), state = str(input.state, 100), pincode = str(input.pincode, 10);
  if (!name || !district || !state) return fail('Town, district and state are required.');
  if (!/^\d{6}$/.test(pincode)) return fail('Pincode must be 6 digits.');
  if (typeof input.distanceKm !== 'number' || !Number.isFinite(input.distanceKm) || input.distanceKm < 0) return fail('Distance must be 0 or more km.');
  if (await first('SELECT 1 FROM towns WHERE name = ? COLLATE NOCASE AND pincode = ?', name, pincode)) return fail('This town already exists.');
  await run('INSERT INTO towns (name, district, state, pincode, distance_km, created_by) VALUES (?, ?, ?, ?, ?, ?)', name, district, state, pincode, input.distanceKm, user.id);
  revalidatePath('/manage/towns');
  return { ok: true, message: 'Town added.' };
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

  await run('INSERT INTO leaves (user_id, from_date, to_date, leave_type, reason) VALUES (?, ?, ?, ?, ?)', user.id, input.fromDate, input.toDate, input.leaveType, reason);
  const manager = user.manager_id ? await getUser(user.manager_id) : null;
  if (manager) {
    await sendMail({
      to: manager.email,
      cc: user.email,
      subject: `Leave plan: ${user.name} — ${fmtDate(input.fromDate)} to ${fmtDate(input.toDate)}`,
      text: `Dear ${manager.name},\n\n${user.name} has submitted a leave plan.\n\nType: ${input.leaveType}\nFrom: ${fmtDate(input.fromDate)}\nTo: ${fmtDate(input.toDate)}\nReason: ${reason}\n\nApprove or reject it here:\n${await appUrl('/leave')}\n\nWealth Pharma DCR`,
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

export async function addUser(input: { name: string; email: string; password: string; role: Role }): Promise<Result> {
  const manager = await requireManager();
  const name = str(input.name, 100), email = str(input.email, 200).toLowerCase();
  if (!name) return fail('Name is required.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Enter a valid email.');
  if (typeof input.password !== 'string' || input.password.length < 8) return fail('Password must be at least 8 characters.');
  if (input.role !== 'EMPLOYEE' && input.role !== 'MANAGER') return fail('Select a role.');
  if (await first('SELECT 1 FROM users WHERE email = ?', email)) return fail('A user with this email already exists.');
  await run('INSERT INTO users (name, email, password_hash, role, manager_id, created_at) VALUES (?, ?, ?, ?, ?, ?)', name, email, await hashPassword(input.password), input.role, manager.id, ymd());
  revalidatePath('/team');
  return { ok: true, message: `${name} added to your team.` };
}

export async function setUserTowns(userId: number, townIds: number[]): Promise<Result> {
  const manager = await requireManager();
  if (!(await isSubordinate(manager.id, userId))) return fail('You can only assign towns to your team.');
  const ids = [...new Set(townIds.filter(Number.isInteger))];
  if (ids.length && (await all('SELECT id FROM towns WHERE id IN (' + inList(ids.length) + ')', ...ids)).length !== ids.length) return fail('Unknown town selected.');
  await batch([
    await stmt('DELETE FROM user_towns WHERE user_id = ?', userId),
    ...(await Promise.all(ids.map((t) => stmt('INSERT INTO user_towns (user_id, town_id) VALUES (?, ?)', userId, t)))),
  ]);
  revalidatePath('/team');
  return { ok: true, message: ids.length ? `${ids.length} town(s) assigned.` : 'Town assignment cleared — all towns are available.' };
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
