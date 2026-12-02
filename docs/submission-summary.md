# CoverPin License Management Portal: Solution Overview

**What it does.** For a new store in Delhi or Mumbai, the portal generates the required permit checklist from a configurable rules engine, tracks each application through a validated status workflow, and estimates the **earliest opening date** from the permit **dependency graph** (critical path), not from a sum of lead times. Delivered as a working full-stack app (NestJS + PostgreSQL + Next.js) with role-based login and 160 automated tests.

> All permits, authorities, lead times and dependencies are **illustrative sample data**, not verified legal requirements.

## Architecture

```
Next.js 14 (React, TanStack Query, RHF + Zod, Tailwind/Radix)
        │  REST /api/v1  (uniform envelope, Swagger at /api/docs)
NestJS 10 ── controllers + DTO validation ── services (transactions)
                 │            │                 │
           RulesEngine   DependencyGraph   ScheduleCalculator   ← pure, framework-free, unit-tested
                 └──────── Prisma ── PostgreSQL (JSONB rules, versioned; DB-level constraints)
packages/shared: DTO types + permit status state machine (used by API and UI)
```

## Key decisions

1. **Rules are data.** Each `PermitRule` has a JSONB condition tree (`all` / `any` / `not` over `equals`, `notEquals`, `>`, `<`, `>=`, `<=`, `in`), a lead time, prerequisites and an optional authority override. Conditions are **interpreted against field and operator whitelists**: no `eval`, type-checked, depth-limited, with every validation issue reported by JSON path.
2. **Shared and city rules.** `cityId = NULL` means shared. A city rule *overrides* the shared rule for the same permit (e.g. Delhi's trade licence). **Adding a city is data only**; an integration test adds Pune at runtime with no code change.
3. **Versioned rules with project snapshots.** Changing a rule publishes a new version and deactivates the old one in one transaction. Each project permit keeps an FK to its exact version *and* a snapshot (lead time, authority, prerequisites), so **historical projects never change silently**. A partial unique index enforces "one active rule per permit per city" in the database.
4. **The dependency DAG is validated everywhere.** Missing prerequisites and cycles (reported as a path, e.g. `A → B → C → A`) are rejected at evaluation, at scheduling, and **when publishing a rule**, where the effective rule set of every city is re-checked inside the transaction.
5. **Critical-path scheduling.** `Finish(P) = max(Finish(prerequisites)) + Duration(P)`. Approved permits add nothing; filed permits count elapsed time (and are flagged **overdue** past their lead time); not-started work is never scheduled before today. A backward pass yields **slack** and the **critical path**. A **rejected** permit blocks itself and all transitive dependents. The API then returns **no opening date** (outcome `BLOCKED`) plus a separately labelled "if resubmitted today" projection.
6. **Correct dates.** Calendar dates are stored as Postgres `DATE`, computed as integer day numbers, and exchanged as `YYYY-MM-DD`. "Today" comes from an injectable clock in the **business timezone** (`Asia/Kolkata`), so there are no UTC off-by-one errors and tests are deterministic.
7. **Integrity under change.** Project creation, profile updates, status changes and rule publishing are each a single transaction. Status updates use an optimistic-concurrency guard and write an audit row. A profile change that would drop a permit already in progress is **refused (409)**, never silently applied.
8. **Secure by default.** JWT sign-in with seeded accounts for four roles (Admin, Operations, Compliance, Viewer). A global guard protects every route; a shared role → permission matrix is enforced by the API (401/403) and mirrored in the UI. Passwords use salted scrypt. Audit history records who changed what.
9. **Fail loud.** An invalid stored rule aborts the evaluation (422) instead of being skipped, because a silently skipped rule could hide a mandatory licence.

## Example (seed data, start 1 Jul 2025)

| Store | Permits | Opening | Naïve sum | Critical path |
|---|---|---|---|---|
| Delhi café: 2,500 sq ft, 40 seats, food, signage | 7 | 14 Oct (105 d) | 167 d | Building → Trade licence → Eating house |
| Mumbai bar-café: 1,800 sq ft, 35 seats, food, alcohol | 9 | 13 Dec (165 d) | 284 d | Building → Fire NOC → Alcohol excise |

## Quality

* **Tests:** 96 API unit tests (operators, nesting, null handling, the real seed config swept over 768 profiles, DAG, scheduler edge cases, state machine, password hashing), 39 API integration tests against real PostgreSQL (checklist generation, transitions, blocking, versioning, rollback, new city, login and the full role matrix), and 25 web tests. Lint and strict TypeScript are clean.
* **API:** 21 documented endpoints with consistent envelopes, meaningful status codes (400/404/409/422), pagination and centralised error mapping, including Prisma errors.
* **UI:** dashboard KPIs, project creation with a **live checklist preview**, a dependency-ordered checklist with status dialog and audit history, and a project page with a timeline, critical path, blocked-permit warnings and a target-vs-estimate comparison. Responsive and accessible.

## Assumptions

Calendar-day lead times · filing on the day the last prerequisite is approved · the store opens when the last permit is approved · overdue filings are expected no earlier than today · resubmitted permits need their full lead time again · a city rule fully replaces the shared rule · GST is a business registration, included for completeness.

## Top three real-world risks

| Risk | Impact | Mitigation |
|---|---|---|
| **1. Regulatory change / stale rules** | Opening without a mandatory licence (fines, sealing) or chasing obsolete permits | Rule owners per city and a review cadence; source citation on each rule; **versioned rules with snapshots** (built); flag in-flight projects affected by a new version; legal sign-off before activation |
| **2. Wrong lead times or dependencies** | Systematically wrong opening dates; filings rejected for being out of order | Recalibrate from actual filed→approved durations already in the **status history**; show P50/P90 ranges; **DAG validation, overdue detection and critical-path focus** (built) |
| **3. Incomplete profile / compliance mapping** | Permits discovered at inspection; plans invalidated late | Strict validation and **safe re-evaluation on profile change** (built); show *why* each permit applies (`notApplicable` reasons, built); extend the field registry (e.g. zoning, DG set); compliance sign-off before filing starts |

## Next steps for production

SSO, user-management UI, rate-limited login and httpOnly-cookie sessions · a rule-authoring UI with review workflow and impact analysis · working-day calendars · learned lead times · overdue and critical-path notifications · permit document storage with renewal tracking · cached schedules · CI/CD with ephemeral Postgres.
