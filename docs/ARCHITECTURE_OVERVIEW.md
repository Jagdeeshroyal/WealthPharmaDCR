# WealthPharma DCR — Architecture Overview

A one-page, high-level view of how the app is built and how its parts fit together.
For every detail (tables, columns, actions, access rules, change recipes) see the
[Developer Guide](DEVELOPER_GUIDE.md).

## What it is

A web app for pharma field staff to file a **Daily Call Record (DCR)** of doctor visits, and for
managers up the sales hierarchy to review, approve and correct them. It also covers leave,
holidays, team management, doctor/territory masters and automatic compliance (reminders and blocking).

## The big picture

One Next.js app, deployed as **one Cloudflare Worker**, talking to **one D1 (SQLite) database**.
No separate backend service, no REST API layer, no ORM.

```mermaid
flowchart LR
  U["Browser<br/>(staff & managers)"] -->|HTTPS| W
  CR["Cloudflare Cron<br/>daily 09:00 IST"] -->|POST /api/cron| W
  subgraph W["Cloudflare Worker (worker.ts)"]
    N["Next.js 15 via OpenNext<br/>Server Components + Server Actions"]
    L["lib/<br/>business rules & queries"]
    N --> L
  end
  L -->|SQL| D[("Cloudflare D1<br/>SQLite · 17 tables")]
  L -->|HTTP API| R["Resend<br/>email"]
```

## Tech stack

| Layer | Choice |
| --- | --- |
| Language | TypeScript |
| Framework | Next.js 15 (App Router, React Server Components, Server Actions), React 19 |
| Styling | Plain CSS (`app/theme.css`, `app/app.css`), no UI framework |
| Hosting | Cloudflare Workers, adapted with OpenNext (`@opennextjs/cloudflare`) |
| Database | Cloudflare D1 (SQLite), raw parameterized SQL |
| Jobs | Workers Cron Trigger |
| Email | Resend HTTP API |
| Auth | Own implementation: PBKDF2 password hashes + DB-backed session cookie |
| Excel | Own XLSX reader/writer, no library |

Runtime dependencies are only `next`, `react`, `react-dom`, `@opennextjs/cloudflare`, `server-only`.

## How the layers are coupled

```mermaid
flowchart TB
  subgraph Client["Browser"]
    CC["Client components<br/>(*Form.tsx, buttons, hooks)"]
  end
  subgraph Server["Worker / Next.js server"]
    P["Pages<br/>app/(app)/**/page.tsx<br/>(read + render)"]
    A["Server Actions<br/>app/actions.ts<br/>(every write)"]
    API["Route handlers<br/>/api/cron, Excel export/template"]
    LIB["lib/<br/>db · auth · constants · dates · doctors<br/>compliance · leaveBalance · mail · xlsx"]
  end
  DB[("D1")]
  CC -- "form submit" --> A
  P -- "HTML (RSC)" --> CC
  P --> LIB
  A --> LIB
  API --> LIB
  LIB --> DB
```

- **Reads:** pages are Server Components that query D1 directly through `lib/db.ts` and render HTML. Pages are dynamic (no cache).
- **Writes:** client forms call a Server Action in `app/actions.ts`. The action re-checks the session and permissions, validates input, writes via `lib/db.ts` (multi-row writes in one batch = one transaction), then calls `revalidatePath` so pages show fresh data.
- **Shared rules** live in `lib/`: hierarchy levels and access helpers (`constants.ts`), sessions (`auth.ts`), business dates in IST (`dates.ts`), doctor validation (`doctorRules.ts`), leave quotas (`leaveBalance.ts`), compliance (`compliance.ts`), email (`mail.ts`).

### Request lifecycle (submitting a DCR)

```mermaid
sequenceDiagram
  participant B as Browser (DcrForm)
  participant W as Worker → Next.js
  participant A as submitDcr (app/actions.ts)
  participant D as D1
  B->>W: Server Action call (form data + session cookie)
  W->>A: invoke
  A->>D: load session → user (lib/auth.ts)
  A->>A: validate date, territory, doctors, km
  A->>D: batch insert/update dcr + dcr_entries
  A-->>B: result + revalidated page
```

## Data model (high level)

```mermaid
erDiagram
  users ||--o{ users : "manager_id"
  users ||--o{ sessions : has
  users ||--o{ user_towns : assigned
  towns ||--o{ user_towns : ""
  towns ||--o{ towns : "parent (sub-territory)"
  towns ||--o{ doctors : located
  users ||--o{ dcr : files
  dcr ||--o{ dcr_entries : contains
  doctors ||--o{ dcr_entries : visited
  dcr ||--o{ dcr_sub_territories : covers
  users ||--o{ leaves : applies
  users ||--o{ notifications : receives
  users ||--o{ dcr_corrections : "unlock / delete"
```

Schema is defined only by SQL files in `migrations/`. The Worker applies new migrations itself on its
first request after a deploy (`lib/db.ts → migrate()`).

## Users, hierarchy and access

```mermaid
flowchart LR
  CEO[L7 CEO] --> MD[L6 MD] --> ZSM[L5 ZSM] --> SM[L4 SM] --> RSM[L3 RSM] --> DSM[L2 DSM] --> SE["L1 Sr / Sales Exec"]
```

- Each user has one manager (`users.manager_id`); a manager sees everyone below them (recursive query).
- Levels come from `lib/constants.ts → DESIGNATIONS`; L2+ are managers. DCRs are filed up to L5.
- The system admin (`WPASYSADMIN`) sees everything.

## Background job

A daily Cron Trigger calls `POST /api/cron` (protected by `CRON_SECRET`). It checks DCR activity:
7+ days without a DCR → reminder email; 14 days → DCR access blocked until a manager unblocks.

## Build and deploy

```mermaid
flowchart LR
  S["migrations/*.sql"] -->|scripts/gen-migrations.mjs| G["lib/migrations.generated.ts"]
  G --> B["opennextjs-cloudflare build<br/>(next build → Worker bundle)"]
  B -->|opennextjs-cloudflare deploy| CF["Cloudflare Worker + D1"]
```

- Local: `npm run dev` (Next.js dev server with a local D1); `npm run preview` runs the real Worker build locally.
- Deploy: `npm run deploy`. Secrets: `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `CRON_SECRET`. Config: `wrangler.jsonc`.

## Where to look next

| I want to… | Go to |
| --- | --- |
| Understand a table or column | Developer Guide → Data model |
| Change who can see/do what | Developer Guide → Org hierarchy, roles and access |
| Find the action behind a button | Developer Guide → Server Actions |
| Add a column, page or setting | Developer Guide → Change recipes |
