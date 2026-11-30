'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createSession, destroySession, endOtherSessions, requireAdmin, requireManager, requireUser } from '@/lib/auth';
import { evaluateUser } from '@/lib/compliance';
import { DCR_BACKDATE_DAYS, LEAVE_QUOTA, LEAVE_TYPES, MIN_DOCTORS, designationOf, levelOf } from '@/lib/constants';
import { daysInYear, leaveBalances, yearsOf } from '@/lib/leaveBalance';
import { all, batch, first, getUser, inList, isSubordinate, run, stmt, subordinateIds, townsForUser, type Role, type User } from '@/lib/db';
import { checkDoctor, doctorKey, MAX_UPLOAD_ROWS, type CleanDoctor, type DoctorInput } from '@/lib/doctorRules';
import { addDays, fmtDate, isYmd, nowStamp, ymd } from '@/lib/dates';
import { appUrl, sendMail } from '@/lib/mail';
import { vacationDays } from '@/lib/vacation';
import { hashPassword, verifyPassword } from '@/lib/password';

export type Result = { ok: true; message?: string } | { ok: false; error: string };

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const fail = (error: string): Result => ({ ok: false, error });

/* ---------- Auth ---------- */

export async function login(_: Result | null, form: FormData): Promise<Result> {
  const username = str(form.get('username')).toLowerCase();
  const password = String(form.get('password') ?? '');
  const row = await first<{ id: number; password_hash: string }>('SELECT id, password_hash FROM users WHERE username = ? AND active = 1', username);
  if (!row || !(await verifyPassword(password, row.password_hash))) return fail('Invalid username or password.');
  await createSession(row.id);
  redirect('/dcr');
}

export async function logout() {
  await destroySession();
  redirect('/login');
}

export async function changePassword(input: { current: string; next: string }): Promise<Result> {
  const user = await requireUser();
  const current = typeof input.current === 'string' ? input.current : '';
  const next = typeof input.next === 'string' ? input.next : '';
  if (next.length < 8) return fail('New password must be at least 8 characters.');
  if (next === current) return fail('New password must be different from the current one.');
  const row = await first<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', user.id);
  if (!row || !(await verifyPassword(current, row.password_hash))) return fail('Current password is incorrect.');
  await run('UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(next), user.id);
  await endOtherSessions(user.id);
  return { ok: true, message: 'Password changed. Other devices have been signed out.' };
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
  const [vacation] = await vacationDays([user.id], input.date, input.date);
  if (vacation) return fail(`${fmtDate(input.date)} is marked On Vacation (${vacation.reason}). DCR can't be submitted.`);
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
    `SELECT name, medical_shop_name, town_id FROM doctors WHERE status != 'REJECTED' AND town_id IN (${inList(ids.length)})`, ...ids);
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
    "SELECT name, medical_shop_name, town_id FROM doctors WHERE status != 'REJECTED' AND town_id = ? AND id != ?", d.townId, id);
  return others.some((r) => doctorKey(r.name, r.medical_shop_name, r.town_id) === doctorKey(d.name, d.shop, d.townId));
}
const dupError = (d: CleanDoctor) => fail(`Dr. ${d.name} at ${d.shop} already exists in this territory (or is waiting for approval).`);

/**
 * Edit a doctor. Managers' edits apply directly.
 * Employees: edits to an approved doctor go to the manager for approval; edits to their own unapproved submission apply to it (and a rejected one is re-submitted).
 */
export async function updateDoctor(id: number, input: DoctorInput): Promise<Result> {
  const user = await requireUser();
  const doc = await first<{ status: string; created_by: number }>('SELECT status, created_by FROM doctors WHERE id = ?', id);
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
    const doc = await first<{ status: string }>('SELECT status FROM doctors WHERE id = ?', edit.doctor_id);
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
    await stmt("UPDATE doctors SET status = ?, approved_by = ? WHERE upload_id = ? AND status = 'PENDING'", status, manager.id, id),
    await stmt('UPDATE doctor_uploads SET status = ?, decided_by = ?, decided_at = ? WHERE id = ?', status, manager.id, nowStamp(), id),
  ]);
  revalidatePath('/manage/doctors');
  return { ok: true, message: approve ? 'Upload approved — doctors added.' : 'Upload rejected.' };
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
  if (!name || !district || !state) return fail('Territory, district and state are required.');
  if (!/^\d{6}$/.test(pincode)) return fail('Pincode must be 6 digits.');
  if (typeof input.distanceKm !== 'number' || !Number.isFinite(input.distanceKm) || input.distanceKm < 0) return fail('Distance must be 0 or more km.');
  if (await first('SELECT 1 FROM towns WHERE name = ? COLLATE NOCASE AND pincode = ?', name, pincode)) return fail('This territory already exists.');
  await run('INSERT INTO towns (name, district, state, pincode, distance_km, created_by) VALUES (?, ?, ?, ?, ?, ?)', name, district, state, pincode, input.distanceKm, user.id);
  revalidatePath('/manage/territories');
  return { ok: true, message: 'Territory added.' };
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

const roleFor = (level: number): Role => (level >= 2 ? 'MANAGER' : 'EMPLOYEE');

/** Checks that `managerId` is the caller or someone in their tree, active, and above the given level. */
async function checkReportsTo(me: { id: number }, managerId: number, level: number, label: string) {
  if (managerId !== me.id && !(await isSubordinate(me.id, managerId))) return { error: 'Reports-to must be you or someone in your team.' };
  const mgr = await getUser(managerId);
  if (!mgr || !mgr.active) return { error: 'Selected reporting manager not found.' };
  if (levelOf(mgr) <= level) return { error: `A ${label} must report to someone at a higher level.` };
  return { mgr };
}

export async function addUser(input: { name: string; username: string; email: string; password: string; designation: string; managerId: number; isAdmin?: boolean; joiningDate?: string }): Promise<Result> {
  const manager = await requireManager();
  const name = str(input.name, 100), username = str(input.username, 30).toLowerCase(), email = str(input.email, 200).toLowerCase();
  if (!name) return fail('Name is required.');
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) return fail('Username must be 3–30 characters: letters, digits, dot, dash or underscore.');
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
  if (await first('SELECT 1 FROM users WHERE username = ?', username)) return fail('This username is already taken.');
  if (await first('SELECT 1 FROM users WHERE email = ?', email)) return fail('A user with this email already exists.');
  const isAdmin = input.isAdmin ? 1 : 0;
  await run('INSERT INTO users (name, username, email, password_hash, role, designation, is_admin, manager_id, created_at, joining_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', name, username, email, await hashPassword(input.password), roleFor(d.level), d.key, isAdmin, reportsTo.mgr.id, ymd(), joiningDate);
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
    await stmt('UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(password), userId),
    await stmt('DELETE FROM sessions WHERE user_id = ?', userId),
  ]);
  return { ok: true, message: `Password reset for ${emp.name}. Share the new password with them; they can change it from My Profile.` };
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
  if (ids.length && (await all('SELECT id FROM towns WHERE id IN (' + inList(ids.length) + ')', ...ids)).length !== ids.length) return fail('Unknown territory selected.');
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
