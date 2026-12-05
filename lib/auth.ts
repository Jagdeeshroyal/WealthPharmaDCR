import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { first, run, type User } from './db';
import { managesTerritories } from './constants';
import { randomToken } from './password';

const COOKIE = 'dcr_session';
const SESSION_DAYS = 7;

export async function createSession(userId: number) {
  const token = randomToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
  await run('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)', token, userId, expires.toISOString());
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', expires });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await run('DELETE FROM sessions WHERE token = ?', token);
  jar.delete(COOKIE);
}

// Sign the user out everywhere except the current browser (used after a password change).
export async function endOtherSessions(userId: number) {
  const token = (await cookies()).get(COOKIE)?.value ?? '';
  await run('DELETE FROM sessions WHERE user_id = ? AND token != ?', userId, token);
}

export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  return first<User>(`
    SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND s.expires_at > ? AND u.active = 1`, token, new Date().toISOString());
}

export async function requireUser(): Promise<User> {
  const user = await currentUser();
  if (!user) redirect('/login');
  return user;
}

export async function requireManager(): Promise<User> {
  const user = await requireUser();
  if (user.role !== 'MANAGER') redirect('/dcr');
  return user;
}

/** DSM and above, or an admin: may manage territories, sub-territories and routes. */
export async function requireTerritoryManager(): Promise<User> {
  const user = await requireUser();
  if (!managesTerritories(user)) redirect('/manage/doctors');
  return user;
}

export async function requireAdmin(): Promise<User> {
  const user = await requireUser();
  if (!user.is_admin) redirect('/holidays');
  return user;
}
