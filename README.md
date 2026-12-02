# CoverPin License Management Portal

An internal operations tool that tells the team **which licenses and permits a new store needs**, **tracks each application**, and **estimates the earliest possible opening date** using the permit dependency graph.

> ⚠️ **All permit rules, issuing authorities, lead times and dependencies in this repository are illustrative sample data.** They are realistic-looking but have **not** been verified against Delhi or Mumbai law and must not be used for real compliance decisions. See [Assumptions](#20-assumptions).

---

## Contents

1. [Project overview](#1-project-overview)
2. [Business problem](#2-business-problem)
3. [Technology stack](#3-technology-stack)
4. [Application architecture](#4-application-architecture)
5. [Directory structure](#5-directory-structure)
6. [Database schema](#6-database-schema)
7. [Rules engine](#7-rules-engine)
8. [Dependency graph](#8-dependency-graph)
9. [Opening-date calculation](#9-opening-date-calculation)
10. [API reference](#10-api-reference)
11. [Seed data](#11-seed-data)
12. [Installation](#12-installation)
13. [Environment variables](#13-environment-variables) · [Login accounts & roles](#login-accounts--roles)
14. [Database migrations](#14-database-migrations)
15. [Seeding](#15-seeding)
16. [Running the apps](#16-running-the-apps)
17. [Testing](#17-testing)
18. [Sample Delhi and Mumbai scenarios](#18-sample-delhi-and-mumbai-scenarios)
19. [Known limitations](#19-known-limitations)
20. [Assumptions](#20-assumptions)
21. [Three biggest real-world risks](#21-three-biggest-real-world-risks)
22. [Production roadmap](#22-production-roadmap)

**New here? Start with [`docs/setup-guide.md`](docs/setup-guide.md)** for step-by-step setup (DB, backend, frontend), database heads-ups, a guided walkthrough and troubleshooting.

Further reading: [`docs/architecture.md`](docs/architecture.md) (design decisions in depth) and [`docs/submission-summary.md`](docs/submission-summary.md) (two-page overview).

---

## 1. Project overview

| Capability | What it does |
|---|---|
| **Configurable rules** | Permit requirements are versioned rows in PostgreSQL with JSON condition trees, not code. Shared rules apply everywhere; city rules override them. |
| **Dynamic evaluation** | A store profile (city, area, seating, food, alcohol, signage) is evaluated against the rules and produces the applicable permits. |
| **Checklist generation** | Creating a project generates its permit checklist atomically and snapshots the rule version used. |
| **Dependency management** | Prerequisites form a DAG with cycle detection, missing-prerequisite validation and topological ordering. |
| **Status tracking** | A state machine (`NOT_STARTED → FILED → APPROVED / REJECTED`) with prerequisite enforcement, optimistic concurrency and an audit trail. |
| **Opening-date estimate** | A critical-path scheduler computes per-permit dates, slack, the critical path, blocked items and warnings. |
| **Login & roles** | Seeded user accounts with four roles (Admin, Operations Manager, Compliance Officer, Viewer); JWT sign-in; permissions enforced by the API and reflected in the UI; audit history records who made each change. |
| **Dashboard & UI** | Next.js app: portfolio KPIs, project creation with a live checklist preview, checklist with status updates, schedule timeline. |

## 2. Business problem

Opening a store means getting many licences from different authorities, and some can only be filed once others are approved. Operations teams usually track this in spreadsheets. That causes three problems:

* **Requirements are missed.** Which permits apply depends on the city and the store profile (food, alcohol, seats, area, signage).
* **Opening dates are wrong.** People either add up every lead time, which is far too pessimistic, or ignore the dependency chains, which is far too optimistic.
* **Rejections are found late.** Nobody sees straight away which downstream permits a rejection blocks.

This portal makes the requirements data-driven, enforces the dependency chain, and calculates the opening date from the **critical path**.

## 3. Technology stack

| Layer | Choice | Why |
|---|---|---|
| Monorepo | pnpm workspaces | One install; `@coverpin/shared` holds types and the status state machine used by both apps |
| Backend | NestJS 10, TypeScript (strict), class-validator, Swagger | Modules, DI, DTO validation, generated OpenAPI docs |
| Database | PostgreSQL + Prisma 5 | Relational integrity, JSONB for conditions, typed client, migrations |
| Frontend | Next.js 14 (App Router), React 18, Tailwind, shadcn/ui-style Radix components, lucide-react | Accessible primitives and a consistent design |
| Data fetching | TanStack Query 5 | Caching, invalidation after mutations, loading/error states |
| Forms | React Hook Form + Zod | Client validation that mirrors the API DTOs |
| Testing | Jest, Supertest, React Testing Library | Unit, API integration and component tests |

## 4. Application architecture

```mermaid
flowchart LR
  subgraph Web["apps/web · Next.js"]
    Pages["App Router pages"] --> Features["features/* (views)"]
    Features --> Hooks["hooks/* (TanStack Query)"]
    Hooks --> Services["services/* (typed API client)"]
  end

  subgraph API["apps/api · NestJS (/api/v1)"]
    Ctl["Controllers + DTO validation"] --> Svc["Application services<br/>Projects · Tracking · Rules · Dashboard"]
    Svc --> Engine["RulesEngine<br/>(pure)"]
    Svc --> DAG["DependencyGraph<br/>(pure)"]
    Svc --> Sched["ScheduleCalculator<br/>(pure CPM)"]
    Engine --> DAG
    Sched --> DAG
    Svc --> Prisma["PrismaService"]
    Filter["Global exception filter<br/>+ response envelope"] -.-> Ctl
  end

  Shared["packages/shared<br/>types · status state machine"] -.-> Web
  Shared -.-> API
  Services -- "REST / JSON" --> Ctl
  Prisma --> DB[("PostgreSQL<br/>cities · permits · permit_rules (JSONB)<br/>permit_dependencies · store_projects<br/>project_permits · permit_status_history")]
```

**Key principle:** the three core algorithms (`RulesEngine`, `DependencyGraph`, `ScheduleCalculator`) are **framework-free, side-effect-free TypeScript classes**. Nest services load data and persist results; the algorithms are unit-tested in isolation and reused unchanged by the seed script.

Request flow for **POST /projects**: validate DTO → begin transaction → load active shared + city rules → `RulesEngine.evaluate` (override precedence, condition evaluation, DAG validation, topological order) → insert project + `ProjectPermit` snapshots + audit rows → `ScheduleCalculator` → persist estimates → commit → return checklist.

## 5. Directory structure

```
coverpin-license-management/
├── apps/
│   ├── api/                              NestJS REST API
│   │   ├── prisma/
│   │   │   ├── schema.prisma             data model
│   │   │   ├── migrations/               SQL migrations (incl. hand-written constraints)
│   │   │   ├── seed-data.ts              ILLUSTRATIVE cities/permits/rules (typed data)
│   │   │   └── seed.ts                   idempotent seed (+ demo projects via real services)
│   │   ├── src/
│   │   │   ├── common/                   errors, filters, interceptors, validators, clock, calendar-date utils
│   │   │   ├── config/                   env validation
│   │   │   ├── prisma/                   PrismaService
│   │   │   ├── modules/
│   │   │   │   ├── cities/  permits/     master data
│   │   │   │   ├── rules-engine/         ★ condition evaluator, operator/field registries, RulesEngine, DependencyGraph
│   │   │   │   ├── rules/                rule loading, evaluation endpoint, rule versioning
│   │   │   │   ├── scheduler/            ★ ScheduleCalculator (CPM) + project adapter + /schedule
│   │   │   │   ├── projects/             project CRUD + checklist generation / re-evaluation
│   │   │   │   ├── tracking/             status state machine, history
│   │   │   │   └── dashboard/            portfolio KPIs
│   │   │   ├── bootstrap.ts              shared app config (pipes, filter, envelope, swagger)
│   │   │   └── main.ts
│   │   └── test/                         API integration tests (real Postgres)
│   └── web/                              Next.js frontend
│       ├── app/                          routes: /, /projects, /projects/new, /projects/[id], /projects/[id]/checklist, /projects/[id]/edit, /rules
│       ├── components/  (ui/, layout/)   reusable UI primitives
│       ├── features/                     dashboard, projects, checklist, schedule, rules views
│       ├── hooks/                        TanStack Query hooks + query keys
│       ├── services/                     API client + typed endpoints
│       ├── lib/  types/                  formatting, utils, shared type re-exports
│       └── __tests__/                    component / unit tests
├── packages/shared/                      DTO types, PermitStatus + transition table, condition types
├── docs/architecture.md · docs/submission-summary.md
├── docker-compose.yml                    optional local PostgreSQL
└── .env.example
```

## 6. Database schema

```mermaid
erDiagram
  City ||--o{ PermitRule : "city-specific rules"
  Permit ||--o{ PermitRule : "versions"
  PermitRule ||--o{ PermitDependency : "prerequisites"
  Permit ||--o{ PermitDependency : "is prerequisite"
  City ||--o{ StoreProject : ""
  StoreProject ||--o{ ProjectPermit : "checklist"
  Permit ||--o{ ProjectPermit : ""
  PermitRule ||--o{ ProjectPermit : "generated from"
  ProjectPermit ||--o{ PermitStatusHistory : "audit"

  PermitRule {
    uuid permitId FK
    uuid cityId FK "NULL = shared"
    jsonb conditions
    int leadTimeDays
    string issuingAuthority "optional city override"
    int ruleVersion
    bool isActive
  }
  ProjectPermit {
    enum status
    date filedAt
    date approvedAt
    date estimatedCompletionDate
    string issuingAuthority "snapshot"
    int leadTimeDays "snapshot"
    int ruleVersion "snapshot"
    text[] prerequisiteCodes "snapshot"
  }
```

Important decisions:

* **Rule versioning and snapshots.** A `PermitRule` row is treated as immutable. A change is a *new version*, and the previous version is deactivated in the same transaction. Each `ProjectPermit` stores an FK to the exact rule version, plus a **snapshot** of lead time, authority, version and prerequisites. When rules change, historical projects never change silently. This is proven by an integration test.
* **Shared vs city rules.** `cityId IS NULL` means shared. If a city rule exists for the same permit, it **overrides** the shared rule (for example, Delhi's trade licence has a different lead time and authority).
* **Integrity in the database, not just in code** (hand-written SQL in the migration):
  * a partial unique index enforces *one active rule per (permit, city scope)*, using `COALESCE(city_id,'SHARED')` so NULLs can't bypass it;
  * a unique index enforces *one version number per scope*;
  * check constraints: lead time > 0, area > 0, planned opening ≥ start, approved ≥ filed, `APPROVED ⇒ approved_at`, `FILED/APPROVED/REJECTED ⇒ filed_at`;
  * a trigger rejects a rule that lists its own permit as a prerequisite.
* **Prerequisites use foreign keys.** `PermitDependency.prerequisitePermitId` references `Permit` instead of holding free text. Multiple prerequisites per rule are supported, with uniqueness on `(rule, prerequisite)`.
* **Calendar dates are `DATE` columns.** Date arithmetic uses integer day numbers in UTC, so there are no timezone off-by-one errors. "Today" comes from a configurable **business timezone** (`Asia/Kolkata`), not the server clock's timezone.
* **Indexes** cover the hot paths: `(city_id, is_active)` on rules, `(project_id, status)` on project permits, `(project_permit_id, changed_at)` on history, plus `project_id`/`permit_id` FKs.
* Deleting a project cascades to its checklist and history. Master data uses `RESTRICT`, so a rule that a project references can't be deleted.

## 7. Rules engine

Conditions are **declarative JSON**, validated against whitelists and interpreted by a small evaluator. There is no `eval`, no `new Function` and no property access outside the registered fields (ESLint enforces `no-eval` / `no-new-func`).

```jsonc
{ "any": [
  { "field": "seatingCapacity", "operator": "greaterThanOrEqual", "value": 50 },
  { "field": "areaSqFt",        "operator": "greaterThanOrEqual", "value": 3000 },
  { "field": "servesAlcohol",   "operator": "equals",             "value": true }
]}
```

* **Logical nodes:** `all` (AND), `any` (OR), `not`, nested up to depth 10. `{}` or `null` means the rule always applies. `all: []` is true and `any: []` is false.
* **Operators:** `equals`, `notEquals`, `greaterThan`, `lessThan`, `greaterThanOrEqual`, `lessThanOrEqual`, `in`. Each is registered with the field types it accepts and a value validator (`operator-registry.ts`). **To add an operator, add one registry entry.**
* **Fields:** a typed whitelist in `field-registry.ts` (city codes are compared case-insensitively). **To add a store attribute, add one registry entry.**
* **Validation** reports *every* problem with a JSON path, for example `$.all[1].value: expected a number`.
* **Missing or null profile values** make a leaf evaluate to `false`. The engine never assumes a store qualifies for, or is exempt from, a permit based on unknown data. The API also rejects incomplete profiles before they reach the engine.
* **Fail-loud policy:** an invalid stored rule makes the evaluation fail with `422 RULE_CONFIGURATION_ERROR` rather than skipping the rule. A silently skipped rule could hide a mandatory permit.

Evaluation pipeline (`RulesEngine.evaluate`): select shared rules plus rules for the profile's city → apply city-over-shared precedence → validate each condition and lead time → evaluate → build and validate the DAG → return permits in topological order, with parallel "stages" and a `notApplicable` list explaining exclusions.

**Adding a city is data only:** insert a `City` row and its `PermitRule` rows (shared rules apply automatically). An integration test creates *Pune* at runtime and generates a checklist for it with no code changes.

## 8. Dependency graph

`DependencyGraph` (`rules-engine/dependency-graph.ts`) models "A requires B":

| Feature | Implementation |
|---|---|
| Construction | adjacency maps for prerequisites and dependents; duplicate codes are rejected |
| Missing prerequisites | every edge must point to a node in the checklist (`MISSING_PREREQUISITE`, 422) |
| Cycle detection | DFS with white/grey/black colouring that **reports the cycle path**, e.g. `A -> B -> C -> A` (`DEPENDENCY_CYCLE`, 422) |
| Topological order | Kahn's algorithm, processed in waves so the output reads level by level; ties are broken by input order, so results are deterministic |
| Parallelism | `parallelLevels()` groups permits that can be processed at the same time |
| Impact analysis | `transitiveDependentsOf()` lists everything a rejection blocks |

Cycles are checked in three places: at evaluation time, at scheduling time, and when **publishing a new rule version**. Publishing simulates the effective rule set for *every* city and rolls the transaction back if a cycle would appear.

## 9. Opening-date calculation

`ScheduleCalculator` is a critical-path (CPM) forward and backward pass over the DAG. It **never sums lead times.**

```
Finish(P) = max(Finish(prerequisites of P)) + Duration(P)
```

| Status | Rule |
|---|---|
| `APPROVED` | complete; finish = approval date; adds no time |
| `FILED` | finish = max(filedAt + leadTime, today, latest prerequisite finish); if filedAt + leadTime has passed, the permit is **OVERDUE** and expected no earlier than today |
| `NOT_STARTED` | start = max(project start, today, latest prerequisite finish); finish = start + leadTime |
| `REJECTED` | **blocks itself and every transitive dependent**; the overall outcome is `BLOCKED` and `estimatedOpeningDate` is `null` |

* **Opening date** = the day the last permit is approved. `totalDurationDays` is counted from the project start date.
* **Slack** comes from a backward pass. A permit is critical when its slack is 0. `criticalPath` is the binding chain, traced back from the permit that finishes last.
* **Blocked outcome:** the API does not give a misleading date. It returns a separate, clearly labelled `resubmissionProjection`: "if every rejected permit is resubmitted today with its full lead time, opening would be X."
* **Warnings:** project start in the past, overdue filings, estimate later than the target opening, inconsistent records (for example, a dependent approved before its prerequisite).
* **Assumptions** are returned with every schedule and shown in the UI.
* **Date handling:** integer day numbers (UTC), ISO `YYYY-MM-DD` at the boundaries, Postgres `DATE` storage, and "today" injected through `ClockService` in the business timezone. This keeps results deterministic and testable across month, year and DST boundaries.

## 10. API reference

Base URL `http://localhost:4000/api/v1`. Interactive Swagger docs: **http://localhost:4000/api/docs**. In Swagger, call `POST /auth/login`, copy `accessToken`, click **Authorize**, and paste it in.

All endpoints except `POST /auth/login` and `GET /health` require `Authorization: Bearer <token>`. Write endpoints also require a permission (see [Login accounts & roles](#login-accounts--roles)).

Every success is returned as `{ "success": true, "data": …, "meta"?: {page,pageSize,total,totalPages} }`. Every error is returned as `{ "success": false, "error": { statusCode, code, message, details, path, timestamp } }`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Liveness and database check (public) |
| POST | `/auth/login` | Sign in → `{ accessToken, tokenType, expiresIn, user }` (public) |
| GET | `/auth/me` | Current user |
| GET | `/cities` · `/cities/:id` | Supported cities |
| GET | `/permits?category=&search=&page=&pageSize=` · `/permits/:id` | Permit master data; detail includes active rules per city |
| GET | `/rules?cityCode=&permitCode=&includeInactive=` | Rules (active by default) |
| GET | `/rules/schema` | Fields, operators and logical nodes allowed in conditions |
| POST | `/rules/evaluate` | Evaluate a store profile and return the applicable permits |
| POST | `/rules` | Publish a new rule version (validated, cycle-checked, transactional). Needs `rule:publish` |
| POST | `/projects` | Create a project and generate its checklist (transactional). Needs `project:create` |
| GET | `/projects?search=&cityId=&page=&pageSize=` | Paginated summaries with status, progress and estimate |
| GET / PUT / DELETE | `/projects/:id` | Detail / replace the profile and re-evaluate the checklist (`project:update`) / delete (`project:delete`) |
| GET | `/projects/:id/permits` | Checklist in dependency order with live estimates |
| PATCH | `/projects/:id/permits/:projectPermitId/status` | Status change (state machine, prerequisites, dates, remarks). Needs `permit:update-status` |
| GET | `/projects/:id/permits/:projectPermitId/history` | Audit trail |
| GET | `/projects/:id/schedule` | Opening date, per-permit dates, critical path, blocked items, warnings, assumptions |
| GET | `/dashboard/stats` | Portfolio KPIs, upcoming openings, recent projects |

Status codes used: `200/201/204` on success; `401` not signed in or token expired; `403` role not permitted; `400` validation (also future dates and missing remarks); `404` unknown entity; `409` invalid transition, prerequisites not approved, checklist conflict or concurrent modification; `422` rule-configuration errors (cycle, missing prerequisite, invalid condition).

### Example requests

```bash
# Sign in and keep the token (examples below send it as $AUTH)
TOKEN=$(curl -s -X POST localhost:4000/api/v1/auth/login -H 'content-type: application/json' \
  -d '{"email":"admin@coverpin.local","password":"Admin@123"}' | python3 -c 'import json,sys;print(json.load(sys.stdin)["data"]["accessToken"])')
AUTH="Authorization: Bearer $TOKEN"

# Evaluate a profile
curl -s -X POST localhost:4000/api/v1/rules/evaluate -H "$AUTH" -H 'content-type: application/json' -d '{
  "city":"DELHI","areaSqFt":2500,"seatingCapacity":40,
  "servesFood":true,"servesAlcohol":false,"hasSignage":true}'
# -> { "data": { "city":"DELHI", "totalPermits":7, "permits":[{ "code":"BUILDING_OCCUPANCY", "authority":"…",
#      "leadTimeDays":30, "prerequisites":[], "scope":"SHARED", "ruleVersion":1, "conditions":{} }, …],
#      "processingOrder":[…], "parallelLevels":[[…],[…],[…]], "notApplicable":[{ "code":"LIQUOR_LICENSE", "reason":"…" }] } }

# Create a project (cityId from GET /cities)
curl -s -X POST localhost:4000/api/v1/projects -H "$AUTH" -H 'content-type: application/json' -d '{
  "projectName":"Khan Market","cityId":"<uuid>","areaSqFt":2500,"seatingCapacity":40,
  "servesFood":true,"servesAlcohol":false,"hasSignage":true,
  "projectStartDate":"2025-07-01","plannedOpeningDate":"2025-10-01"}'

# File a permit (fails with 409 PREREQUISITES_NOT_APPROVED if prerequisites are pending)
curl -s -X PATCH localhost:4000/api/v1/projects/<id>/permits/<ppId>/status -H "$AUTH" -H 'content-type: application/json' \
  -d '{"status":"FILED","effectiveDate":"2025-07-02","remarks":"Application #A-1023"}'

# Reject (remarks required)
curl -s -X PATCH …/status -H "$AUTH" -H 'content-type: application/json' -d '{"status":"REJECTED","remarks":"Fire exit drawings missing"}'

# Schedule
curl -s -H "$AUTH" localhost:4000/api/v1/projects/<id>/schedule

# Publish a new rule version (existing projects keep their snapshot)
curl -s -X POST localhost:4000/api/v1/rules -H "$AUTH" -H 'content-type: application/json' -d '{
  "permitCode":"FIRE_NOC","cityCode":"DELHI","leadTimeDays":40,"prerequisites":["BUILDING_OCCUPANCY"],
  "conditions":{"any":[{"field":"seatingCapacity","operator":"greaterThanOrEqual","value":40}]}}'
```

### Permit status state machine

```mermaid
stateDiagram-v2
  [*] --> NOT_STARTED
  NOT_STARTED --> FILED : all prerequisites APPROVED
  FILED --> APPROVED
  FILED --> REJECTED : remarks required
  FILED --> NOT_STARTED : withdrawn
  REJECTED --> FILED : resubmission
  REJECTED --> NOT_STARTED
  APPROVED --> FILED : approval revoked (remarks required)
```

Additional checks: the effective date can't be in the future, filing can't predate the last prerequisite approval, and approval or rejection can't predate the filing. Updates use an optimistic-concurrency guard (`status` + `updatedAt`) and write a `PermitStatusHistory` row in the same transaction. The transition table lives in `@coverpin/shared`, so the UI only offers valid actions.

## 11. Seed data

`apps/api/prisma/seed-data.ts` (illustrative):

* **Cities:** Delhi, Mumbai
* **11 permits:** Building/Occupancy, Shops & Establishments, GST (business registration, documented separately), FSSAI, Municipal Trade Licence, Fire NOC, Signage, Pollution Consent, Alcohol Excise, Eating House (Delhi), Health Licence (Mumbai)
* **16 rule versions:** 8 shared (including one superseded FSSAI v1 kept to demonstrate versioning), 4 Delhi-specific, 4 Mumbai-specific

| Permit | Scope | Applies when | Lead (days) | Prerequisites |
|---|---|---|---|---|
| Building / Occupancy | Shared | always | 30 | – |
| Shops & Establishments | Shared | always | 10 | – |
| GST registration | Shared | always | 7 | – |
| FSSAI (v2; v1 = 45 d, inactive) | Shared | serves food | 30 | – |
| Trade licence | Shared / **Delhi override** | always | 21 / **30** | Building, Shops |
| Signage | Shared / **Mumbai override** | has signage | 15 / **21** | Trade licence |
| Pollution consent | Shared | food AND area ≥ 3,000 | 45 | Building |
| Fire NOC | Delhi | seats ≥ 50 OR area ≥ 3,000 OR alcohol | 45 | Building |
| Fire NOC | Mumbai | seats ≥ 30 OR area ≥ 1,500 OR alcohol | 60 | Building |
| Eating house | Delhi | food AND seats ≥ 20 | 45 | FSSAI, Trade licence |
| Health licence | Mumbai | food | 30 | FSSAI, Shops |
| Alcohol excise | Delhi / Mumbai | serves alcohol | 90 / 75 | Fire NOC, Trade licence |

This demonstrates shared, city-specific, overriding, food, alcohol, seating, area, signage and nested `any` rules. Conditions are designed so that a dependent's condition **implies** its prerequisite's condition (alcohol ⇒ Fire NOC). A unit test evaluates **768 profile combinations** across both cities to prove the configuration never produces a missing prerequisite or a cycle.

**Idempotency:** cities and permits are upserted by code; rules by (permit, city, version); dependencies are reconciled. Inactive versions are processed before active ones so the partial unique index is never violated. Running the seed twice leaves the counts unchanged (verified).

**Demo projects** (skip them with `SEED_DEMO_PROJECTS=false`): four projects with dates relative to today, created through the real `ProjectsService` and `TrackingService` so they pass the same validation as user input. They cover in-progress with an overdue filing, blocked by a rejection, ready to open, and not started.

## 12. Installation

Prerequisites: **Node ≥ 20**, **pnpm ≥ 9** (`corepack enable`), and **PostgreSQL ≥ 14** (local, or via the included Docker Compose).

```bash
git clone <repo> && cd coverpin-license-management
pnpm install                       # also builds @coverpin/shared and generates the Prisma client

cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local

# Option A: Docker
docker compose up -d               # creates coverpin + coverpin_test databases
# Option B: existing PostgreSQL
#   CREATE ROLE coverpin LOGIN PASSWORD 'coverpin' CREATEDB;
#   CREATE DATABASE coverpin OWNER coverpin; CREATE DATABASE coverpin_test OWNER coverpin;

pnpm db:deploy                     # apply migrations
pnpm db:seed                       # reference data + demo login accounts + demo projects
```

Then open http://localhost:3000 and sign in, e.g. `admin@coverpin.local` / `Admin@123` (see [Login accounts & roles](#login-accounts--roles)).

## Login accounts & roles

`pnpm db:seed` creates these **local/demo** accounts. Passwords are stored only as salted scrypt hashes. The login page lists them for one-click sign-in (hide the list with `NEXT_PUBLIC_SHOW_DEMO_ACCOUNTS=false`).

| Role | Email | Password | Can do |
|---|---|---|---|
| Administrator | `admin@coverpin.local` | `Admin@123` | Everything, including deleting projects and publishing rules |
| Operations Manager | `operations@coverpin.local` | `Operations@123` | Create and edit projects, update permit statuses |
| Compliance Officer | `compliance@coverpin.local` | `Compliance@123` | Update permit statuses, publish rule versions |
| Viewer | `viewer@coverpin.local` | `Viewer@123` | Read-only (dashboard, projects, schedules, rules) |
| *(inactive)* | `inactive@coverpin.local` | `Inactive@123` | Cannot sign in; shows that deactivation works |

How it works:

* `POST /api/v1/auth/login` returns a JWT (default lifetime `8h`). Every other endpoint except `/health` requires `Authorization: Bearer <token>`.
* A global `JwtAuthGuard` authenticates each request and re-loads the user from the database, so deactivating a user or changing their role takes effect immediately.
* A global `PermissionsGuard` enforces `@RequirePermissions(...)`. The role → permission matrix (`ROLE_PERMISSIONS`) lives in `@coverpin/shared`, so the API and UI can never disagree.
* `401` means not signed in, or the token expired. `403` means signed in, but the role isn't allowed to do this.
* Audit: `store_projects.created_by_id` and `permit_status_history.changed_by_id` record who acted; the history dialog shows the name.
* Safety: login returns the same message for an unknown email, a wrong password and an inactive account (no account enumeration). Demo users are **not** seeded when `NODE_ENV=production` unless `SEED_DEMO_USERS=true`. Re-running the seed never overwrites a changed password.

| Permission | Admin | Operations | Compliance | Viewer |
|---|:-:|:-:|:-:|:-:|
| View dashboard, projects, schedules, rules | ✓ | ✓ | ✓ | ✓ |
| Create / edit project (`project:create`, `project:update`) | ✓ | ✓ | – | – |
| Delete project (`project:delete`) | ✓ | – | – | – |
| Update permit status (`permit:update-status`) | ✓ | ✓ | ✓ | – |
| Publish rule version (`rule:publish`) | ✓ | – | ✓ | – |

## 13. Environment variables

| Variable | App | Default / example | Purpose |
|---|---|---|---|
| `DATABASE_URL` | api | `postgresql://coverpin:coverpin@localhost:5432/coverpin?schema=public` | Main database |
| `TEST_DATABASE_URL` | api | `…/coverpin_test…` | **Disposable** database reset by `pnpm test:e2e` (must contain "test") |
| `API_PORT` | api | `4000` | HTTP port |
| `CORS_ORIGIN` | api | `http://localhost:3000` | Comma-separated allowed origins |
| `BUSINESS_TIMEZONE` | api | `Asia/Kolkata` | Defines "today" for scheduling |
| `JWT_SECRET` | api | *(required, ≥ 32 chars)* | Token signing key. Generate with `openssl rand -hex 32` |
| `JWT_EXPIRES_IN` | api | `8h` | Access-token lifetime |
| `SEED_DEMO_PROJECTS` | api (seed) | `true` | Set `false` to seed reference data only |
| `SEED_DEMO_USERS` | api (seed) | `true` | Set `false` to skip demo login accounts (they are skipped automatically when `NODE_ENV=production`) |
| `NEXT_PUBLIC_API_URL` | web | `http://localhost:4000/api/v1` | API base URL |
| `NEXT_PUBLIC_SHOW_DEMO_ACCOUNTS` | web | `true` | Show the demo-account list on the login page |

Environment variables are validated at boot. A missing `DATABASE_URL` or an invalid timezone fails fast. No secrets are committed; `.env` files are git-ignored.

## 14. Database migrations

```bash
pnpm db:migrate     # prisma migrate dev     (create/apply during development)
pnpm db:deploy      # prisma migrate deploy  (apply committed migrations, CI/prod)
pnpm db:reset       # drop, re-migrate and re-seed (dev only)
```

The initial migration contains the Prisma-generated DDL followed by **hand-written constraints** (partial unique indexes, check constraints, the self-dependency trigger).

## 15. Seeding

```bash
pnpm db:seed                                   # reference data + demo projects (idempotent)
SEED_DEMO_PROJECTS=false pnpm db:seed          # reference data only
```

## 16. Running the apps

```bash
pnpm dev:api        # http://localhost:4000/api/v1  · Swagger at /api/docs
pnpm dev:web        # http://localhost:3000

# production builds
pnpm build && pnpm --filter @coverpin/api start && pnpm --filter @coverpin/web start
```

Pages: **Sign in** `/login` · **Dashboard** `/` · **Store projects** `/projects` · **New project** `/projects/new` (with a live checklist preview from the rules engine) · **Project details** `/projects/:id` (KPIs, warnings, timeline, critical path, profile) · **Permit checklist** `/projects/:id/checklist` (status updates and history) · **Edit** `/projects/:id/edit` · **Permit rules** `/rules`.

## 17. Testing

```bash
pnpm test           # API unit tests + web tests (no database needed)
pnpm test:e2e       # API integration tests against TEST_DATABASE_URL (reset + seeded automatically)
pnpm lint && pnpm typecheck
```

Latest results: **API unit 96 passed · API integration 39 passed · Web 25 passed · lint and typecheck clean.**

| Area | Highlights |
|---|---|
| Condition evaluator | every operator; nested any/all/not; empty groups; missing/null/mistyped values; unsupported operators and fields (`__proto__`, `constructor`); type mismatches; depth limit; multi-issue reporting |
| Rules engine (on the real seed config) | shared in both cities; Delhi-only and Mumbai-only rules; city overrides; food / alcohol / signage; area and seating thresholds at exact boundaries; spec example; unknown and new cities; 768-profile config sweep; cycle, missing prerequisite, duplicate rule and lead-time errors |
| Dependency graph | single, multiple, independent and nested dependencies; cycle path reporting (including self-loops and unreachable cycles); missing prerequisites; duplicates; empty graph |
| Scheduler | parallelism (max, not sum); dependent start; latest of several prerequisites; critical path vs. permit count; approved adds nothing; filed elapsed time; overdue; rejected blocks transitive dependents; resubmission projection; empty checklist; all approved; past start; target-date warning; year boundary; cycle rejection |
| Status transitions | allowed and invalid transitions, prerequisite enforcement, back-dating rules, remarks, resubmission, reset |
| API integration | envelope and pagination; 404/400; evaluation per city; invalid profiles (5 cases); unknown city with no partial write; checklist generation with snapshot and history; exact schedule dates; state machine and prerequisite 409s; overdue; rejection blocks the schedule; resubmission and audit trail; cross-project permit 404; PUT re-evaluation and conflict rollback; rule versioning preserves old projects; cycle rejection with rollback; new city via data only; dashboard invariants; cascade delete |
| Auth & RBAC | password hashing (salted, constant-time verify); login with case-insensitive email; identical 401 for wrong password / unknown / inactive; 401 without or with an invalid token; every role can read; full permission matrix on writes (403s); audit attribution (`createdBy`, `changedBy`) |
| Web | Zod form schema, condition rendering, API error handling, status dialog (allowed transitions only, filing disabled while prerequisites are pending, remarks required), login (validation, demo quick-fill, redirect to `next`, open-redirect protection, error display), permission matrix |

## 18. Sample Delhi and Mumbai scenarios

All four scenarios start on **2025-07-01** with every permit not started. The figures come from the real engine and scheduler running on the seed data.

| Scenario | Profile | Permits | Est. opening | Duration | Naïve sum | Critical path |
|---|---|---|---|---|---|---|
| **A. Delhi café** | 2,500 sq ft, 40 seats, food, signage | 7 | **2025-10-14** | 105 d | 167 d | Building → Trade licence (Delhi) → Eating house |
| **B. Mumbai bar-café** | 1,800 sq ft, 35 seats, food, **alcohol**, signage | 9 | **2025-12-13** | 165 d | 284 d | Building → Fire NOC (Mumbai, 60 d) → Alcohol excise |
| **C. Delhi flagship** | 3,500 sq ft, 80 seats, food, alcohol, signage | 10 | **2025-12-13** | 165 d | 347 d | Building → Fire NOC → Alcohol excise (90 d) |
| **D. Mumbai kiosk** | 600 sq ft, 0 seats, no food | 4 | **2025-08-21** | 51 d | 68 d | Building → Trade licence |

Scenario A in detail:

```
Stage 1 (parallel, 01 Jul): Building 30d → 31 Jul* | Shops 10d → 11 Jul (slack 20) | GST 7d | FSSAI 30d → 31 Jul (slack 30)
Stage 2: Trade licence (Delhi, 30d) waits for Building AND Shops → 31 Jul … 30 Aug*
Stage 3: Signage 15d → 14 Sep (slack 30) | Eating house 45d waits for FSSAI AND Trade → 30 Aug … 14 Oct*
Opening = 14 Oct 2025 (* = critical path)
```

What the comparison shows: the same 1,800 sq ft profile in **Mumbai** triggers a Fire NOC (≥ 30 seats) and a Health licence, while Delhi's thresholds differ. Adding alcohol pulls in the excise licence and its Fire NOC chain, which then dominates the timeline.

## 19. Known limitations

* **Authentication is local accounts + JWT.** There is no SSO, user-management UI, password reset, refresh tokens, or login rate limiting / lockout yet. Users are managed via the seed or the database.
* **The token is kept in `localStorage`** so the SPA can call the API on another origin. For production, serve both on one origin and use an httpOnly, Secure, SameSite cookie, which scripts can't read.
* **Calendar days only.** Weekends, public holidays and authority-specific working calendars aren't modelled.
* **Lead times are single-point estimates.** There are no ranges or confidence intervals, and permits aren't re-estimated from historical actuals.
* **"Today" in the browser vs. the business timezone.** The status dialog defaults to the browser's local date, while the API validates against the business timezone. A user far ahead of IST could see a "future date" error.
* **The dashboard and project list compute schedules on read.** This is O(projects) and fine for hundreds of projects. At scale, schedules would be cached or materialised and refreshed on change and nightly.
* **No rule-management UI.** Rules are published via `POST /api/v1/rules` or seed data; the UI catalogue is read-only. No approval workflow for rule changes.
* **Publishing a rule checks for cycles but not "condition implication".** A conditional prerequisite that doesn't apply to some profile is caught at evaluation time (422) rather than at publish time. The seed is protected by the 768-profile sweep test.
* **Swagger documents request DTOs fully; response schemas are described, not modelled.**
* **PUT has no optimistic lock** (status updates do). Notes can only be edited together with a status change.

## 20. Assumptions

* **Sample data:** every permit, authority name, lead time, threshold and dependency is **illustrative**. GST is a business registration rather than a local permit; it is included and labelled as such so the opening checklist is complete.
* A store can open on the day its last required permit is approved. Filing a dependent can happen on the same day its last prerequisite is approved.
* "Project start date" is when permit work can begin. The optional "target opening date" is compared against the estimate.
* Not-started work is never scheduled in the past; a past start date is moved forward to today.
* An overdue filed permit is assumed to be approved no earlier than today.
* A rejected permit restarts with its full lead time when it is resubmitted.
* When a profile change removes a permit that already has progress, the change is rejected (409) rather than silently deleting work. Not-started permits are refreshed to the current rule version; permits with progress keep their snapshot.
* A city-specific rule fully replaces the shared rule for that permit, including its conditions.

## 21. Three biggest real-world risks

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| 1 | **Regulatory changes and outdated rules.** Municipal and state requirements, fees and thresholds change (e.g. a new fire-safety threshold or a merged licence) and the rule table drifts from reality. | Stores open without a required licence (fines, sealing, reputational damage) or teams chase obsolete permits. | Named **rule owners per city** with a review cadence; `rationale` and a source/citation per rule; **versioned rules** (built) so changes are auditable and projects keep their snapshot; a re-evaluation job that flags in-flight projects affected by a new version; legal sign-off workflow before activation; monitoring of official gazettes/circulars. |
| 2 | **Incorrect lead times or dependencies.** Estimates come from tribal knowledge, and real durations vary by ward, season and inspector backlog. A missing dependency lets the team file in the wrong order. | Opening dates are systematically wrong: lease, hiring and marketing commitments slip, or permits are rejected for being filed out of order. | Capture **actual filed→approved durations** (the data already exists in status history) and recalibrate lead times per city/authority; show ranges (P50/P90) instead of points; DAG validation and cycle checks (built); **overdue detection and critical-path highlighting** (built) to focus follow-ups; review dependency chains with local consultants. |
| 3 | **Incomplete or inaccurate store profiles / compliance mapping.** The checklist is only as good as the inputs: wrong seating count, alcohol added late, signage not declared, or a requirement that depends on an attribute we don't model (e.g. zoning, mall vs. high-street, DG set). | Missing permits discovered at inspection, or late profile changes that invalidate the plan. | Strict validation (built); **re-evaluation on profile change** that refuses to silently drop in-progress permits (built); a confirmation step showing *why* each permit applies or not (`notApplicable` reasons, built); extend the field registry as new attributes are identified; checklist sign-off by a compliance reviewer before filing begins; periodic audits against issued licences. |

## 22. Production roadmap

SSO (Azure AD / Okta), user-management UI, rate-limited login and httpOnly-cookie sessions · a rule-authoring UI with draft, review and publish, plus impact analysis ("N in-flight projects would change") · working-day calendars per authority · lead-time learning from history with P50/P90 · notifications for overdue permits and approaching critical-path deadlines · a document store per permit (applications, receipts, certificates) with expiry and renewal tracking · materialised schedules and background refresh · OpenAPI response models and generated client types · CI pipeline (lint, typecheck, unit, e2e with ephemeral Postgres) and containerised deploy · observability (structured logs, tracing, metrics).
