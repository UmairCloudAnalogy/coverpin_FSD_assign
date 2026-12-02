# Design Walkthrough: Interview Preparation

A guide for talking through the design decisions in the follow-up interview. It is organised around the three things the reviewers said they would look for:

1. **Rules stored as data, not hard-coded branches.** Adding a city should not require a code change.
2. **Correct handling of permit dependencies**, including cycle detection.
3. **The rules engine and the date calculation.**

Each section follows the same pattern:

* **What they're checking**: the underlying concern behind the question.
* **What I built**: the design, with links to the exact code.
* **Why this way**: the decision, the alternatives I rejected, and the trade-off.
* **Proof**: the tests that demonstrate it.
* **Likely questions**: short answers you can say out loud.
* **Honest limits**: what I'd change next. Raising these yourself reads as seniority, not weakness.

> All permits, authorities and lead times are **illustrative sample data**. Say so early; it shows you understand the difference between the engine (the deliverable) and the legal content (a business input).

---

## 0. The 60-second pitch

> "The core idea is that **permit requirements are data, the algorithms are pure code, and the database enforces the invariants**.
>
> Each rule is a versioned row with a JSON condition tree, a lead time and its prerequisites. A small interpreter evaluates those conditions against the store profile. There is no `if (city === 'DELHI')` anywhere, so a new city is just rows.
>
> The applicable permits form a dependency graph. I validate it for missing prerequisites and cycles, reporting the actual cycle path, and order it topologically.
>
> The opening date is a critical-path calculation over that graph: a permit finishes at the latest of its prerequisites' finish dates plus its own lead time, so the answer is the **longest chain**, not the sum. Status changes feed into it. A rejected permit blocks everything downstream, and in that case I return *no date* rather than a misleading one.
>
> The three algorithms (`RulesEngine`, `DependencyGraph`, `ScheduleCalculator`) have no framework or database dependencies, which is why they have about a hundred fast unit tests, plus integration tests against real Postgres."

Numbers worth remembering:

| Fact | Value |
|---|---|
| Delhi café (2,500 sq ft, 40 seats, food, signage) | 7 permits · opening in **105 days** · the naïve sum would be **167** |
| Mumbai bar-café (1,800 sq ft, 35 seats, alcohol) | 9 permits · **165 days** vs. naïve sum 284 |
| Seed configuration | 2 cities · 11 permits · 16 rule versions (8 shared, 4 Delhi, 4 Mumbai) |
| Profile sweep test | **768** profile combinations, no missing prerequisite or cycle |
| Tests | 96 API unit · 39 API integration · 25 web |

---

## 1. Rules stored as data, not hard-coded branches

### What they're checking

* Is business variability (city, store type) in **configuration** or in **code**?
* Can operations or compliance change a rule without a deployment?
* When a rule changes, what happens to projects that are already in flight?
* Is "configurable" also **safe**? A JSON blob that gets `eval`'d is a security hole, and one that isn't validated is a production incident waiting to happen.

### What I built

**1.1 The data model** ([schema.prisma](../apps/api/prisma/schema.prisma))

```
City ──< PermitRule >── Permit
            │  cityId NULL  = shared rule (applies to every city)
            │  conditions   = JSONB condition tree
            │  leadTimeDays, issuingAuthority (optional city override)
            │  ruleVersion, isActive
            └──< PermitDependency >── Permit   (prerequisites, FK, many per rule)
```

* `Permit` is master data: *what* the licence is.
* `PermitRule` holds *when* it applies, *how long* it takes, and *what must come first*, for a given scope (shared or one city).
* Dependencies hang off the **rule version**, not the permit. Mumbai can therefore have a different prerequisite chain for the same permit than Delhi.

**1.2 The condition language** (stored as JSONB)

```jsonc
{ "any": [
  { "field": "seatingCapacity", "operator": "greaterThanOrEqual", "value": 50 },
  { "field": "areaSqFt",        "operator": "greaterThanOrEqual", "value": 3000 },
  { "field": "servesAlcohol",   "operator": "equals",             "value": true }
]}
```

* Logical nodes are `all`, `any` and `not`, nested up to depth 10. Leaf conditions are `{ field, operator, value }`.
* `{}` or `null` means the rule always applies.
* **Fields** come from a whitelist with types ([field-registry.ts:20](../apps/api/src/modules/rules-engine/field-registry.ts#L20)).
* **Operators** come from a registry that declares which field types each one accepts and how to validate its value ([operator-registry.ts:31](../apps/api/src/modules/rules-engine/operator-registry.ts#L31)).

**1.3 The engine pipeline** ([rules-engine.ts:57](../apps/api/src/modules/rules-engine/rules-engine.ts#L57))

```
profile + active rules
  → select: shared rules + rules whose city = profile.city
  → precedence: a city rule REPLACES the shared rule for that permit   (line ~90)
  → validate each chosen rule's conditions and lead time (fail loud)
  → evaluate conditions against the profile
  → DependencyGraph.validated(...) → topological order + parallel stages   (line ~112)
```

The engine only ever *compares* the city code. There is no city-specific branch anywhere in the codebase. The DB-facing part ([rules.service.ts](../apps/api/src/modules/rules/rules.service.ts)) simply loads `WHERE isActive AND (cityId = :city OR cityId IS NULL)`.

**1.4 Versioning and snapshots**

* A rule is never edited in place. `POST /api/v1/rules` ([rules.service.ts:139](../apps/api/src/modules/rules/rules.service.ts#L139)) deactivates the current version and inserts version + 1, **in one transaction**.
* A partial unique index guarantees **at most one active rule per (permit, city scope)** at the database level ([migration.sql:185](../apps/api/prisma/migrations/20261201115902_init/migration.sql#L185)). It uses `COALESCE(city_id,'SHARED')` because Postgres treats NULLs as distinct, so a plain unique index would allow two active shared rules.
* Each project permit stores an FK to the **exact rule version** *and* a **snapshot** (lead time, authority, version, prerequisite codes). When a rule changes, new projects pick up the new version and existing projects are untouched.

### How you add a city (say this step by step)

1. Insert a `City` row, e.g. `PUNE`.
2. Insert any Pune-specific `PermitRule` rows, plus their prerequisites.
3. Done. Shared rules apply automatically, and the engine, API and UI need no change.

In practice this is either an entry in [seed-data.ts](../apps/api/prisma/seed-data.ts) plus `pnpm db:seed`, or `POST /api/v1/rules` with `cityCode: "PUNE"`.

**Proof:**

* Integration test *"supports a new city purely through data"* ([api.e2e-spec.ts:575](../apps/api/test/api.e2e-spec.ts#L575)) inserts Pune and a Fire NOC rule at runtime, then creates a project there through the real API.
* Unit tests *"supports a new city purely through configuration"* and *"returns nothing city-specific for an unknown city"* ([rules-engine.spec.ts:121-136](../apps/api/src/modules/rules-engine/rules-engine.spec.ts#L121)).

### Why this way (decisions and rejected alternatives)

| Decision | Alternatives I considered | Why I chose this |
|---|---|---|
| **JSONB condition tree, interpreted** | (a) `if/else` per city in code; (b) a rules table with one row per condition (EAV); (c) a DSL string like `"seats >= 50 OR alcohol"`; (d) a library such as `json-rules-engine` | (a) is what they're testing you *don't* do. (b) can't express nested AND/OR cleanly and makes queries painful. (c) needs a parser, and strings invite injection. (d) is a dependency with more surface than needed and less control over validation. JSONB is readable, diffable between versions, and validated by about 150 lines of code I fully own. |
| **Whitelisted fields and operators** | Read any property of the profile | A field name like `__proto__` or `constructor` can't reach the object (tested). Types are checked (`greaterThan` on a boolean is rejected). New fields or operators are a one-line registry entry: **open for extension, closed for modification**. |
| **No `eval` / `new Function`** | — | ESLint rules `no-eval` and `no-new-func` are set to error. Stored data can never execute code. |
| **City rule *replaces* the shared rule** | Merge the conditions | Merging is ambiguous (AND or OR? which lead time?). Replacement gives exactly one effective rule per permit per city, and it's visible in the API (`scope: CITY`, `notApplicable: OVERRIDDEN_BY_CITY_RULE`). |
| **Immutable versions + project snapshot** | Edit in place; FK only | Editing in place silently changes historical projects, which is the worst failure mode for a compliance tool. FK only is still vulnerable if someone edits a row in SQL. The snapshot also makes scheduling a single query. |
| **Fail loud on a bad rule** | Skip the invalid rule and continue | A silently skipped rule could hide a **mandatory licence**. Returning `422 RULE_CONFIGURATION_ERROR` (and rolling back project creation) is safer than a wrong checklist. |
| **Missing profile value → leaf is `false`** | Treat it as true, or throw | Never assume a store qualifies for, or is exempt from, a permit based on unknown data. The API also rejects incomplete profiles before they reach the engine, so this is defence in depth. |

### Likely questions

* **"Can a non-developer change a rule?"** Today it's an API call (`POST /rules`) or a seed entry, with full validation. There's also a read-only rules page. The natural next step is an authoring UI with draft → review → publish, which the versioning model already supports.
* **"What happens to an in-flight project when a rule changes?"** Nothing, by design: it keeps its snapshot. That's proven by the integration test *"publishes a new rule version without changing existing projects"* ([api.e2e-spec.ts:519](../apps/api/test/api.e2e-spec.ts#L519)). In production I'd add an "impact report" listing in-flight projects whose checklist *would* change, so a human decides whether to re-evaluate.
* **"How would you add a new attribute, e.g. drive-through?"** Add `isDriveThru` to `StoreProfile`, the DTO and the field registry, then write rules that use it. The engine doesn't change. (Adding a profile field is a schema change; adding *rules* is data.)
* **"How would you add an operator like `between`?"** One entry in `OPERATORS` with its allowed types, a value validator and an evaluator, plus the name in `RULE_OPERATORS`.
* **"Why not a full rules engine product (Drools, etc.)?"** It's overkill for around 15 rules and a 6-field profile. The interpreter is small enough to audit, and the data model would let us swap it out later.
* **"Is Fire NOC really 50 seats in Delhi?"** No. It's illustrative sample data, as the README states. The engine is the deliverable; the legal content must come from compliance.

### Honest limits

* Publishing a rule checks for **cycles**, but not whether a **conditional prerequisite always applies when its dependent does**. That case is caught at evaluation time (422), and the seed is protected by the 768-profile sweep. A publish-time check could run the same sweep.
* Changing a store-profile *field* still needs code (DTO, registry). That's deliberate: the profile is a contract with the UI.

---

## 2. Permit dependencies and cycle detection

### What they're checking

* Do you recognise this as a **graph problem** (a DAG), not a list?
* Do you handle **multiple prerequisites**, **missing prerequisites** and **cycles** correctly?
* Is the error useful, i.e. does it say *which* cycle?
* Where is it enforced: only in one code path, or everywhere a cycle could enter?

### What I built

`DependencyGraph` ([dependency-graph.ts:17](../apps/api/src/modules/rules-engine/dependency-graph.ts#L17)) is a pure class. An edge `A → B` means "A requires B approved first".

| Capability | How | Where |
|---|---|---|
| Construction | Two adjacency maps: `prereqs` and `dependents`. Duplicate codes are rejected. Duplicate edges are de-duplicated. | constructor, line 22 |
| **Missing prerequisites** | Every edge must point to a node in the checklist, otherwise `MISSING_PREREQUISITE` lists every offending pair | line 74 |
| **Cycle detection** | **DFS with white/grey/black colouring.** Reaching a *grey* node (one currently on the recursion stack) means a back edge, i.e. a cycle. The stack slice is returned as the **cycle path**, e.g. `A → B → C → A`. Every node is used as a start, so cycles not reachable from the first node are also found. Self-loops are caught. | `findCycle()`, line 89 |
| **Topological order** | Kahn's algorithm processed **in waves**: emit every node whose prerequisites are satisfied, then the next wave. Ties are broken by input order, so the output is deterministic. | `topologicalOrder()`, line 134 |
| **Parallel stages** | level(n) = 1 + max(level of its prerequisites). This is what the UI shows as "Stage 1 / 2 / 3". | `parallelLevels()`, line 154 |
| Impact of a rejection | Transitive dependents via DFS | `transitiveDependentsOf()`, line 62 |

Example from the tests: `LIQUOR → {FIRE, TRADE}`, `FIRE → BUILDING`, `TRADE → {BUILDING, SHOP}` gives:

```
order  = BUILDING, SHOP, FIRE, TRADE, LIQUOR
levels = [BUILDING, SHOP] → [FIRE, TRADE] → [LIQUOR]
```

### Where cycles are prevented (defence in depth)

| Layer | Check |
|---|---|
| **Database** | A trigger rejects a rule that lists its *own* permit as a prerequisite ([migration.sql:199](../apps/api/prisma/migrations/20261201115902_init/migration.sql#L199)) |
| **Publishing a rule** | `assertAcyclicForAllCities` ([rules.service.ts:195](../apps/api/src/modules/rules/rules.service.ts#L195)) runs **inside the publish transaction**. For *every* city it builds the effective rule set (shared + overrides), runs `findCycle()`, and on a cycle the transaction rolls back and returns `422 DEPENDENCY_CYCLE` with the path. It must check every city because a shared rule change can create a cycle that only appears together with one city's override. |
| **Evaluating rules** | `RulesEngine` calls `DependencyGraph.validated(...)`, which checks for missing prerequisites and cycles. Project creation runs inside a transaction, so nothing is half-written. |
| **Updating a project** | After the checklist is re-evaluated, permits that were kept retain their *old* snapshot prerequisites, so the merged set is re-validated before commit ([projects.service.ts:170](../apps/api/src/modules/projects/projects.service.ts#L170)) |
| **Scheduling** | The scheduler also builds a validated graph, so it **refuses to produce a date** from a cyclic graph |

### Dependencies at runtime (not just configuration)

* **Filing is gated:** a permit can only move to `FILED` when *all* its prerequisites are `APPROVED`, and the filing date can't precede the last prerequisite approval ([status-transition.ts:39](../apps/api/src/modules/tracking/status-transition.ts#L39)). The API returns `409 PREREQUISITES_NOT_APPROVED` with the pending list, and the UI disables the action with "Waiting on …".
* **Rejection propagates:** a rejected permit blocks itself and all transitive dependents in the schedule (see section 3).
* **Conditional prerequisites:** if Liquor requires Fire NOC, the Fire NOC condition must be true whenever Liquor applies. The seed is designed that way: alcohol is one of Fire NOC's `any` conditions. The test *"is a valid, cycle-free configuration for every profile combination"* ([rules-engine.spec.ts:137](../apps/api/src/modules/rules-engine/rules-engine.spec.ts#L137)) sweeps 768 profiles to prove it.

### Why this way

| Decision | Alternative | Reasoning |
|---|---|---|
| DFS colouring for cycle detection | Detect a cycle as "Kahn didn't consume every node" | Kahn only tells you *that* there is a cycle. DFS tells you *which* one, and that is the actionable error for whoever configured the rule. I use both: DFS for diagnosis, and Kahn's leftover check as a guard. |
| Kahn in **waves** | A plain queue-based Kahn | Gives level-by-level order, which matches how operations think ("what can we file now?"). It's deterministic, and the waves double as parallel stages. |
| Dependencies on the **rule version** | Dependencies on the permit globally | Cities differ in sequencing. It's also versioned with the rule, so the history is consistent. |
| FK to `Permit` (not free-text codes) | `prerequisitePermitCode: string` | Referential integrity: a typo can't create a dangling dependency, and a permit can't be deleted while others depend on it (`RESTRICT`). |
| **Reject** a missing prerequisite | Silently drop the edge | Dropping it would let someone file in the wrong order. It's a configuration bug and should be surfaced. |

### Complexity (if asked)

* `findCycle`, missing-prerequisite checks, and transitive dependents are all **O(V + E)**.
* My wave-based `topologicalOrder` rescans the node list once per wave, so it is O(V × depth + E). Be upfront that this isn't strictly linear. With around 10 permits it doesn't matter, and a queue-based Kahn makes it O(V + E) if checklists ever reach thousands of nodes.

### Proof (tests)

* Unit, [dependency-graph.spec.ts](../apps/api/src/modules/rules-engine/dependency-graph.spec.ts): single, multiple, independent and nested dependencies; cycle path `A→B→C→A`; self-loop; a cycle unreachable from the first node; missing prerequisites; duplicates; empty graph.
* Unit, rules engine: cyclic configuration rejected; non-applicable prerequisite rejected ([rules-engine.spec.ts:182-196](../apps/api/src/modules/rules-engine/rules-engine.spec.ts#L182)).
* Integration: publishing `BUILDING requires TRADE` returns **422 DEPENDENCY_CYCLE**, and the old version is still active afterwards (rollback proven) ([api.e2e-spec.ts:541](../apps/api/test/api.e2e-spec.ts#L541)). Filing before prerequisites are approved returns **409** with the pending list.

### Likely questions

* **"Walk me through the cycle detection."** "Three colours. White is unvisited, grey is on the current DFS path, black is finished. When I follow an edge and land on a grey node, that's a back edge, so there's a cycle. I keep the current path on a stack, slice it from that node, and append the node again to close the loop. That's the path I return. I start a DFS from every white node, so disconnected cycles are found too."
* **"Why also validate at publish time if you validate at evaluation?"** "Evaluation-time validation protects one project. Publish-time validation stops bad configuration entering the system at all, and it has to check every city because overrides change the effective graph per city."
* **"What if a prerequisite approval is revoked after the dependent was filed?"** "Allowed. Revocation happens in reality, and it requires remarks. The scheduler then holds the dependent's finish until the prerequisite is approved again, and emits a warning that it was filed before its prerequisites were approved."
* **"Could a cycle exist across cities?"** "No. Each city's effective graph is independent, and every one of them is checked."

### Honest limits

* No publish-time check for *conditional* prerequisite implication (described in section 1).
* The trigger only blocks self-loops. Longer cycles are an application-level check, because a recursive check inside the database on every insert would be slow and hard to maintain.

---

## 3. The rules engine and the date calculation

### What they're checking

* Is the date driven by the **critical path**, not the **sum** of lead times?
* Are **status** effects right: approved, filed with elapsed time, rejected?
* Are **dates** right: off-by-one errors, time zones, month and year boundaries?
* Does the system **avoid misleading answers** (a date it can't stand behind)?

### 3.1 Rules engine recap (for the "check the engine" question)

Evaluation order: select → override precedence → validate → evaluate → DAG ([rules-engine.ts:57](../apps/api/src/modules/rules-engine/rules-engine.ts#L57)). Evaluator details ([condition-evaluator.ts](../apps/api/src/modules/rules-engine/condition-evaluator.ts)):

| Concern | Behaviour |
|---|---|
| Validation | Reports **every** issue with a JSON path, e.g. `$.all[1].value: expected a number`. Unknown keys, mixed nodes, bad types, empty `in`, and depth > 10 are all rejected. |
| Missing or null field | The leaf is `false`, never a throw ([line 157](../apps/api/src/modules/rules-engine/condition-evaluator.ts#L157)) |
| Mistyped value (`"5000"` for a number) | `false`. No coercion. |
| Empty groups | `all: []` is true, `any: []` is false (standard identities) |
| City codes | Case-insensitive (normalised by the field registry) |
| Explainability | The response includes `notApplicable` with a reason, plus `processingOrder` and `parallelLevels` |

**Spec example:** Delhi, 2,500 sq ft, 40 seats, food, no alcohol, signage gives **7 permits**:

* Building, Shops, GST, FSSAI (shared)
* Trade licence (the **Delhi override**: 30 days, MCD authority)
* Signage (has signage)
* Eating house (food AND ≥ 20 seats, Delhi only)

It is *not* Fire NOC (Delhi needs ≥ 50 seats, ≥ 3,000 sq ft or alcohol), Liquor, or Pollution consent (needs ≥ 3,000 sq ft).

### 3.2 Date calculation: the model

[schedule-calculator.ts](../apps/api/src/modules/scheduler/schedule-calculator.ts) is a classic **Critical Path Method (CPM)** over the permit DAG, with permit status as an input.

```
Finish(P) = max( Finish(prerequisites of P) ) + Duration(P)
Opening   = max over all permits of Finish(P)
```

**Forward pass** (topological order, line ~97). Each permit is computed by status:

| Status | Start | Finish | State |
|---|---|---|---|
| `APPROVED` | filed date | approval date | COMPLETED (adds 0 days) |
| `FILED` | filed date | **max(filed + lead time, today, latest prerequisite finish)** | IN_PROGRESS, or **OVERDUE** if filed + lead time < today |
| `NOT_STARTED` | **max(project start, today, latest prerequisite finish)** | start + lead time | SCHEDULED |
| `REJECTED` | — | — | **BLOCKED**, and every transitive dependent is BLOCKED with `blockedBy` set to the root cause |

Key choices to explain:

* **"Today" is a floor.** Not-started work is never scheduled in the past (`floor = max(projectStart, asOf)`, line 80). A past start date produces a warning.
* **Elapsed time counts for filed permits.** Filed 20 days ago with a 30-day lead time means 10 days remain, not 30.
* **Overdue permits.** If a filed permit's expected date has passed without approval, it is assumed to be approved *no earlier than today* (an estimate can't be in the past) and flagged OVERDUE.
* **Rejection.** The outcome is `BLOCKED` and `estimatedOpeningDate` is **null**. A separate, clearly labelled `resubmissionProjection` re-runs the calculation as if every rejected permit were resubmitted today with its full lead time (line 68). The UI shows it as "If rejected permits are resubmitted today: …". This keeps the honest answer ("we can't promise a date") separate from the useful what-if.

**Backward pass** (line ~193): latest finish = min over dependents of their latest start, with the overall end for sink nodes. Then **slack = latest finish − earliest finish**, and a permit is **critical when its slack is 0**.

**Critical path tracing** (line ~206): start from the permit that finishes last, then repeatedly step to the prerequisite whose finish equals the current permit's binding start. That produces the chain shown in the UI.

### 3.3 Worked example (say this with numbers)

Delhi café, start **1 Jul 2025**, everything not started:

```
Stage 1 (all start 01 Jul, in parallel)
  Building/Occupancy  30d → 31 Jul   ★ critical
  Shops & Estab.      10d → 11 Jul   slack 20
  GST                  7d → 08 Jul   slack 98
  FSSAI               30d → 31 Jul   slack 30
Stage 2
  Trade licence (Delhi, 30d) needs Building AND Shops
    start = max(31 Jul, 11 Jul) = 31 Jul → 30 Aug   ★ critical
Stage 3
  Signage 15d needs Trade          → 30 Aug … 14 Sep   slack 30
  Eating house 45d needs FSSAI AND Trade
    start = max(31 Jul, 30 Aug) = 30 Aug → 14 Oct  ★ critical

Opening = 14 Oct 2025 = 105 days.   Sum of all lead times = 167 days.
Critical path: Building → Trade licence → Eating house
```

What this tells the business:

* Chasing GST faster changes nothing, because it has 98 days of slack.
* A one-week delay on Building delays opening by one week.
* Adding alcohol (the Mumbai scenario) pulls in Fire NOC (60 days) and Excise (75 days), which become the new critical path at 165 days.

### 3.4 Dates done correctly

| Problem | Solution |
|---|---|
| Timezone off-by-one (UTC midnight vs. IST) | Business dates are Postgres **`DATE`** columns. Arithmetic is on **integer day numbers** ([calendar-date.ts](../apps/api/src/common/utils/calendar-date.ts)), and they cross the API as `YYYY-MM-DD` strings. There are no `Date` objects with times in the calculation. |
| "What is today?" | `ClockService.today()` ([clock.service.ts:18](../apps/api/src/common/clock/clock.service.ts#L18)) resolves the date in **`BUSINESS_TIMEZONE`** (Asia/Kolkata), not the server's timezone. A UTC server at 20:00 is already the next day in India (tested). |
| Testability | The calculator takes `asOfDate` as a parameter, and integration tests pin the clock, so every expected date is exact. |
| DST and month boundaries | Day-number arithmetic is immune. Tests cover 31 Jan → 1 Feb, 31 Dec → 1 Jan, leap day, and DST weekends. |
| Invalid dates (`2025-02-30`) | Rejected by a strict `IsCalendarDate` validator (round-trip check), not just a regex |
| UI display | Formatted with `timeZone: 'UTC'` so the browser's timezone can't shift the displayed day |

### 3.5 Edge cases handled

| Case | Behaviour | Test |
|---|---|---|
| Independent permits | Run in parallel; the answer is the max, not the sum | [schedule-calculator.spec.ts:40](../apps/api/src/modules/scheduler/schedule-calculator.spec.ts#L40) |
| Dependent permit | Starts when its prerequisite finishes | line 49 |
| Multiple prerequisites | Waits for the **latest** one | line 58 |
| Critical path vs. number of permits | A long chain beats many short ones | line 66 |
| Approved | Adds 0 days | line 74 |
| Filed | Counts elapsed time | line 90 |
| Overdue filed | Expected no earlier than today; warning | line 102 |
| Rejected | Blocks transitive dependents; no date | line 112 |
| Resubmission projection | Labelled what-if | line 133 |
| Empty checklist | `COMPLETE`, opening = start date | line 144 |
| All approved | `COMPLETE` | line 156 |
| Past start date | Floor at today; warning | line 168 |
| Later than target opening | Warning with the number of days | line 175 |
| Year boundary | Exact | line 180 |
| Cycle | Refuses to calculate | line 190 |
| End to end via API | Exact dates (`2025-08-01`, 60 days not 77; critical path Building → Trade) | [api.e2e-spec.ts:345](../apps/api/test/api.e2e-spec.ts#L345) |

### 3.6 Why this way

| Decision | Alternative | Reasoning |
|---|---|---|
| CPM forward and backward pass | Sum of lead times; or the forward pass only | The sum is wrong (167 vs. 105 days). A forward pass alone gives the date but not *what to focus on*. Slack and the critical path are what operations act on. |
| Return **null** when blocked | Return a date anyway (e.g. assume resubmission) | A confident wrong date drives lease and hiring decisions. Null plus a labelled projection is honest *and* useful. |
| Calendar days | Working days | It's a documented assumption. The calculator isolates date arithmetic, so a per-authority working-day calendar could be added later without changing callers. |
| Compute on read, and persist a snapshot | Persist only | The estimate depends on "today", so a stored value goes stale every day. Live values are always correct, and the persisted `estimatedCompletionDate` supports SQL reporting. |
| Pure function with `asOfDate` injected | Call `new Date()` inside | Deterministic tests and replayable results ("what did we think on 1 Jul?"). |

### Likely questions

* **"Why not just add up the lead times?"** "Because independent permits run in parallel. In the Delhi example, summing gives 167 days and the real answer is 105. The longest dependency chain is what matters."
* **"What's slack, and why do you compute it?"** "It's how many days a permit can slip without moving the opening date. Zero slack means critical. It tells the team where chasing an authority actually pays off."
* **"How do you handle a permit filed 40 days ago with a 30-day lead time?"** "It's overdue. I can't estimate a date in the past, so I assume approval no earlier than today, flag it OVERDUE and warn. Everything downstream shifts accordingly."
* **"Why can't the opening date be shown when a permit is rejected?"** "Because any date would be a guess about when the authority approves the resubmission. I return null plus a clearly labelled 'if resubmitted today' projection, so planners get a number without the system pretending it's an estimate."
* **"How do you avoid timezone bugs?"** "Calendar dates are never timestamps. They're `DATE` columns and integer day numbers, and 'today' comes from a business-timezone clock that tests can pin."
* **"What would make the estimate more accurate?"** "The status history already records actual filed → approved durations. I'd learn lead times per city and authority from that and show P50/P90 ranges instead of a single date. I'd also add working-day calendars."

### Honest limits

* Calendar days only; single-point lead times (no ranges).
* Lead times are sample values; real accuracy needs historical data.
* Schedules are computed per request. That's fine for hundreds of projects; at scale I'd cache them and refresh on change and nightly.

---

## 4. Cross-cutting points worth mentioning (if time allows)

* **Atomicity.** Project creation, profile updates, status changes and rule publishing are each one transaction. An invalid rule config means no half-created project.
* **Concurrency.** Status updates use an optimistic guard (`WHERE id AND status AND updatedAt`), so two simultaneous edits can't both win (409). Concurrent rule publishes hit the partial unique index (409).
* **Never lose work silently.** A profile change that would drop a permit already in progress is refused (409 `CHECKLIST_CONFLICT`).
* **One source of truth.** The status state machine and the role permission matrix live in `@coverpin/shared` and are used by both the API and the UI.
* **Security.** JWT authentication on every route by default, permission-based authorisation with four roles, salted scrypt password hashes, audit attribution (who changed what), and no `eval`.

---

## 5. Five-minute live demo script

1. **Sign in as Operations Manager** (`operations@coverpin.local` / `Operations@123`).
2. **New project → Delhi**, 2,500 sq ft, 40 seats, food on, signage on.
   * Point at the **live preview**: 7 permits in 3 stages.
   * Toggle **alcohol**: Fire NOC and Excise appear. This is the rules engine.
   * Switch the city to **Mumbai**: the list changes. City rules are data.
3. **Create.** The checklist is in dependency order, with 🚩 marking the critical path. Open *Municipal Trade License*: "Mark as filed" is disabled, with "Waiting on Building…". That's dependency enforcement.
4. **Overview tab.** Show the timeline (parallel bars), the critical path chain, the opening date, and "N days vs. target".
5. **Open "Bandra Linking Road"** (seeded). It's **Blocked**: no opening date, hatched dependents, and an "if resubmitted today" projection. That's the honest blocked outcome.
6. **Swagger** (`/api/docs`): `POST /rules` with `BUILDING_OCCUPANCY` requiring `TRADE_LICENSE` returns **422 DEPENDENCY_CYCLE** with the path. That's cycle detection at publish time.
7. **Sign in as Viewer.** Everything is read-only, and the API would return 403 anyway.

Run before the interview:

```bash
pnpm test && pnpm test:e2e      # show the green suites if asked
```

---

## 6. Code map (open these if asked to "show me")

| Topic | File |
|---|---|
| Condition evaluator and validation | [condition-evaluator.ts](../apps/api/src/modules/rules-engine/condition-evaluator.ts) |
| Field and operator registries | [field-registry.ts](../apps/api/src/modules/rules-engine/field-registry.ts) · [operator-registry.ts](../apps/api/src/modules/rules-engine/operator-registry.ts) |
| Rules engine pipeline | [rules-engine.ts](../apps/api/src/modules/rules-engine/rules-engine.ts) |
| Dependency graph | [dependency-graph.ts](../apps/api/src/modules/rules-engine/dependency-graph.ts) |
| Scheduler (CPM) | [schedule-calculator.ts](../apps/api/src/modules/scheduler/schedule-calculator.ts) |
| Calendar dates and clock | [calendar-date.ts](../apps/api/src/common/utils/calendar-date.ts) · [clock.service.ts](../apps/api/src/common/clock/clock.service.ts) |
| Rule loading, publishing, cycle check per city | [rules.service.ts](../apps/api/src/modules/rules/rules.service.ts) |
| Checklist generation and re-evaluation | [projects.service.ts](../apps/api/src/modules/projects/projects.service.ts) |
| Status state machine | [status-transition.ts](../apps/api/src/modules/tracking/status-transition.ts) · [permit-status.ts](../packages/shared/src/permit-status.ts) |
| Data model and DB constraints | [schema.prisma](../apps/api/prisma/schema.prisma) · [init migration](../apps/api/prisma/migrations/20261201115902_init/migration.sql) |
| Sample rules | [seed-data.ts](../apps/api/prisma/seed-data.ts) |
