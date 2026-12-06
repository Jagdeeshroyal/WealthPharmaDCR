# WealthPharma DCR — Developer Guide

Dec 6, 2026 · Source: https://claude.ai/artifact/5ysVvLQ1XHRoHL2CX8QyWu

## Overview

Wealth Pharma DCR is a single Next.js 15 app running as one Cloudflare Worker, backed by one Cloudflare D1 (SQLite) database. Field staff file a Daily Call Record (DCR) of doctor visits; managers review, approve and correct their team's records.

What the app covers:

- **DCR** — daily doctor visits per territory, with travel km and joint work with superiors.
- **Reports** — last 3 months of DCRs for self and everyone below in the hierarchy.
- **Leave** — apply, approve or reject, with Sick / Earned Leave quotas.
- **Holidays** — company holiday calendar kept by admins.
- **Team** — add users, set position, manager, territories, base town; unblock, reset password, mark left.
- **Manage** — doctors (with Excel upload/export and approval), territories and sub-territories, travel routes.
- **Compliance** — a daily cron emails reminders after 7 days without a DCR and blocks DCR access at 14 days.

There is no separate backend service. Pages are React Server Components that query D1 directly; every write goes through a Server Action in `app/actions.ts`.

## Tech stack

| Layer | Technology | Version | Where configured |
| --- | --- | --- | --- |
| Language | TypeScript | 5.8 | `tsconfig.json` |
| Web framework | Next.js (App Router, Server Components, Server Actions) | ^15.5 | `next.config.ts` |
| UI library | React / React DOM | ^19.1 | `package.json` |
| Styling | Plain CSS, no framework | — | `app/theme.css`, `app/app.css` |
| Hosting runtime | Cloudflare Workers | compat date 2026-11-01, `nodejs_compat` | `wrangler.jsonc` |
| Next.js → Workers adapter | OpenNext for Cloudflare (`@opennextjs/cloudflare`) | ^1.20 | `open-next.config.ts`, `worker.ts` |
| Database | Cloudflare D1 (SQLite), binding `DB` | — | `wrangler.jsonc` → `d1_databases` |
| Static assets | Workers Assets, binding `ASSETS` | — | `wrangler.jsonc` → `assets` |
| Scheduled jobs | Workers Cron Trigger `30 3 * * *` (09:00 IST) | — | `wrangler.jsonc` → `triggers`, `worker.ts` |
| Email | Gmail SMTP (`smtp.gmail.com:465`) via `worker-mailer` | — | `lib/mail.ts`, secrets `GMAIL_USER`, `GMAIL_APP_PASSWORD` |
| Password hashing | PBKDF2-SHA256, 100,000 iterations, Web Crypto | — | `lib/password.ts` |
| Sessions | DB-backed tokens in the `sessions` table, httpOnly cookie `dcr_session` | — | `lib/auth.ts` |
| Excel import/export | Hand-written XLSX reader and writer, no library | — | `lib/readXlsx.ts`, `lib/xlsx.ts` |
| CLI / tooling | Wrangler | ^4.169 | `package.json` scripts |

The only runtime dependencies are `next`, `react`, `react-dom`, `@opennextjs/cloudflare` and `server-only`. Everything else (Excel, email, auth, dates) is written in `lib/`.

## Repository layout

All business logic lives in two places: `app/actions.ts` (every write) and `lib/` (shared rules and queries). Pages under `app/(app)/` read data and render; the `*.tsx` files next to them are client components for forms and buttons.

```
WealthPharmaDCR/
├─ app/
│  ├─ layout.tsx            Root HTML shell, loads theme.css + app.css
│  ├─ page.tsx              "/" → redirects to the user's home (/dcr or /reports)
│  ├─ actions.ts            ALL Server Actions (auth, DCR, km, doctors, towns, leave, team, holidays)
│  ├─ theme.css, app.css    Design tokens + component styles
│  ├─ DateInput.tsx         Shared DD/MM/YYYY date picker
│  ├─ PasswordInput.tsx     Password field with show/hide
│  ├─ login/                Login page + LoginForm
│  ├─ api/cron/route.ts     POST endpoint for the daily compliance job
│  └─ (app)/                Signed-in area (route group, no URL segment)
│     ├─ layout.tsx         Header, tabs, profile menu, notifications; requires login
│     ├─ Tabs.tsx, ProfileMenu.tsx, Notifications.tsx, SavedModal.tsx, TableLabels.tsx
│     ├─ useSubmit.ts, useDraft.tsx   Client hooks: call an action / keep unsaved form drafts
│     ├─ dcr/               DCR form (file, review joint draft, edit unlocked)
│     ├─ reports/           3-month DCR report + manager corrections
│     ├─ leave/             Apply / approve leave, balances
│     ├─ holidays/          Holiday calendar (admin edits)
│     ├─ team/              Team members and every per-user admin control
│     ├─ profile/           My Profile + change password
│     └─ manage/            Doctors (+ Excel), Territories, Routes
├─ lib/                     Server-side modules (see Components)
├─ migrations/0001–0018     SQL schema history, applied in order
├─ scripts/                 gen-migrations, hash-password, seed-demo
├─ worker.ts                Cloudflare Worker entry: OpenNext fetch + cron
├─ wrangler.jsonc           Cloudflare config: D1, cron, vars
├─ next.config.ts, open-next.config.ts, tsconfig.json
├─ cloudflare-env.d.ts      Generated binding types (npm run cf-typegen)
└─ secrets.d.ts             Types for secrets not in wrangler.jsonc
```

Generated, not edited by hand: `lib/migrations.generated.ts`, `cloudflare-env.d.ts`, `.open-next/`, `.next/`, `.wrangler/`.

## Configuration

Runtime settings come from Worker vars and secrets in production, and from `.env.local` in local dev. `lib/db.ts → setting()` reads the Worker env first, then `process.env`.

### Environment variables and secrets

| Name | Kind | Prod location | Local location | Used by | Purpose |
| --- | --- | --- | --- | --- | --- |
| `APP_TZ` | var | `wrangler.jsonc` → `vars` | `.env.local` | `lib/dates.ts` | Business time zone, default `Asia/Kolkata`. Drives "today", the 3 PM DCR opening, timestamps |
| `APP_URL` | var | `wrangler.jsonc` → `vars` | `.env.local` | `lib/mail.ts`, `worker.ts` | Base URL in email links; cron calls `${APP_URL}/api/cron` |
| `GMAIL_USER` | secret | `npx wrangler secret put GMAIL_USER` | — | `lib/mail.ts` | Gmail address emails are sent from (same account as the HR portal) |
| `GMAIL_APP_PASSWORD` | secret | `npx wrangler secret put GMAIL_APP_PASSWORD` | — | `lib/mail.ts` | Google App Password. Unset = emails only logged |
| `CRON_SECRET` | secret | `npx wrangler secret put CRON_SECRET` | `.env.local` | `worker.ts`, `app/api/cron/route.ts` | Shared secret in the `x-cron-secret` header |

After adding a var to `wrangler.jsonc`, run `npm run cf-typegen` to refresh `cloudflare-env.d.ts`. New secrets also need a line in `secrets.d.ts` and in the `Setting` type in `lib/db.ts`.

### Cloudflare (`wrangler.jsonc`)

| Key | Value | Meaning |
| --- | --- | --- |
| `name` | `wealthpharma-dcr` | Worker name; also the self-reference service binding |
| `main` | `worker.ts` | Entry point |
| `compatibility_flags` | `nodejs_compat`, `global_fetch_strictly_public` | Node APIs for Next.js |
| `assets` | `.open-next/assets`, binding `ASSETS` | Static files built by OpenNext |
| `d1_databases` | binding `DB`, name `wealth-pharma-dcr`, `migrations_dir: migrations` | No `database_id`: created on first deploy |
| `triggers.crons` | `30 3 * * *` | 03:30 UTC = 09:00 IST daily compliance job |

### Business rules in code (`lib/constants.ts` and others)

| Constant | Value | File | Effect |
| --- | --- | --- | --- |
| `MIN_DOCTORS` | 6 | `lib/constants.ts` | Minimum doctor rows per DCR |
| `DCR_BACKDATE_DAYS` | 7 | `lib/constants.ts` | How far back a DCR can be filed |
| `DCR_OPEN_HOUR` | 15 | `lib/constants.ts` | Today's DCR opens at 3:00 PM business time |
| `REPORT_MONTHS` | 3 | `lib/constants.ts` | Reports window |
| `LEAVE_TYPES` | Casual, Sick, Earned, Unpaid, Other | `lib/constants.ts` | Leave dropdown |
| `LEAVE_QUOTA` | Sick 6, Earned 10 per year | `lib/constants.ts` | Pro-rated for joiners; others unlimited |
| `MANDATORY_HOLIDAYS` | 10 | `lib/constants.ts` | Minimum holidays an admin must declare per year |
| `DESIGNATIONS` | CEO … SE, levels 7–1 | `lib/constants.ts` | The hierarchy (see Org hierarchy) |
| `DCR_MAX_LEVEL` | 5 (ZSM) | `lib/constants.ts` | Highest level that files DCRs |
| `REMIND_AFTER_DAYS` / `BLOCK_AFTER_DAYS` | 7 / 14 | `lib/compliance.ts` | Reminder email / DCR block thresholds |
| `MAX_KM` | 2000 | `app/actions.ts` | Upper limit for a km claim or route |
| `MAX_UPLOAD_ROWS` | 500 | `lib/doctorRules.ts` | Doctors per Excel upload |
| `IDLE_MS` | 30 min | `lib/auth.ts` | Session idle timeout (sliding) |
| `ITERATIONS` | 100,000 | `lib/password.ts` | PBKDF2 rounds (Workers maximum) |

## Data model

One D1 (SQLite) database, 17 tables, defined only by `migrations/0001–0018`. Dates are `YYYY-MM-DD` text; timestamps are `YYYY-MM-DD HH:MM:SS` text in business time (`nowStamp()`), except `sessions.expires_at` which is ISO UTC.

### Tables

| Table | Holds | Key columns | Added in |
| --- | --- | --- | --- |
| `users` | Every login, staff and admin | `username` (unique, login), `email` (notifications only), `password_hash`, `role` EMPLOYEE/MANAGER, `designation`, `is_admin`, `title`, `manager_id` → users, `active`, `joining_date`, `base_town_id` → towns, `dcr_blocked`, `blocked_at`, `unblocked_at`, `last_reminder_date` | 0001, 0007–0011, 0016 |
| `sessions` | Login sessions | `token` (PK), `user_id`, `expires_at` | 0001 |
| `towns` | Territories and sub-territories | `name`, `district`, `state`, `pincode`, `distance_km` (one way from base), `parent_town_id` (NULL = main territory) | 0001, 0015 |
| `user_towns` | Territories assigned to a user | `user_id`, `town_id`. No rows = user sees all territories | 0001 |
| `doctors` | Doctor master | `name` (no "Dr."), `specialization`, `medical_shop_name`, `medical_shop_number`, `town_id`, `address`, `mobile`, `dob`, `anniversary`, `players`, `support_value`, `visits`, `status` PENDING/APPROVED/REJECTED, `created_by`, `approved_by`, `upload_id`, `deleted_at` (soft delete) | 0001, 0003–0005, 0012 |
| `doctor_uploads` | One Excel upload = one approval request | `file_name`, `doctor_count`, `status`, `created_by`, `decided_by` | 0005 |
| `doctor_edits` | Employee change requests to approved doctors | `doctor_id`, `data` (JSON of the cleaned doctor), `status` | 0006 |
| `dcr` | One DCR per user per day | `user_id`, `report_date` (unique together), `town_id`, `status` SUBMITTED/DRAFT, `joint_from` (who filed the joint copy), `route_key`, `travel_km`, `km_status` AUTO/PENDING/APPROVED, `km_decided_by` | 0001, 0013, 0015 |
| `dcr_entries` | Doctor rows of a DCR | `dcr_id`, `doctor_id`, `confirmed_sale` (shown as "Business"), `reason`; `targeted_sale` kept but always 0 | 0001 |
| `dcr_sub_territories` | Sub-territories also covered that day | `dcr_id`, `town_id` | 0015 |
| `dcr_corrections` | Superior's UNLOCK or DELETE of a day's DCR | `user_id`, `report_date`, `action`, `reason`, `by_id`, `done_at` (NULL = open) | 0018 |
| `route_distances` | Known round-trip km per route | `route_key` (PK, `'<territory>\|<sorted sub ids>'`), `territory_id`, `round_trip_km`, `approved_by` | 0015 |
| `leaves` | Leave plans | `user_id`, `from_date`, `to_date`, `leave_type`, `reason`, `status`, `decided_by`, `decision_note` | 0001 |
| `holidays` | Company holidays | `holiday_date` (unique), `name` | 0008 |
| `notifications` | In-app notices | `user_id`, `message`, `read_at` (NULL = unread) | 0014 |
| `unblock_log` | Audit of DCR unblocks | `user_id`, `manager_id`, `reason` | 0001 |
| `email_log` | Every email attempt | `to_addr`, `cc_addr`, `subject`, `body`, `status` SENT/FAILED/LOGGED, `error` | 0001 |
| `d1_migrations` | Applied migration names | `name` | wrangler / `lib/db.ts` |

### Rules the schema relies on

- **Doctors are never hard-deleted.** Past DCRs reference them; every query filters `deleted_at IS NULL`.
- **A user with no `user_towns` rows sees every main territory** (`townsForUser` in `lib/db.ts`).
- **Sub-territories are one level deep.** A town with `parent_town_id` set cannot itself have children (enforced in `addTown`).
- **Only `status = 'SUBMITTED'` DCRs count** in reports and compliance. `DRAFT` rows are joint-work copies waiting for a manager's review.
- **Leavers are deactivated, not deleted** (`users.active = 0`); their records stay.

### Migrations

The database applies migrations itself. `scripts/gen-migrations.mjs` runs before `dev` and `build`, strips `--` comments, splits each `.sql` file on `;`, and writes `lib/migrations.generated.ts`. On the first query in each Worker isolate, `lib/db.ts → migrate()` applies any file not yet listed in `d1_migrations`, each as one atomic batch. The same tracking table is used by `wrangler d1 migrations apply`, so the CLI and the Worker agree.

To change the schema: add `migrations/0019_<name>.sql`, never edit an applied file. `0002` seeds the first admin; `0010` sets the `WPASYSADMIN` login hash; `0011` and `0017` move users between hierarchy versions.

## Org hierarchy, roles and access

Access is decided by three fields on `users`: `designation` (the level), `role` (derived: L2 and above = `MANAGER`, L1 = `EMPLOYEE`) and `is_admin`. The levels are defined once in `lib/constants.ts → DESIGNATIONS`; the access helpers sit next to them.

```mermaid
flowchart TD
  CEO["L7 · CEO — Director & CEO"] --> MD["L6 · MD — Managing Director"]
  MD --> ZSM["L5 · ZSM — Zonal Sales Manager"]
  ZSM --> SM["L4 · SM — Sales Manager"]
  SM --> RSM["L3 · RSM — Regional Sales Manager"]
  RSM --> DSM["L2 · DSM — District Sales Manager"]
  DSM --> SSE["L1 · SSE — Senior Sales Executive"]
  DSM --> SE["L1 · SE — Sales Executive"]
```

Each user has one `manager_id`. A manager sees everyone below them in the tree, found by a recursive query (`subordinateIds` in `lib/db.ts`). The system admin (`WPASYSADMIN`: `is_admin = 1`, `designation` NULL) sees everyone.

### Helpers that decide access

| Helper | File | Rule |
| --- | --- | --- |
| `levelOf(u)` | `lib/constants.ts` | Level from designation; system admin = 99, none = 0 |
| `filesDcr(u)` | `lib/constants.ts` | level ≤ 5 (`DCR_MAX_LEVEL`). Hides the DCR tab and skips compliance otherwise |
| `managesTerritories(u)` | `lib/constants.ts` | level ≥ 2 or any admin |
| `selfApprovesKm(u)` | `lib/constants.ts` | level ≥ 5: ZSM's new-route km is approved on submit |
| `homePath(u)` | `lib/constants.ts` | `/dcr` for DCR filers, else `/reports` |
| `roleLabel(u)` | `lib/constants.ts` | Designation label, else admin `title`, else Manager/Employee |
| `requireUser / requireManager / requireTerritoryManager / requireAdmin` | `lib/auth.ts` | Page and action guards; redirect when not allowed |
| `subordinateIds / isSubordinate` | `lib/db.ts` | Who a manager may see and act on |
| `jointDesignations / jointManagers` | `lib/db.ts` | Joint-work options: every level above the user up to ZSM, nearest active person of each |

### Who can do what

| Capability | L1 (SE, SSE) | L2–L5 (DSM … ZSM) | L6–L7 (MD, CEO) | System admin |
| --- | --- | --- | --- | --- |
| File DCR | Yes | Yes | No | No |
| Reports | Own | Own + team | Team | Everyone |
| Apply leave | Yes | Yes | Yes | Yes |
| Approve leave, doctors, uploads, doctor edits, km claims | No | Team | Team | Everyone |
| Unlock / delete a team DCR | No | Team | Team | Everyone |
| Team tab: add user, position, base, territories, joining date, unblock, mark left | No | Team, roles below own level | Team | Everyone |
| Add doctor | Pending approval | Approved at once | Approved at once | Approved at once |
| Territories and Routes | No | Yes | Yes | Yes |
| Edit holidays, reset passwords, grant admin | No | Only if `is_admin` | Yes (`is_admin` set by migration 0011) | Yes |

When someone leaves, **Mark left** sets `active = 0`, ends their sessions and moves their direct reports to the leaver's manager. A vacant level is skipped the same way: people report to the next filled level above.

## Components and features

Every feature follows one pattern: a Server Component `page.tsx` checks access and reads D1; small client components render forms and call a Server Action from `app/actions.ts` through `useSubmit`; the action re-checks access and every rule, writes in one D1 batch, sends email, and calls `revalidatePath`. Client-side checks only give early feedback; the server is the source of truth.

### App shell (`app/(app)/layout.tsx`)

- Requires login (`requireUser`), runs `evaluateUser` so a 14-day gap blocks DCR on any page load, and loads unread `notifications`.
- **Header:** logo (`public/wealth-pharma-logo.png`), `ManageLink` (⚙ Manage), `ProfileMenu` (initials avatar → View profile, Log out).
- **`Tabs.tsx`:** DCR (only if `filesDcr`; shown locked 🔒 when blocked), Reports / My Reports, Leave Plan, Holidays, Team (managers only). `ManageTabs`: Doctors, plus Territories and Routes when `managesTerritories`.
- **`Notifications.tsx`:** unread notices at the top of every page; OK calls `dismissNotification`.
- **`DraftScope` + `useDraft.tsx`:** keeps unsaved form input in `localStorage` under `draft:<userId>:<form>`, so it survives a tab switch, reload or session timeout. Used by DCR, Routes and other forms; passwords are never stored.
- **`TableLabels.tsx`:** copies header text onto cells as `data-label` so tables stack into cards on mobile.
- **`useSubmit.ts`:** runs an action, tracks pending/error, shows `SavedModal`, then `router.refresh()`.
- **Shared inputs:** `app/DateInput.tsx` (typeable DD/MM/YYYY with calendar, stores YYYY-MM-DD), `app/PasswordInput.tsx`.

### Login and sessions (`app/login`, `lib/auth.ts`, `lib/password.ts`)

- Sign-in by `username` (case-insensitive) and password. `login` action verifies the PBKDF2 hash and creates a session row plus the `dcr_session` cookie (httpOnly, sameSite lax, secure in production).
- **Idle timeout 30 minutes**, sliding: each request extends `expires_at`, written at most once a minute.
- Changing your password signs out every other device. Reset password (admin) and Mark left delete all of that user's sessions.
- **Dev shortcut:** under `next dev` only, an empty password logs in as any active user (`app/actions.ts → login`).
- `/` redirects to `/dcr` for DCR filers, else `/reports`.

### DCR (`app/(app)/dcr/page.tsx`, `DcrForm.tsx`, action `submitDcr`)

The page has three modes, chosen by query string: new DCR, `?review=<id>` (a joint draft filed for you) and `?edit=<id>` (your DCR a superior unlocked). `?date=<day>` opens a day whose DCR was deleted. Above the form it lists unlocked DCRs, deleted days to re-file and joint drafts waiting for review.

Rules enforced in `submitDcr` (and mirrored in the form):

| Rule | Where the value lives |
| --- | --- |
| Only L1–L5 file DCRs; blocked users cannot | `filesDcr`, `evaluateUser` |
| Base (headquarters) town must be set | `users.base_town_id`, set on Team page |
| Date: not in the future; today only from 3:00 PM; back to 7 days; once per date | `DCR_OPEN_HOUR`, `DCR_BACKDATE_DAYS` |
| Not on Sunday, a company holiday or approved leave | `lib/dates.ts → isSunday`, `lib/vacation.ts` |
| Territory must be one of the user's (or any, if none assigned) | `townsForUser` |
| Sub-territories must belong to that territory | `towns.parent_town_id` |
| At least 6 doctors, each approved, from the territory or ticked sub-territories, no repeats | `MIN_DOCTORS` |
| Each row has Business (₹) ≥ 0; Reason optional | `dcr_entries.confirmed_sale` |
| A deleted day can be re-filed even past the 7-day window | open `dcr_corrections` DELETE row |

**Travel km** (`travelFor` in `app/actions.ts`, `lib/routes.ts`). The route key is `'<territory id>|<sorted sub-territory ids>'`. Base town alone = 0 km. A saved route = its km. Territory alone with no saved route = 2 × `towns.distance_km`. Any other combination: the user enters km (1–2000), stored as `km_status = PENDING`, and their manager is notified. A ZSM's claim is approved at once and saved as a route.

**Joint work.** The form shows a checkbox for each level above the user up to ZSM, filled by the nearest active person in their chain. Ticking one creates a `DRAFT` copy of the DCR for that manager, who gets an email. The manager opens it from their DCR tab, can change rows, then submits (it becomes their own SUBMITTED DCR) or rejects it (deleted, filer emailed). If the manager changed anything, the filer gets a notification listing the changes; the filer's own DCR is never changed. Reports count joint calls once.

**Corrections** (`reports/DcrCorrection.tsx`, actions `unlockDcr`, `deleteDcr`). From Reports, any superior can UNLOCK a team member's submitted DCR (the owner edits and saves; it locks again) or DELETE it (the owner files the day again; pending joint drafts from it go too). Both need a reason of 5+ characters, are logged in `dcr_corrections`, and notify and email the owner.

### Reports (`app/(app)/reports/page.tsx`)

- Last 3 months only (`REPORT_MONTHS`). Filters: employee (managers), from, to. Plain GET form, so filters live in the URL.
- Shows SUBMITTED DCRs of the user and everyone below, plus "On vacation" rows for holidays and approved leave.
- Totals: DCRs, vacation days, doctor calls, confirmed sale, travel km. A manager's joint copy is not double-counted when the employee's DCR is also listed.
- Each DCR expands to its doctor rows; badges show joint work, review pending, km pending and unlocked.

### Leave (`app/(app)/leave`, `lib/leaveBalance.ts`)

- Types: Casual, Sick, Earned, Other. Sick 6 and Earned 10 days per calendar year; others unlimited.
- Joiners get a pro-rated quota: months left in the year, counting the joining month if they joined on or before the 15th, rounded to half a day. Pending leave counts as used.
- Checks: valid dates, no overlap with a non-rejected leave, not before joining date, enough balance in every year touched.
- Apply emails the manager (CC employee). The manager approves or rejects with a note (`LeaveDecision.tsx`), which emails the employee. Managers see team requests that are pending or ended in the last 30 days.
- Approved leave days block DCR for those dates and count as activity for compliance.
- **Unpaid Leave** (`UNPAID_LEAVE`) is loss of pay: no quota, but `unpaidLeaveDays` tracks approved and pending days per year. Shown on the leave page, the Team table, and Reports (own badge and stat); the emails mark it as loss of pay.

### Holidays (`app/(app)/holidays`)

- Everyone sees the list for last, this and next year. Admins (`is_admin`) add and delete holidays and see a warning until 10 are declared (`MANDATORY_HOLIDAYS`).
- Holidays block DCR, count as activity, and show as vacation in Reports.

### Team (`app/(app)/team`, managers only)

| Control | Component | Action | Notes |
| --- | --- | --- | --- |
| Travel km to approve | `ApproveKm.tsx` | `approveTravelKm` | Manager may correct the km; route is saved for next time |
| Add team member | `AddUserForm.tsx` | `addUser` | Role must be below your level; reports-to must be you or your team and above the new role; base town required; only admins can grant admin |
| Change role / reports-to | `PositionEdit.tsx` | `updatePosition` | Promotion or transfer; history stays with the person |
| Base town | `BaseEdit.tsx` | `setUserBase` | Required before DCR |
| Joining date | `JoiningDate.tsx` | `setJoiningDate` | Drives leave pro-rating |
| Territories | `AssignTowns.tsx` | `setUserTowns` | Empty = all territories |
| Unblock | `UnblockButton.tsx` | `unblockUser` | Reason 5+ chars; logged in `unblock_log`; 7/14-day count restarts |
| Reset password | `ResetPasswordButton.tsx` | `resetPassword` | Admins only |
| Mark left | `MarkLeftButton.tsx` | `markLeft` | Deactivates; direct reports move up |

The table also shows each member's leave balance, last activity, days missing and DCR status (OK, OVERDUE at 7+, BLOCKED). Role and manager dropdowns are filtered by `team/hierarchy.ts → managersFor`.

### Manage → Doctors (`app/(app)/manage/doctors`, `lib/doctors.ts`, `lib/doctorRules.ts`)

- **Add** (`DoctorForm.tsx` → `addDoctor`): managers' doctors are approved at once; employees' are PENDING and the manager is emailed.
- **Validation** (`checkDoctor`, shared by browser and server): name, speciality, medical shop and territory required; DOB and marriage date not in the future, marriage after birth; mobile pattern; support value ≥ 0; visits whole number. A typed "Dr." prefix is stripped; the UI always adds "Dr. ".
- **Duplicates:** same name + shop + territory (case and spaces ignored) among non-rejected, non-deleted doctors.
- **Edit** (`EditDoctor.tsx` → `updateDoctor`): managers edit directly. An employee's change to an approved doctor becomes a `doctor_edits` request; the manager sees a field-by-field diff and approves or rejects (`decideDoctorEdit`).
- **Delete** (`DeleteDoctor.tsx` → `deleteDoctor`): soft delete; open change requests are rejected.
- **Excel upload** (`DoctorUpload.tsx`, `UploadTable.tsx`, `lib/readXlsx.ts` → `uploadDoctors`): the file is parsed in the browser, headers matched by name (several spellings accepted), each row validated and previewed, existing doctors marked. Max 500 rows. The server re-validates everything; nothing is saved if any row fails. An employee's upload is one approval request (`UploadReview.tsx` → `decideUpload`).
- **Excel export and template:** `GET /manage/doctors/export?town=&q=` and `GET /manage/doctors/template`, built by `lib/xlsx.ts`. Columns come from `DOCTOR_COLUMNS`, so an export can be re-uploaded.

### Manage → Territories and Routes (DSM and above, admins)

- **Territories** (`TownForm.tsx`, `EditTown.tsx` → `addTown`): name, district, state, 6-digit pincode, distance in km from base (one way), optional parent. A sub-territory is one level under a main territory. Unique on name + pincode.
- **Routes** (`Routes.tsx` → `saveRoute`, `deleteRoute`): pre-enter round-trip km for a territory plus a set of its sub-territories. Changing a route does not change already-submitted DCRs.

### Profile (`app/(app)/profile`)

Shows name, username, email, role, reports-to and joining date. Change password needs the current one; new one 8+ characters and different.

### Compliance job (`lib/compliance.ts`, `app/api/cron/route.ts`)

- **Last activity** = latest of: submitted DCR, approved leave day up to today, holiday up to today, last Sunday, unblock date, account creation.
- **7+ days** since last activity: one reminder email per day (`last_reminder_date`).
- **14+ days:** `dcr_blocked = 1`, email to the user with the manager in CC. Only users with a manager and who file DCRs are checked.
- Runs daily at 09:00 IST and also on every signed-in page load (`evaluateUser` in the layout), so blocking is immediate.

### Email (`lib/mail.ts`)

`sendMail` sends through Gmail SMTP and records every attempt in `email_log` (SENT, FAILED or LOGGED). Without `GMAIL_USER`/`GMAIL_APP_PASSWORD` it only logs; SMTP needs Cloudflare sockets, so `next dev` can't send real mail. It never throws, so a mail failure never undoes a save. Emails are plain text and link back using `APP_URL`.

### `lib/` modules at a glance

| File | Responsibility |
| --- | --- |
| `auth.ts` | Sessions, cookie, idle timeout, `require*` guards |
| `db.ts` | D1 access (`all`, `first`, `run`, `batch`, `stmt`), auto-migration, `User` type, hierarchy queries, `townsForUser`, `setting()` |
| `constants.ts` | All tunable rules and the hierarchy |
| `dates.ts` | Business-time-zone dates; helpers `ymd`, `nowStamp`, `hourNow`, `addDays`, `isSunday`, `fmtDate`, `toDmy` |
| `compliance.ts` | Last activity, reminders, blocking, daily job |
| `vacation.ts` | Holiday and approved-leave days per user |
| `leaveBalance.ts` | Quotas, pro-rating, balances |
| `routes.ts` | Route key and `KmStatus` type |
| `doctorRules.ts` | Doctor validation and duplicate key (browser + server) |
| `doctors.ts` | Doctor queries and Excel columns |
| `mail.ts` | Resend client and email log |
| `password.ts` | PBKDF2 hash/verify, random tokens |
| `xlsx.ts` / `readXlsx.ts` | Excel writer (server) / reader (browser) |
| `migrations.generated.ts` | Generated; do not edit |

## Backend and API

The backend is the Next.js server running inside the Worker. There is no REST API for the UI: forms call Server Actions directly, and only three HTTP routes exist outside pages.

```mermaid
flowchart LR
  B["Browser"] -->|HTTPS| W["Cloudflare Worker<br/>worker.ts → OpenNext / Next.js 15"]
  C["Cron trigger<br/>30 3 * * *"] -->|POST /api/cron| W
  W -->|lib/db.ts| D[("Cloudflare D1<br/>SQLite")]
  W -->|lib/mail.ts| R["Resend email"]
```

A request reaches `worker.ts`, which hands it to the OpenNext-built Next.js handler. Pages read D1 through `lib/db.ts`; actions write through the same module. The cron trigger calls the same handler with a `POST /api/cron`.

### HTTP routes

| Method + path | File | Auth | Returns |
| --- | --- | --- | --- |
| `POST /api/cron` | `app/api/cron/route.ts` | Header `x-cron-secret` = `CRON_SECRET`, else 403 | JSON `{date, reminded, blocked}` |
| `GET /manage/doctors/export?town=&q=` | `app/(app)/manage/doctors/export/route.ts` | Signed in | `.xlsx` of approved doctors |
| `GET /manage/doctors/template` | `app/(app)/manage/doctors/template/route.ts` | Signed in | Empty `.xlsx` upload template |

### Server Actions (`app/actions.ts`)

Every action returns `Result` = `{ ok: true, message? }` or `{ ok: false, error }`. Guards: **User** = `requireUser`, **Mgr** = `requireManager` plus `isSubordinate` for the target, **Terr** = `requireTerritoryManager`, **Admin** = `requireAdmin`.

| Area | Action | Guard | What it does | Emails / notifies |
| --- | --- | --- | --- | --- |
| Auth | `login` | — | Verify password, create session | — |
| Auth | `logout` | — | Delete session and cookie | — |
| Auth | `changePassword` | User | Verify current, set new, end other sessions | — |
| DCR | `submitDcr` | User | New DCR, joint-draft review, or unlocked edit; km; joint drafts; closes corrections | Joint managers (email); manager for km claim, filer for joint changes, superior for corrections (notification) |
| DCR | `rejectJointDcr` | User (draft owner) | Drop a joint draft | Filer (email + notification) |
| DCR | `unlockDcr` | Mgr | Open an UNLOCK correction | Owner (email + notification) |
| DCR | `deleteDcr` | Mgr | Delete DCR + its pending joint drafts, open a DELETE correction | Owner (email + notification) |
| DCR | `dismissNotification` | User | Mark a notice read | — |
| Km | `approveTravelKm` | Mgr | Approve or correct claimed km, save route | Employee if km changed |
| Km | `saveRoute` / `deleteRoute` | Terr | Add, update or delete a route | — |
| Doctors | `addDoctor` | User | Add (approved for managers, else pending) | Manager if pending |
| Doctors | `updateDoctor` | User | Edit, or create a change request | Manager for a request |
| Doctors | `decideDoctor` / `decideDoctorEdit` / `decideUpload` | Mgr | Approve or reject a doctor, change or upload | — |
| Doctors | `uploadDoctors` | User | Bulk add from Excel, all-or-nothing | Manager if pending |
| Doctors | `findExistingDoctors` | User | Duplicate keys for the upload preview | — |
| Doctors | `deleteDoctor` | User | Soft delete | — |
| Territories | `addTown` | Terr | Add or edit territory / sub-territory | — |
| Leave | `applyLeave` | User | Validate dates and balance, save | Manager |
| Leave | `decideLeave` | Mgr | Approve or reject with note | Employee |
| Team | `addUser` | Mgr | Create user below own level | — |
| Team | `updatePosition` | Mgr | Change role and reports-to | — |
| Team | `markLeft` | Mgr | Deactivate, move reports up | — |
| Team | `setUserBase` / `setJoiningDate` / `setUserTowns` | Mgr | Per-user settings | — |
| Team | `unblockUser` | Mgr | Clear DCR block, log reason | Employee |
| Team | `resetPassword` | Admin | Set password, end sessions | — |
| Holidays | `addHoliday` / `deleteHoliday` | Admin | Maintain calendar | — |

### Conventions to keep

- **Re-check on the server.** Never trust client values; validate and authorize inside the action.
- **One batch per save.** Use `batch([...stmt()])` for multi-row writes; D1 runs a batch as one transaction.
- **Parameterized SQL only.** Use `?` placeholders and `inList(n)` for `IN (...)`; never build SQL from user input.
- **Dates via `lib/dates.ts`.** Workers run in UTC; always use `ymd()` and `nowStamp()` for business dates.
- **Refresh after writes.** Call `revalidatePath` for every page that shows the changed data (pages are `force-dynamic`, no cache).

## Build, run and deploy

Local dev runs `next dev` against a local D1 stored in `.wrangler/state`; production is one `npm run deploy`. There is no automated test suite; `npm run typecheck` is the only check.

### Run locally

1. `npm install`
2. `cp .env.example .env.local` (sets `APP_TZ`, `APP_URL`, `CRON_SECRET`; emails are only logged locally)
3. `npm run db:migrate:local` — creates the tables and the admin in the local D1
4. `npm run db:seed:local` — optional demo data: 12 towns, 144 doctors, \~2 months of DCRs; users `ravi`, `suresh`, `anil`, password `Employee123`
5. `npm run dev` → http://localhost:3000. In dev, an empty password signs in as any user.
6. `npm run cron:local` — run the daily compliance job once against the dev server

Do not run `build` or `preview` while `dev` is running; they share `.next`.

### npm scripts

| Script | Does |
| --- | --- |
| `dev` | Regenerates migrations, then `next dev` with Cloudflare bindings (`initOpenNextCloudflareForDev` in `next.config.ts`) |
| `build` | Regenerates migrations, then `next build` |
| `typecheck` | `tsc --noEmit` |
| `preview` | OpenNext build and run in the local Workers runtime |
| `deploy` | OpenNext build and deploy to Cloudflare |
| `db:migrate:local` / `db:migrate:remote` | Apply `migrations/` with Wrangler |
| `db:seed:local` / `db:seed:remote` | Generate and apply demo data. Do not run remote on production |
| `cron:local` | POST `/api/cron` with the local secret |
| `cf-typegen` | Regenerate `cloudflare-env.d.ts` from `wrangler.jsonc` |

### Deploy to Cloudflare

1. `npx wrangler login`
2. First time only: `npx wrangler secret put CRON_SECRET` (any random string) and `npx wrangler secret put GMAIL_USER` / `GMAIL_APP_PASSWORD`
3. Set the real `APP_URL` in `wrangler.jsonc → vars` (links in emails use it).
4. `npm run deploy`

The first deploy creates the D1 database. The Worker applies any new migration on its first request after each deploy, so no separate migration step is needed. Use `npm run db:migrate:remote` only to apply them ahead of traffic.

### Accounts

- System admin: username `WPASYSADMIN`. Only its PBKDF2 hash is in `migrations/0010_admin_titles.sql`; the password is held by the admin.
- To create a hash by hand: `node scripts/hash-password.mjs <password>`.
- Production `email_log` shows every email sent or failed: `npx wrangler d1 execute DB --remote --command "SELECT * FROM email_log ORDER BY id DESC LIMIT 20"`.

## Change recipes

Most business rules are one constant in `lib/constants.ts`; schema changes are always a new migration file. Find the change below and edit the listed places.

| To change | Edit | Also check |
| --- | --- | --- |
| Minimum doctors per DCR | `MIN_DOCTORS` in `lib/constants.ts` | README rules text |
| Backdate window | `DCR_BACKDATE_DAYS` | — |
| Time today's DCR opens | `DCR_OPEN_HOUR` | Hard-coded "3:00 PM" text in `app/actions.ts → submitDcr` and `DcrForm.tsx` |
| Weekly off day | `isSunday` in `lib/dates.ts`; `lastSunday` in `lib/compliance.ts` | Messages that say "Sunday" |
| Reminder / block days | `REMIND_AFTER_DAYS`, `BLOCK_AFTER_DAYS` in `lib/compliance.ts` | Email text in the same file |
| Cron time | `triggers.crons` in `wrangler.jsonc` (UTC) | Comment there |
| Reports window | `REPORT_MONTHS` in `lib/constants.ts` and `threeMonthsAgo` in `lib/dates.ts` | Both must agree |
| Leave types or yearly quotas | `LEAVE_TYPES`, `LEAVE_QUOTA` | Pro-rating rule in `lib/leaveBalance.ts → entitlement` |
| Mandatory holidays count | `MANDATORY_HOLIDAYS` | — |
| Add, rename or re-level a designation | `DESIGNATIONS` in `lib/constants.ts` | A migration to move existing users (see `0017_new_hierarchy.sql`); `DCR_MAX_LEVEL`, `managesTerritories`, `roleFor` in `app/actions.ts` |
| Who files DCR / joint-work levels | `DCR_MAX_LEVEL`, `filesDcr`; `jointDesignations` in `lib/db.ts` | `selfApprovesKm` |
| Who manages territories | `managesTerritories` | `requireTerritoryManager` in `lib/auth.ts` |
| Session idle timeout | `IDLE_MS` in `lib/auth.ts` | — |
| Max km per claim | `MAX_KM` in `app/actions.ts` | `max="2000"` on the input in `DcrForm.tsx` |
| Doctor fields or validation | `lib/doctorRules.ts` (shared), migration for new columns | `DOCTOR_INSERT`/`DOCTOR_UPDATE` in `app/actions.ts`, `DocRow` and `DOCTOR_COLUMNS` in `lib/doctors.ts`, `HEADERS` in `DoctorUpload.tsx`, `DoctorForm.tsx`, export route, change diff in `manage/doctors/page.tsx` |
| Upload row limit | `MAX_UPLOAD_ROWS` in `lib/doctorRules.ts` | — |
| Email wording | The `sendMail` call in the relevant action or `lib/compliance.ts` | — |
| Email provider | `lib/mail.ts → sendMail` only | Secret name in `secrets.d.ts` and `Setting` in `lib/db.ts` |
| Time zone | `APP_TZ` in `wrangler.jsonc` and `.env.local` | Cron is UTC; adjust it too |
| Colours, fonts, spacing | `app/theme.css` (tokens), `app/app.css` (components) | — |
| Logo | `public/wealth-pharma-logo.png` | `alt` text in `app/(app)/layout.tsx`, `app/login/page.tsx` |
| App title | `metadata` in `app/layout.tsx` | — |

### Add a database column or table

1. Create `migrations/0019_<what>.sql` (next number). Use plain `ALTER TABLE` / `CREATE TABLE`; one statement per `;`. Comments must be on their own `--` lines.
2. Never edit a migration that has run in production.
3. Add the field to the TypeScript type that reads it (`User` in `lib/db.ts`, or the row interface in the page).
4. `npm run dev` regenerates `lib/migrations.generated.ts` and applies it locally on the next request.
5. Deploy. Production applies it on first request.

### Add a page or tab

1. Create `app/(app)/<name>/page.tsx` as a Server Component; start with `requireUser()` or a stricter guard.
2. Add the tab in `app/(app)/Tabs.tsx` (or `ManageTabs` for master data).
3. Put writes in a new exported function in `app/actions.ts` returning `Result`; call it from a client component with `useSubmit`.
4. Call `revalidatePath` for the new page in the action.

### Add a setting or secret

1. Var: add to `wrangler.jsonc → vars` and `.env.example`, run `npm run cf-typegen`. Secret: `npx wrangler secret put <NAME>` and add it to `secrets.d.ts`.
2. Add the name to the `Setting` type in `lib/db.ts` and read it with `await setting('<NAME>')`.

### Known gaps

- `README.md` still mentions "Targeted Sale"; the form now has only Business (stored in `confirmed_sale`), and `targeted_sale` is always 0.
- No automated tests; verify rule changes by hand with the demo seed and `npm run cron:local`.
