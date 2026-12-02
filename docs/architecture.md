# Architecture & Design Decisions

This document explains *why* the CoverPin License Management Portal is built the way it is. For setup and usage see the [README](../README.md).

## 1. Goals that shaped the design

In priority order:

1. A **correct, configurable rules engine**, where requirements are data and not code.
2. **Correct dependency handling** with cycle detection.
3. An **accurate opening-date estimate** that never misleads.
4. Durable tracking with auditability.
5. A usable UI.
6. Tests and documentation.

Corollaries:

* The three core algorithms must be **pure and independently testable**.
* **The database enforces invariants too**, not just the application.
* **When in doubt, fail loudly.** A missing permit costs far more than an error message.

## 2. System context

```mermaid
flowchart TB
  User["Operations team (browser)"] --> Web["Next.js web app"]
  Web -->|REST JSON /api/v1| API["NestJS API"]
  Admin["Compliance admin / seed"] -->|POST /rules, seed| API
  API --> PG[("PostgreSQL")]
```

## 3. Layering inside the API

```
Controller (HTTP, DTO validation, Swagger)
   └── Application service (transactions, loading/persisting, orchestration)
         ├── RulesEngine         pure  – select → precedence → validate → evaluate → DAG
         ├── DependencyGraph     pure  – missing prereqs, cycles, topo order, levels
         ├── ScheduleCalculator  pure  – CPM forward/backward pass, blocking, warnings
         ├── applyStatusChange   pure  – permit state machine + date rules
         └── PrismaService       I/O
Cross-cutting: ValidationPipe · AllExceptionsFilter · ResponseEnvelopeInterceptor · RequestLoggingMiddleware · ClockService
```

* **Domain errors** (`DomainError` subclasses) carry their own HTTP status and machine code. Pure code never imports Nest, and the global filter maps errors to the uniform error envelope.
* **`ClockService`** is the only source of "today". It resolves the date in `BUSINESS_TIMEZONE` and is overridden in tests to pin the date.
* **`configureApp()`** is shared by `main.ts` and the integration tests, so the tests exercise exactly the production pipes, filter and interceptor.
* Modules map to the business capabilities named in the brief: cities, permits, rules, rules-engine, projects, tracking, scheduler, dashboard.

I deliberately did **not** add repositories, CQRS or event sourcing. Prisma already is a typed repository, and extra layers would add indirection without benefit at this size.

## 3a. Authentication & authorisation

```
Request ─> JwtAuthGuard (global) ─> PermissionsGuard (global) ─> Controller
             │ @Public() skips         │ @RequirePermissions('project:create', …)
             │ verifies Bearer JWT     │ checks ROLE_PERMISSIONS[user.role]
             │ re-loads user from DB   │ (matrix in @coverpin/shared, also used by the UI)
```

* **Secure by default:** every route needs a token unless it is explicitly `@Public()` (only login and health are).
* **Roles map to permissions, not to endpoints.** Controllers declare *what* they need; the matrix decides *who* has it. Adding a role is one entry in the shared matrix.
* **Passwords:** salted scrypt (Node built-in crypto) in a self-describing format (`scrypt$N$r$p$salt$hash`), so cost parameters can be raised later. Verification uses `timingSafeEqual`. Unknown users are checked against a dummy hash to keep timing similar.
* **Revocation:** the guard re-reads the user on every request, so deactivation or a role change is effective immediately (one indexed primary-key lookup).
* **Audit:** `created_by_id` on projects and `changed_by_id` on status history (nullable, `ON DELETE SET NULL`, so audit rows survive user removal).
* **Trade-off:** the SPA stores the JWT in `localStorage` (cross-origin dev setup). The production recommendation is a same-origin deployment with an httpOnly cookie.

## 4. Data model decisions

| Decision | Alternatives considered | Rationale |
|---|---|---|
| `PermitRule` rows are immutable **versions**, with at most one active per (permit, city scope) | Editing rules in place; a separate `rule_versions` table | Simple to query (`isActive`), full history, and projects can reference an exact version. The partial unique index makes "one active" a DB guarantee. |
| `ProjectPermit` **snapshots** lead time, authority, version and prerequisite codes, plus an FK to the rule | FK only; recompute from the live rule | Projects must be reproducible and must not drift when rules change. The FK keeps traceability; the snapshot protects against in-place edits and makes scheduling a single query. |
| `cityId NULL` = shared; a city rule **overrides** the shared rule for the same permit | Separate shared/city tables; merging conditions | Overrides are explicit and easy to reason about: one effective rule per permit per city. Merging conditions would be ambiguous. |
| Dependencies hang off the **rule version**, with an FK to `Permit` | Dependencies on `Permit` globally; free-text codes | Cities can have different chains for the same permit, and FKs prevent dangling references. |
| Conditions in **JSONB** | EAV rule tables; a DSL string | JSONB is flexible, schema-validated in code, readable, and diffable between versions. A DSL string would need a parser and invites injection. |
| `DATE` columns + integer day arithmetic | `timestamptz` everywhere | Permit dates are calendar dates. Using timestamps invites off-by-one errors around midnight and DST. |
| `estimatedCompletionDate` **persisted** on change, and also computed live on read | Persist only; compute only | Live values are always correct because they depend on "today". The persisted snapshot supports SQL reporting. |
| Status history table | Event sourcing | Gives an audit trail at the right cost. |

## 5. Rules engine design

```mermaid
flowchart LR
  P["StoreProfile"] --> S["Select rules<br/>shared + city"]
  R[("Active rules")] --> S
  S --> O["Precedence<br/>city overrides shared"]
  O --> V["Validate conditions<br/>+ lead time"]
  V --> E["Evaluate<br/>all/any/not, operators"]
  E --> G["DependencyGraph.validated"]
  G --> T["Topological order<br/>+ parallel levels"]
```

* **Safe by construction.** Conditions are interpreted, never executed. Field access goes through a whitelist (`hasOwnProperty`), so `__proto__` and `constructor` are rejected. Values are type-checked against the field type. Nesting depth is capped.
* **Extensible.** Operators and fields are registries; adding `between` or `isDriveThru` means one registry entry. Cities are rows.
* **Explainable.** The evaluation returns `notApplicable` with a reason (conditions not met, or overridden by a city rule) and `parallelLevels`, both shown in the UI preview.
* **Fail loud.** An invalid stored rule, a duplicate active rule, a missing prerequisite or a cycle aborts the evaluation (422) and rolls back any project creation in progress.

## 6. Scheduling design

The scheduler is a classic **Critical Path Method** run on the permit DAG, with permit status as an input:

1. **Forward pass** in topological order computes the earliest start and finish per permit, by status (see the README §9 table). Rejected permits and their transitive dependents are marked `BLOCKED` with the root cause (`blockedBy`).
2. **Outcome:** `BLOCKED` if anything is blocked (no date is returned); `COMPLETE` if everything is approved; otherwise `SCHEDULED`, with opening = max finish.
3. **Backward pass** (latest start = min over dependents' latest starts) gives **slack**. Critical means slack = 0.
4. **Critical path** is traced backwards from the latest-finishing permit through the prerequisite whose finish equals the current permit's binding start.
5. **What-if:** when the outcome is blocked, the calculation is re-run with rejected → not-started (resubmitted today) and returned separately as `resubmissionProjection`, clearly labelled with its assumption.

"Today" is a parameter (`asOfDate`), so the calculator is fully deterministic in tests.

## 7. Transactions & concurrency

| Operation | Guarantee |
|---|---|
| Create project | One interactive transaction: evaluate → insert project + permits + history → schedule → persist estimates. Any error means no partial project. |
| Update project | One transaction. A permit with progress that would be removed → 409 and rollback. The final checklist is re-validated as a DAG before commit. |
| Status change | One transaction. Optimistic guard `updateMany where {id, status, updatedAt}`; 0 rows → 409 `CONCURRENT_MODIFICATION`. History and estimates are written atomically. |
| Publish rule | One transaction. Deactivate old version → insert new → re-check cycles for every city → commit or roll back. Concurrent publishes for the same scope hit the partial unique index → 409. |

## 8. Frontend architecture

* **Layers:** `app/` (routes, thin) → `features/` (views and feature components) → `hooks/` (TanStack Query, one place for query keys and invalidation) → `services/` (typed fetch client that unwraps the envelope and throws `ApiError`).
* **No business logic is duplicated.** The UI asks the API for evaluation (live preview) and schedules. The only shared rule, the status transition table, is imported from `@coverpin/shared`, so the UI and API can never disagree.
* **States:** every data view has skeleton, error (with retry) and empty states. Mutations invalidate project lists, details, schedules and the dashboard.
* **Forms:** React Hook Form + Zod mirror the API validation for fast feedback; API errors (including per-field validation messages) are shown inline.
* **Accessibility:** Radix primitives (focus management, ARIA), labelled inputs with `aria-invalid` and `aria-describedby`, keyboard-reachable actions, and colour never used as the only signal (badges have icons and text).

## 9. Trade-offs

| Chose | Over | Because |
|---|---|---|
| Compute schedules on read | Materialised schedules | Always correct relative to "today"; cheap at the expected scale. Easy to cache later. |
| Reject profile changes that would drop in-progress permits | Auto-delete or soft-delete | Never lose work silently. The user resets the permit explicitly. |
| City rule replaces the shared rule entirely | Condition merging | Predictable semantics; the override is visible in the UI and API (`scope`, `notApplicable`). |
| Fail the whole evaluation on one bad rule | Skip bad rules | A skipped rule could hide a mandatory licence; an explicit error is safer. |
| Calendar days | Working days | Simpler and documented. The calculator isolates date arithmetic, so a calendar can be plugged in later. |
| Interpreted JSON conditions | A rules library (json-rules-engine, etc.) | Small surface, no dependency, full control over validation and safety, easy to explain. |
