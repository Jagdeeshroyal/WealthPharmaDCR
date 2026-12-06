# Wealth Pharma DCR

Daily Call Record (DCR), leave plans and manager approvals. Next.js 15 on Cloudflare Workers via [OpenNext](https://opennext.js.org/cloudflare), Cloudflare D1 database, Resend for email. UI uses `app/theme.css`.

## Run locally

```bash
npm install
cp .env.example .env.local
npm run db:migrate:local     # create tables + admin in the local D1 (.wrangler/state)
npm run db:seed:local        # optional demo data
npm run dev                  # http://localhost:3000
```

Logins:
- System admin: `WPASYSADMIN` (password held by the admin; not stored in the repo)
- Demo employees (password `Employee123`): `ravi` (regular), `suresh` (9 days overdue → reminder), `anil` (16 days → blocked).

Users sign in with a username; their email is used only for notifications. Admins can create other admins (Team → Add team member → Role: Admin).

Run the daily check manually: `npm run cron:local`. Without `GMAIL_USER`/`GMAIL_APP_PASSWORD`, emails are only logged (console + `email_log` table).

Don't run `npm run build`/`preview` while `npm run dev` is running — they share `.next`.

## Deploy to Cloudflare

```bash
npx wrangler login
npx wrangler secret put CRON_SECRET             # any random string
npx wrangler secret put GMAIL_USER              # Gmail address emails are sent from
npx wrangler secret put GMAIL_APP_PASSWORD      # Google App Password for that account
npm run deploy
```

The D1 database is created on the first deploy, and the worker creates the tables on its first request (`migrations/*.sql`, bundled by `scripts/gen-migrations.mjs`).

Set `APP_URL` in `wrangler.jsonc` → `vars`; links in emails use it. The daily job runs from the cron trigger in `wrangler.jsonc` (09:00 IST).

## Rules

- **DCR**: pick date (today or up to 7 days back, once per date) and one of the employee's territories; only approved doctors of that territory are listed; minimum 6 doctors; Targeted Sale and Confirmed Sale per row, Reason optional. Success shows the "Saved" popup.
- **Reports**: last 3 months. Managers see everyone reporting to them (directly or indirectly).
- **Leave**: emailed to the manager with the employee in CC; the manager approves/rejects (emailed back). Approved leave days count as activity for DCR compliance.
- **Team** (managers): add members, assign territories (an employee with no territories assigned sees all territories), unblock with a reason.
- **Manage → Doctors** (header link, kept out of the daily tabs): added by employees → pending until their manager approves; added by managers → approved immediately.
- **Manage → Territories**: managers only (territory, district, state, pincode, distance).
- **Compliance** (daily cron → `/api/cron`): 7+ days without a DCR → daily reminder email; 14 days → DCR tab blocked (employee + manager emailed). Only a manager can unblock; the count restarts from the unblock date.

## Developer guide

- High-level architecture: [docs/ARCHITECTURE_OVERVIEW.md](docs/ARCHITECTURE_OVERVIEW.md)
- Full details (data model, access rules, actions, change recipes): [docs/DEVELOPER_GUIDE.md](docs/DEVELOPER_GUIDE.md)
