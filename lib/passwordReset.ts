import 'server-only';
import { first } from './db';
import { sha256Hex } from './password';

/** The user id for a valid, unexpired "forgot password" token, or null. */
export async function resetTokenUser(token: unknown): Promise<number | null> {
  if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return null;
  const row = await first<{ user_id: number }>(`SELECT r.user_id FROM password_resets r JOIN users u ON u.id = r.user_id
    WHERE r.token_hash = ? AND r.expires_at > ? AND u.active = 1`, await sha256Hex(token), new Date().toISOString());
  return row?.user_id ?? null;
}
