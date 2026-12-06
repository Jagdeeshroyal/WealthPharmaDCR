import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { first, run, type User } from './db';
import { managesTerritories } from './constants';
import { randomToken } from './password';

const COOKIE = 'dcr_session';
// Sessions expire after this much inactivity; each request slides the window forward.
const IDLE_MS = 30 * 60 * 1000;
// Skip the DB write unless the window has moved by at least this much.
const REFRESH_MS = 60 * 1000;

const idleExpiry = (now: number) => new Date(now + IDLE_MS).toISOString();

export async function createSession(userId: number) {
  const token = randomToken();
  const now = Date.now();
  await run('DELETE FROM sessions WHERE expires_at <= ?', new Date(now).toISOString());
  await run('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)', token, userId, idleExpiry(now));
  // Browser-session cookie; the server-side expiry is what enforces the idle timeout.
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' });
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

// Cached per request: the layout and the page both ask, so the session is read (and refreshed) once.
export const currentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const now = Date.now();
  const maxExpiry = idleExpiry(now);
  // The upper bound also rejects older long-lived sessions created before the idle timeout existed.
  const row = await first<User & { session_expires_at: string }>(`
    SELECT u.*, s.expires_at AS session_expires_at FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND s.expires_at > ? AND s.expires_at <= ? AND u.active = 1`,
    token, new Date(now).toISOString(), maxExpiry);
  if (!row) return null;
  if (Date.parse(row.session_expires_at) < now + IDLE_MS - REFRESH_MS) {
    await run('UPDATE sessions SET expires_at = ? WHERE token = ?', maxExpiry, token);
  }
  const { session_expires_at: _, ...user } = row;
  return user as User;
});

/** Logged in, even if the password still has to be changed. Only for the change-password flow. */
export async function requireSession(): Promise<User> {
  const user = await currentUser();
  if (!user) redirect('/login');
  return user;
}

export async function requireUser(): Promise<User> {
  const user = await requireSession();
  if (user.must_change_password) redirect('/change-password');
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
