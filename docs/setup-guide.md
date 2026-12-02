# Setup & Usage Guide

A step-by-step guide to running the CoverPin License Management Portal locally and finding your way around it. It covers the database, backend (API) and frontend (web), plus a guided walkthrough of the app.

For design details see [architecture.md](architecture.md). For the full reference see the [README](../README.md).

---

## 1. How the project fits together

```
Browser ──> Web app (Next.js, port 3000) ── sign in at /login
               │  calls REST API with  Authorization: Bearer <token>
               ▼
            API (NestJS, port 4000, prefix /api/v1)
               │  Prisma ORM
               ▼
            PostgreSQL (port 5432)
               ├── coverpin        ← your working database
               └── coverpin_test   ← wiped and recreated by integration tests
```

| Folder | What it is |
|---|---|
| `apps/api` | Backend: REST API, rules engine, dependency graph, scheduler, Prisma schema, migrations and seed |
| `apps/web` | Frontend: dashboard, project forms, checklist, schedule views |
| `packages/shared` | TypeScript types and the permit status rules, used by both apps |

The approach in one sentence: **permit requirements live in the database as rules → creating a store project evaluates those rules into a checklist → status updates feed a scheduler that calculates the earliest opening date from the dependency chain.**

---

## 2. Prerequisites

| Tool | Version | Check with |
|---|---|---|
| Node.js | 20 or newer | `node -v` |
| pnpm | 9 or newer | `pnpm -v` (if missing: `corepack enable`) |
| PostgreSQL | 14 or newer | `psql --version`. Alternatively, use Docker (below). |

---

## 3. Database setup

Choose **one** option.

### Option A: Docker (simplest)

```bash
docker compose up -d
```

This starts PostgreSQL 16 on port 5432 with user/password `coverpin` / `coverpin`. It creates **both** databases (`coverpin` and `coverpin_test`).

### Option B: PostgreSQL you already have (e.g. Homebrew on macOS)

```bash
brew services start postgresql@16     # or your installed version
psql -d postgres <<'SQL'
CREATE ROLE coverpin LOGIN PASSWORD 'coverpin' CREATEDB;
CREATE DATABASE coverpin OWNER coverpin;
CREATE DATABASE coverpin_test OWNER coverpin;
SQL
```

Check the connection:

```bash
psql postgresql://coverpin:coverpin@localhost:5432/coverpin -c "select 1;"
```

### ⚠️ Database heads-up

1. **Only one PostgreSQL can use port 5432.** If you run Docker *and* a local Postgres, one will fail or you'll connect to the wrong one. Stop one, or change the port in `docker-compose.yml` and in `DATABASE_URL`.
2. **`coverpin_test` is disposable.** `pnpm test:e2e` **drops and recreates it** on every run. As a safety check, the test setup refuses to run unless the URL contains the word `test`. Never point `TEST_DATABASE_URL` at real data.
3. **Migrations include hand-written SQL.** The init migration ends with constraints Prisma can't express: one active rule per permit per city, check constraints on dates and lead times, and a trigger that blocks self-dependencies. Always apply migrations with Prisma (`pnpm db:deploy` / `pnpm db:migrate`). Don't recreate the schema with `prisma db push`, which would skip those constraints.
4. **Rules are versioned, not edited.** To change a rule, publish a new version (`POST /api/v1/rules`, or add a new version in `seed-data.ts`). Editing a `permit_rules` row directly in SQL bypasses cycle checks and the audit trail. Existing projects keep a snapshot of the rule version they were created with, so they won't change.
5. **The seed is safe to re-run.** `pnpm db:seed` upserts reference data and skips demo projects that already exist.
6. **`pnpm db:reset` deletes everything** in the working database (projects included), then re-migrates and re-seeds. Use it only when you want a fresh start.
7. **Dates are calendar dates.** Business dates are stored as PostgreSQL `DATE` (no time). "Today" is calculated in `BUSINESS_TIMEZONE` (default `Asia/Kolkata`), not the server's timezone.
8. **Seed data is illustrative.** Permits, authorities, lead times and thresholds are sample values, not verified legal requirements.

---

## 4. Install & configure

From the repository root:

```bash
pnpm install
```

`pnpm install` also builds `packages/shared` and generates the Prisma client (root `postinstall` script). If you ever see "Cannot find module '@coverpin/shared'", run `pnpm build:shared`.

Create the environment files:

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
```

### Backend settings: `apps/api/.env`

| Variable | Default | Change it when |
|---|---|---|
| `DATABASE_URL` | `postgresql://coverpin:coverpin@localhost:5432/coverpin?schema=public` | Your user, password, host or port differ |
| `TEST_DATABASE_URL` | `…/coverpin_test…` | Same as above (must still contain "test") |
| `API_PORT` | `4000` | Port 4000 is busy |
| `CORS_ORIGIN` | `http://localhost:3000` | The web app runs on another URL (comma-separate multiple origins) |
| `BUSINESS_TIMEZONE` | `Asia/Kolkata` | Operations are in another timezone |
| `JWT_SECRET` | placeholder in `.env.example` | **Always.** It must be ≥ 32 characters, and the API won't start without it. Generate one with `openssl rand -hex 32`. |
| `JWT_EXPIRES_IN` | `8h` | You want shorter or longer sessions |
| `SEED_DEMO_USERS` | `true` | Set to `false` to skip the demo login accounts |

### Frontend settings: `apps/web/.env.local`

| Variable | Default |
|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000/api/v1` |
| `NEXT_PUBLIC_SHOW_DEMO_ACCOUNTS` | `true`: lists the demo logins on the sign-in page. Set to `false` outside local demos. |

> If you change `API_PORT`, update `NEXT_PUBLIC_API_URL` to match. If you change the web port, update `CORS_ORIGIN`.

---

## 5. Create the schema & load data

```bash
pnpm db:deploy      # applies migrations to the coverpin database
pnpm db:seed        # loads cities, permits and rules, demo login accounts, and 4 demo projects
```

The seed output should include:

```
Reference data: 2 cities, 11 permits, 16 rule versions
Demo users: admin@coverpin.local (ADMIN), compliance@coverpin.local (COMPLIANCE_OFFICER), …
Demo project 'Connaught Place Reserve' created
…
```

### Login accounts (created by the seed; no manual user setup needed)

| Role | Email | Password | Can do |
|---|---|---|---|
| Administrator | `admin@coverpin.local` | `Admin@123` | Everything, including deleting projects and publishing rules |
| Operations Manager | `operations@coverpin.local` | `Operations@123` | Create and edit projects, update permit statuses |
| Compliance Officer | `compliance@coverpin.local` | `Compliance@123` | Update permit statuses, publish rule versions |
| Viewer | `viewer@coverpin.local` | `Viewer@123` | Read-only (dashboard, projects, schedules, rules) |
| *(inactive)* | `inactive@coverpin.local` | `Inactive@123` | Cannot sign in; shows that deactivation works |

* Passwords are stored only as salted scrypt hashes in the `users` table.
* Re-running the seed keeps any password you've changed; it only refreshes name, role and active flag.
* To add your own user, add an entry to `SEED_USERS` in `apps/api/prisma/seed-data.ts` and run `pnpm db:seed`.
* ⚠️ These are **local/demo credentials**. They are skipped automatically when `NODE_ENV=production`, and you should never enable them on a shared environment.

To load reference data only (no demo projects):

```bash
SEED_DEMO_PROJECTS=false pnpm db:seed
```

---

## 6. Run the backend

```bash
pnpm dev:api
```

| URL | What |
|---|---|
| http://localhost:4000/api/v1/health | Should return `{"success":true,"data":{"status":"ok","database":"up"}}` |
| http://localhost:4000/api/docs | Swagger: every endpoint, with "Try it out" |

Quick checks. All endpoints except health and login need a token:

```bash
TOKEN=$(curl -s -X POST localhost:4000/api/v1/auth/login -H 'content-type: application/json' \
  -d '{"email":"admin@coverpin.local","password":"Admin@123"}' | python3 -c 'import json,sys;print(json.load(sys.stdin)["data"]["accessToken"])')

curl -H "Authorization: Bearer $TOKEN" localhost:4000/api/v1/cities

curl -X POST localhost:4000/api/v1/rules/evaluate \
  -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"city":"DELHI","areaSqFt":2500,"seatingCapacity":40,"servesFood":true,"servesAlcohol":false,"hasSignage":true}'
```

The evaluate call should return 7 permits. Without the header you get `401 Authentication required`.

**In Swagger:** run `POST /auth/login`, copy `accessToken`, click **Authorize**, paste it in, then use "Try it out" on any endpoint.

## 7. Run the frontend

In a second terminal:

```bash
pnpm dev:web
```

Open **http://localhost:3000**. You'll be sent to **/login**. Click one of the demo accounts to fill the form, then **Sign in**. After signing in you return to the page you originally asked for. Use **Sign out** at the bottom of the sidebar to switch roles.

If a page shows "Cannot reach the API", the backend isn't running, or `NEXT_PUBLIC_API_URL` is wrong.

### Production-style run (optional)

```bash
pnpm build
pnpm --filter @coverpin/api start
pnpm --filter @coverpin/web start
```

---

## 8. Using the app: a guided walkthrough

| Page | URL | Use it to |
|---|---|---|
| Sign in | `/login` | Sign in with a seeded account |
| Dashboard | `/` | See portfolio KPIs, recent projects and upcoming estimated openings |
| Store projects | `/projects` | Search and filter all projects by city |
| New project | `/projects/new` | Create a project; a live preview shows which permits will be required |
| Project overview | `/projects/:id` | See the estimated opening date, warnings, timeline, critical path and store profile |
| Permit checklist | `/projects/:id/checklist` | Update permit statuses and see each permit's history |
| Edit profile | `/projects/:id/edit` | Change the profile; the checklist is re-evaluated |
| Permit rules | `/rules` | Browse the configured rules in plain English |

### What each role sees

| Role | Differences in the UI |
|---|---|
| Admin | Everything, including **Delete** on a project |
| Operations Manager | **New project**, **Edit profile** and **Update** buttons; no Delete |
| Compliance Officer | **Update** on permits only; no New project or Edit profile |
| Viewer | All pages read-only. Checklist rows show "View only", and `/projects/new` shows a "no permission" message |

The API enforces the same rules (403 if you try anyway), and the status history shows **who** made each change.

### Try this 5-minute flow

0. **Sign in as Operations Manager** (`operations@coverpin.local` / `Operations@123`).
1. **Create a project.** Go to *New project*, choose **Delhi** with 2,500 sq ft, 40 seats, food on, signage on.
   * Watch the **Permit checklist preview** on the right: 7 permits grouped into stages that can run in parallel.
   * Switch **Serves alcohol** on. *Alcohol Excise License* and *Fire Safety NOC* appear.
   * Switch the city to **Mumbai**. The list changes (e.g. *Health / Sanitation License*).
2. **Submit.** You land on the **checklist**, ordered by dependency. A 🚩 marks permits on the critical path.
3. **File a dependent permit too early.** Click *Update* on *Municipal Trade License*. "Mark as filed" is disabled with "Waiting on Building / Occupancy Compliance…". Prerequisites must be approved first.
4. **Move a permit through its statuses.** Click *Update* on *Building / Occupancy Compliance*, mark it **Filed**, then **Approved**. Now the trade licence can be filed.
5. **Reject a permit.** On a filed permit choose **Mark as rejected** (remarks are required). Open the *Overview* tab:
   * the project becomes **Blocked**;
   * no opening date is shown (deliberately);
   * the dependent permits show as blocked on the timeline;
   * a clearly labelled "if resubmitted today" estimate appears.
6. **Resubmit.** Mark the rejected permit as **Filed** again. The schedule returns, and the history in the dialog shows every change.
7. **Switch roles.** Sign out and sign in as **Viewer**. The same project is visible, but every action is hidden. Sign in as **Compliance Officer**: you can update permits but not edit the project. Open a permit's history to see who made each change.
8. **Edit the profile.** Under *Edit profile*, turn **Serves food** off. If a food permit already has progress, the change is refused rather than silently deleting work. Otherwise the checklist is updated and a toast tells you what was added or removed.

The seeded demo projects already show each state:

| Demo project | State |
|---|---|
| Connaught Place Reserve | In progress, with an overdue filing and late against its target date |
| Bandra Linking Road | Blocked by a rejected FSSAI licence |
| Saket Select | Ready to open |
| Lower Parel Express | Not started |

### How to read the schedule

* **Estimated opening:** the day the last required permit is expected to be approved.
* **Critical path:** the chain of permits that determines that date. Delaying any of them delays opening. Other permits have **slack** (spare days).
* **Overdue:** a filed permit past its expected lead time. It is assumed to be approved no earlier than today.
* **Blocked:** a rejected permit and everything that depends on it. No opening date is promised until the permit is resubmitted.
* **Assumptions:** listed at the bottom of the overview page (calendar days, filing on the day prerequisites are approved, etc.).

---

## 9. Changing rules or adding a city

No code changes are needed.

* **New rule version**, via the API (Swagger → `POST /rules`):
  ```json
  { "permitCode": "FIRE_NOC", "cityCode": "DELHI", "leadTimeDays": 40,
    "prerequisites": ["BUILDING_OCCUPANCY"],
    "conditions": { "any": [ { "field": "seatingCapacity", "operator": "greaterThanOrEqual", "value": 40 } ] } }
  ```
  The previous version is deactivated. New projects use the new version, and existing projects keep their snapshot. A rule that would create a dependency cycle is rejected.
* **New city:** add it to `SEED_CITIES`, add any city-specific rules to `SEED_RULES` in `apps/api/prisma/seed-data.ts`, then run `pnpm db:seed`. Shared rules apply to the new city automatically.
* **Allowed fields and operators:** see `GET /api/v1/rules/schema`.

---

## 10. Tests & quality checks

```bash
pnpm test        # API unit tests + web tests (no database needed)
pnpm test:e2e    # API integration tests: RESETS coverpin_test, then runs against real Postgres
pnpm lint
pnpm typecheck
```

Expected: 96 API unit, 25 web and 39 integration tests passing. The integration tests sign in with the seeded accounts and check every role's permissions.

---

## 11. Troubleshooting

| Symptom | Fix |
|---|---|
| API won't start: `JWT_SECRET is required and must be at least 32 characters` | Add `JWT_SECRET` to `apps/api/.env` (`openssl rand -hex 32`) |
| Login says "Invalid email or password" for a demo account | Run `pnpm db:seed` (users are created by the seed). Check `SEED_DEMO_USERS` isn't `false` and `NODE_ENV` isn't `production`. If you changed the password, the seed keeps your version. |
| `401 Authentication required` from curl or Swagger | Send `Authorization: Bearer <token>` from `POST /auth/login` (in Swagger, use **Authorize**) |
| Suddenly sent back to the login page | The token expired (`JWT_EXPIRES_IN`) or `JWT_SECRET` changed. Sign in again. |
| `403 … not allowed to perform this action` | Expected for that role (see the role table). Sign in with a role that has the permission. |
| `P1001: Can't reach database server` | Postgres isn't running, or the port/credentials in `DATABASE_URL` are wrong |
| `password authentication failed for user "coverpin"` | Create the role (section 3, option B), or fix `DATABASE_URL` |
| `Ignored build scripts: prisma…` during install | Already allow-listed in root `package.json` (`pnpm.onlyBuiltDependencies`). Run `pnpm install` again, or `pnpm --filter @coverpin/api prisma:generate` |
| `Cannot find module '@coverpin/shared'` | `pnpm build:shared` |
| `@prisma/client did not initialize yet` | `pnpm --filter @coverpin/api prisma:generate` |
| Web shows "Cannot reach the API" | Start `pnpm dev:api`, and check `NEXT_PUBLIC_API_URL` |
| Browser CORS error | Set `CORS_ORIGIN` in `apps/api/.env` to the web URL and restart the API |
| `EADDRINUSE :4000` / `:3000` | Another process is using the port. Stop it or change `API_PORT` / the web port |
| `pnpm test:e2e` refuses to run | `TEST_DATABASE_URL` is missing, or doesn't contain "test" (this is the safety guard) |
| Status update says the date is in the future | The browser's date is ahead of `BUSINESS_TIMEZONE`. Pick today's or an earlier date. |
| `422 RULE_CONFIGURATION_ERROR` when creating a project | A stored rule is invalid (bad condition, cycle, or a prerequisite that doesn't apply). Fix the rule. The project is not created. |
| `nest build` produces an empty `dist` | Delete stray `*.tsbuildinfo` files in `apps/api` and rebuild |
