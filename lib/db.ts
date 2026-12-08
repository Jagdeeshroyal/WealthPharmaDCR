import { getCloudflareContext } from '@opennextjs/cloudflare';
import { MIGRATIONS } from './migrations.generated';
import { DCR_MAX_LEVEL, DESIGNATIONS, designationOf, filesDcr } from './constants';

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
  /** Base (headquarters) territory: a DCR there alone has no travel km. */
  base_town_id: number | null;
  /** 1 while the password is one an admin set; the user must change it before using the app. */
  must_change_password: number;
}

type Param = string | number | null | ArrayBuffer;

export async function env(): Promise<CloudflareEnv> {
  return (await getCloudflareContext({ async: true })).env;
}

type Setting = 'APP_URL' | 'GMAIL_USER' | 'GMAIL_APP_PASSWORD' | 'CRON_SECRET';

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

/**
 * Joint-work designations for a user's DCR: every level above them, up to ZSM.
 * L1 (Sales Exec) → DSM, RSM, SM, ZSM · DSM → RSM, SM, ZSM · RSM → SM, ZSM · SM → ZSM · ZSM and above → none.
 */
export function jointDesignations(designation: string | null): string[] {
  const level = designationOf(designation)?.level;
  if (!level) return [];
  return DESIGNATIONS.filter((d) => d.level > level && d.level <= DCR_MAX_LEVEL).map((d) => d.key).reverse();
}
/** Nearest active person of each of those designations up the user's reporting chain (absent when that post isn't filled). */
export async function jointManagers(userId: number, keys: string[]): Promise<Record<string, { id: number; name: string }>> {
  if (!keys.length) return {};
  const rows = await all<{ id: number; name: string; designation: string; active: number; depth: number }>(`
    WITH RECURSIVE up(id, depth) AS (
      SELECT manager_id, 1 FROM users WHERE id = ?1 AND manager_id IS NOT NULL
      UNION SELECT u.manager_id, up.depth + 1 FROM users u JOIN up ON u.id = up.id WHERE u.manager_id IS NOT NULL AND up.depth < 20
    ) SELECT u.id, u.name, u.designation, u.active, up.depth FROM up JOIN users u ON u.id = up.id ORDER BY up.depth`, userId);
  const out: Record<string, { id: number; name: string }> = {};
  for (const r of rows) if (keys.includes(r.designation) && r.active && !out[r.designation]) out[r.designation] = { id: r.id, name: r.name };
  return out;
}

/**
 * Who approves a user's expenses and km claims: the nearest active person above them in sales (DSM to ZSM).
 * MD and CEO aren't part of sales, so with no one there (e.g. today's DSM, or a ZSM) the user does it themselves: null.
 */
export async function salesApprover(userId: number): Promise<number | null> {
  const keys = DESIGNATIONS.filter((d) => d.level >= 2 && d.level <= DCR_MAX_LEVEL).map((d) => d.key);
  const row = await first<{ id: number }>(`
    WITH RECURSIVE up(id, depth) AS (
      SELECT manager_id, 1 FROM users WHERE id = ?1 AND manager_id IS NOT NULL
      UNION SELECT u.manager_id, up.depth + 1 FROM users u JOIN up ON u.id = up.id WHERE u.manager_id IS NOT NULL AND up.depth < 20
    ) SELECT u.id FROM up JOIN users u ON u.id = up.id
      WHERE u.active = 1 AND u.designation IN (${inList(keys.length)}) ORDER BY up.depth LIMIT 1`, userId, ...keys);
  return row?.id ?? null;
}

/** DCR filers with no sales manager above them approve their own km claims and submit their own expenses. */
export async function selfApproves(u: { id: number; is_admin: number; designation?: string | null }): Promise<boolean> {
  return filesDcr(u) && (await salesApprover(u.id)) === null;
}

export function getUser(id: number): Promise<User | null> {
  return first<User>('SELECT * FROM users WHERE id = ?', id);
}

/** SQL expression for the territory names a DCR aliased `d` covered ('A, B'); `t` must be its primary town (d.town_id). */
export const DCR_TERRITORY_NAMES = `COALESCE((SELECT GROUP_CONCAT(x.name, ', ') FROM dcr_territories dt JOIN towns x ON x.id = dt.town_id WHERE dt.dcr_id = d.id), t.name)`;

/** Towns a user may report on: their assigned towns, or all towns when none are assigned. */
/** Main territories (not sub-territories) the user can pick in a DCR. */
export async function townsForUser(userId: number): Promise<{ id: number; name: string; district: string; distance_km: number }[]> {
  const assigned = await all<{ id: number; name: string; district: string; distance_km: number }>(
    'SELECT t.id, t.name, t.district, t.distance_km FROM towns t JOIN user_towns ut ON ut.town_id = t.id WHERE ut.user_id = ? AND t.parent_town_id IS NULL ORDER BY t.name', userId);
  return assigned.length ? assigned : all('SELECT id, name, district, distance_km FROM towns WHERE parent_town_id IS NULL ORDER BY name');
}
