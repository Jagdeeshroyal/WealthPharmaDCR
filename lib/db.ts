import { getCloudflareContext } from '@opennextjs/cloudflare';
import { MIGRATIONS } from './migrations.generated';

export type Role = 'EMPLOYEE' | 'MANAGER';

export interface User {
  id: number;
  name: string;
  username: string;
  email: string;
  role: Role;
  manager_id: number | null;
  dcr_blocked: number;
  blocked_at: string | null;
  unblocked_at: string | null;
  last_reminder_date: string | null;
  created_at: string;
  joining_date: string | null;
  is_admin: number;
  title: string | null;
  designation: string | null;
  active: number;
}

type Param = string | number | null;

export async function env(): Promise<CloudflareEnv> {
  return (await getCloudflareContext({ async: true })).env;
}

type Setting = 'APP_URL' | 'MAIL_FROM' | 'RESEND_API_KEY' | 'CRON_SECRET';

/** Config value from Worker vars/secrets, falling back to process.env (.env.local in `next dev`). */
export async function setting(name: Setting): Promise<string | undefined> {
  return ((await env()) as unknown as Record<string, string | undefined>)[name] || process.env[name] || undefined;
}

// Same tracking table as `wrangler d1 migrations apply`, so the CLI and the worker agree on what's applied.
const TRACKING = `CREATE TABLE IF NOT EXISTS d1_migrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)`;

async function applied(d: D1Database): Promise<Set<string>> {
  return new Set((await d.prepare('SELECT name FROM d1_migrations').all<{ name: string }>()).results.map((r) => r.name));
}

/** Applies pending migrations/*.sql on first use, so a fresh database gets its tables without a manual step. */
async function migrate(d: D1Database): Promise<void> {
  await d.prepare(TRACKING).run();
  let done = await applied(d);
  for (const m of MIGRATIONS) {
    if (done.has(m.name)) continue;
    try {
      await d.batch([...m.statements.map((sql) => d.prepare(sql)),
        d.prepare('INSERT INTO d1_migrations (name) VALUES (?)').bind(m.name)]);
    } catch (e) {
      done = await applied(d); // another isolate may have applied it at the same time
      if (!done.has(m.name)) throw e;
    }
  }
}

let migrated: Promise<void> | null = null;

async function db(): Promise<D1Database> {
  const d = (await env()).DB;
  migrated ??= migrate(d).catch((e) => { migrated = null; throw e; });
  await migrated;
  return d;
}

export async function stmt(sql: string, ...params: Param[]): Promise<D1PreparedStatement> {
  return (await db()).prepare(sql).bind(...params);
}

export async function all<T>(sql: string, ...params: Param[]): Promise<T[]> {
  return (await (await stmt(sql, ...params)).all<T>()).results;
}

export async function first<T>(sql: string, ...params: Param[]): Promise<T | null> {
  return (await stmt(sql, ...params)).first<T>();
}

export async function run(sql: string, ...params: Param[]): Promise<D1Result> {
  return (await stmt(sql, ...params)).run();
}

/** Runs statements atomically (D1 batches are a single transaction). */
export async function batch(statements: D1PreparedStatement[]): Promise<D1Result[]> {
  return (await db()).batch(statements);
}

/** `?,?,?` placeholders for an IN (...) list. */
export const inList = (n: number) => Array.from({ length: Math.max(n, 1) }, () => '?').join(',');

/** IDs of every user reporting (directly or indirectly) to the given manager. The system admin gets everyone. */
export async function subordinateIds(managerId: number): Promise<number[]> {
  const rows = await all<{ id: number }>(`
    WITH RECURSIVE sub(id) AS (
      SELECT id FROM users WHERE manager_id = ?1
        OR (id != ?1 AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND is_admin = 1 AND designation IS NULL))
      UNION SELECT u.id FROM users u JOIN sub ON u.manager_id = sub.id
    ) SELECT id FROM sub`, managerId);
  return rows.map((r) => r.id);
}

export async function isSubordinate(managerId: number, userId: number): Promise<boolean> {
  return (await subordinateIds(managerId)).includes(userId);
}

export function getUser(id: number): Promise<User | null> {
  return first<User>('SELECT * FROM users WHERE id = ?', id);
}

/** Towns a user may report on: their assigned towns, or all towns when none are assigned. */
export async function townsForUser(userId: number): Promise<{ id: number; name: string; district: string }[]> {
  const assigned = await all<{ id: number; name: string; district: string }>(
    'SELECT t.id, t.name, t.district FROM towns t JOIN user_towns ut ON ut.town_id = t.id WHERE ut.user_id = ? ORDER BY t.name', userId);
  return assigned.length ? assigned : all('SELECT id, name, district FROM towns ORDER BY name');
}
